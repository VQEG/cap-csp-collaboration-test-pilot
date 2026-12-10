# Copyright 2026 VQEG Contributors
# SPDX-License-Identifier: MIT
"""Tests for the L3 buffer-aware priority controller and the cell KPIs; Jain's index is tested with the fairness KPIs."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from capcsp.collaboration.adapters.noop_control import NoOpControlAdapter
from capcsp.collaboration.buffer_aware_priority_controller import (
    BufferAwarePriorityController,
    BufferAwarePriorityControllerSettings,
    UeDemandState,
    classify_ue_demand,
)
from capcsp.collaboration.cap_reporter import SfVCapReporter
from capcsp.collaboration.factory import build_collaboration_stack
from capcsp.collaboration.types import CspControlIntent
from capcsp.network.transport_fikore import BackgroundUeTelemetrySampler
from capcsp.runner.cell_kpis import background_target_attainment, collect_control_time_shares
from capcsp.shared_state.table import InMemorySharedStateTable
from capcsp.shared_state.types import CapReport

SETTINGS = BufferAwarePriorityControllerSettings()


def report(
    time_s: float = 0.0,
    *,
    buffer_s: float = 6.0,
    stalled: bool = False,
    starting_up: bool | None = False,
    open_requests: int | None = 1,
) -> CapReport:
    return CapReport(
        time_s=time_s,
        is_stalled=stalled,
        playable_buffer_s=buffer_s,
        current_video_id="v1",
        swipe_rate_per_s=0.0,
        open_request_count=open_requests,
        outstanding_request_bytes=None if open_requests is None else open_requests * 1000,
        prefetched_next_videos_s=0.0,
        is_starting_up=starting_up,
    )


class RecordingControlAdapter(NoOpControlAdapter):
    def __init__(self, baseline_priority: float = 1.0) -> None:
        super().__init__(baseline_by_ue={0: CspControlIntent(priority=baseline_priority)})
        self.applied: list[tuple[int, CspControlIntent]] = []

    def apply(self, ue_id: int, intent: CspControlIntent) -> None:
        self.applied.append((ue_id, intent))


@pytest.mark.parametrize(
    ("cap_report", "current", "expected"),
    [
        (report(stalled=True, buffer_s=8.0), UeDemandState.STATIONARY, UeDemandState.NEEDS_DATA),
        (report(buffer_s=1.0), UeDemandState.NEUTRAL, UeDemandState.NEEDS_DATA),
        (report(buffer_s=1.0, open_requests=0), UeDemandState.NEUTRAL, UeDemandState.NEUTRAL),
        (report(buffer_s=1.0, open_requests=None), UeDemandState.NEUTRAL, UeDemandState.NEEDS_DATA),
        (report(buffer_s=8.0), UeDemandState.NEEDS_DATA, UeDemandState.STATIONARY),
        # Between the thresholds a UE keeps its state
        (report(buffer_s=6.0), UeDemandState.NEEDS_DATA, UeDemandState.NEEDS_DATA),
        (report(buffer_s=6.0), UeDemandState.STATIONARY, UeDemandState.STATIONARY),
        # ... unless it no longer waits for data
        (report(buffer_s=6.0, open_requests=0), UeDemandState.NEEDS_DATA, UeDemandState.NEUTRAL),
    ],
)
def test_classify_ue_demand(cap_report: CapReport, current: UeDemandState, expected: UeDemandState) -> None:
    assert classify_ue_demand(cap_report, current, SETTINGS)[0] is expected


@pytest.mark.parametrize(
    ("starting_up", "reason"),
    [(True, "startup"), (False, "stalled"), (None, "stalled")],
)
def test_a_video_start_is_not_reported_as_a_stall(starting_up: bool | None, reason: str) -> None:
    cap_report = report(stalled=True, starting_up=starting_up, buffer_s=0.0)
    assert classify_ue_demand(cap_report, UeDemandState.NEUTRAL, SETTINGS) == (UeDemandState.NEEDS_DATA, reason)


def test_settings_reject_unknown_keys_and_bad_thresholds() -> None:
    with pytest.raises(ValueError, match="Unknown"):
        BufferAwarePriorityControllerSettings.from_dict({"low_buffer_s": 1})
    with pytest.raises(ValueError, match="low <= high"):
        BufferAwarePriorityControllerSettings.from_dict({"low_buffer_threshold_s": 5, "high_buffer_threshold_s": 4})
    with pytest.raises(ValueError, match="finite number"):
        BufferAwarePriorityControllerSettings.from_dict({"min_hold_s": True})
    settings = BufferAwarePriorityControllerSettings.from_dict({"needs_data_priority_factor": 16})
    assert settings.needs_data_priority_factor == 16.0


def test_controller_applies_priority_on_change_only_and_holds(tmp_path: Path) -> None:
    table = InMemorySharedStateTable(signaling_level="L3")
    control = RecordingControlAdapter(baseline_priority=2.0)
    log_path = tmp_path / "csp-control.jsonl"
    controller = BufferAwarePriorityController(signaling_level="L3", settings=SETTINGS, log_path=log_path)

    def evaluate(time_s: float, cap_report: CapReport | None = None) -> list[tuple[str, float | None]]:
        if cap_report is not None:
            table.write_cap_report(0, cap_report)
        decisions = controller.on_collaboration_tick(time_s=time_s, ue_ids={0}, table=table, control=control)
        return [(decision.reason, decision.proposed.priority) for decision in decisions]

    assert evaluate(0.0, report(0.0, buffer_s=0.5)) == [("low_buffer_with_open_requests", 16.0)]
    # Between two evaluations (every 1 s) nothing happens
    assert evaluate(0.5, report(0.5, buffer_s=8.0)) == []
    # Full buffer 1 s after the boost: held, since min_hold_s is 2 s
    assert evaluate(1.0) == []
    assert evaluate(2.0) == [("buffer_at_or_above_high_threshold", 1.5)]
    # Same state: nothing applied
    assert evaluate(3.0) == []
    assert evaluate(4.0, report(3.5, buffer_s=0.5)) == [("low_buffer_with_open_requests", 16.0)]
    assert evaluate(5.0, report(4.5, buffer_s=9.0)) == []
    assert evaluate(6.0) == [("buffer_at_or_above_high_threshold", 1.5)]
    # A stall 1 s after lowering is not held
    assert evaluate(7.0, report(6.5, buffer_s=0.0, stalled=True)) == [("stalled", 16.0)]
    assert evaluate(9.0, report(8.5, buffer_s=9.0)) == [("buffer_at_or_above_high_threshold", 1.5)]
    # Nor is the start of the next video
    assert evaluate(10.0, report(9.5, buffer_s=0.0, stalled=True, starting_up=True)) == [("startup", 16.0)]
    controller.close()

    assert [intent.priority for _, intent in control.applied] == [16.0, 1.5, 16.0, 1.5, 16.0, 1.5, 16.0]
    rows = [json.loads(line) for line in log_path.read_text().splitlines()]
    assert [row["record_type"] for row in rows] == ["control_applied"] * 7
    assert rows[1]["previous_demand_state"] == "needs_data"
    assert rows[1]["cap_report"]["playable_buffer_s"] == 8.0


def test_controller_does_nothing_below_l3() -> None:
    table = InMemorySharedStateTable(signaling_level="L2")
    control = RecordingControlAdapter()
    controller = BufferAwarePriorityController(signaling_level="L2", settings=SETTINGS)
    table.write_cap_report(0, report(buffer_s=0.0, stalled=True))
    assert controller.on_collaboration_tick(time_s=0.0, ue_ids={0}, table=table, control=control) == []
    assert control.applied == []


def test_factory_builds_controller_at_l3_only_and_applies_baseline(tmp_path: Path) -> None:
    config = {
        "network_backend": "mock",
        "csp_controller": "buffer_aware_priority",
        "csp_controller_settings": {"min_hold_s": 1},
        "csp_baseline_control_by_ue": {"0": {"priority": 1.0}},
    }
    for level, has_controller in (("L2", False), ("L3", True)):
        context = build_collaboration_stack(
            {**config, "signaling_level": level},
            table=InMemorySharedStateTable(signaling_level=level),
            backend=object(),
            bridge=object(),
            plan_downlink_mbps_by_ue=None,
            csp_control_log_path=None,
        )
        assert isinstance(context.csp_controller, BufferAwarePriorityController) is has_controller
        assert context.apply_configured_baseline({0, 1}) == [0]
    with pytest.raises(ValueError, match="csp_controller_settings"):
        build_collaboration_stack(
            {"signaling_level": "L3", "csp_controller": "dummy", "csp_controller_settings": {}},
            table=InMemorySharedStateTable(signaling_level="L3"),
            backend=object(),
            bridge=object(),
            plan_downlink_mbps_by_ue=None,
            csp_control_log_path=None,
        )


def test_cap_reporter_reads_demand_fields_and_tolerates_old_reports() -> None:
    class Bridge:
        def exchange(self, message):
            base = {
                "time_s": 1.0,
                "is_stalled": False,
                "playable_buffer_s": 2.0,
                "current_video_id": "v1",
                "swipe_rate_per_s": 0,
            }
            return {
                "type": "cap_reports",
                "reports": {
                    "0": {**base, "open_request_count": 2, "outstanding_request_bytes": 5000,
                          "prefetched_next_videos_s": 4.0, "is_starting_up": True},
                    "1": base,
                },
            }

    table = InMemorySharedStateTable(signaling_level="L3")
    SfVCapReporter(Bridge()).fetch_and_write(table, {0, 1})
    new, old = table.read_cap_report(0), table.read_cap_report(1)
    assert (new.open_request_count, new.outstanding_request_bytes, new.prefetched_next_videos_s) == (2, 5000, 4.0)
    assert (old.open_request_count, old.outstanding_request_bytes, old.prefetched_next_videos_s) == (None, None, None)
    assert (new.is_starting_up, old.is_starting_up) == (True, None)


def test_background_sampler_reports_goodput_per_interval() -> None:
    class Driver:
        target_external_ues = {"ue/backgroundSfV_0": -2}
        target_rates_mbps = {"ue/backgroundSfV_0": 4.0}
        counters = {"ue/backgroundSfV_0": (0, 0)}

        def cumulative_counters(self):
            return dict(self.counters)

    driver = Driver()
    sampler = BackgroundUeTelemetrySampler(driver, interval_s=1.0)
    driver.counters["ue/backgroundSfV_0"] = (250_000, 500)
    sampler.poll(999)
    assert sampler.rows == []
    sampler.poll(1000)
    driver.counters["ue/backgroundSfV_0"] = (300_000, 800)
    sampler.poll(1500, force=True)
    assert [(row["time_s"], row["delivered_bytes"], row["active_s"]) for row in sampler.rows] == [
        (1.0, 250_000, 0.5),
        (1.5, 50_000, 0.3),
    ]
    assert sampler.rows[0]["throughput_mbps"] == pytest.approx(2.0)
    assert sampler.rows[0]["background_ue"] == "backgroundSfV_0"


def test_control_time_shares(tmp_path: Path) -> None:
    rows = [
        {"applied": True, "ue_id": 0, "time_s": 1.0, "demand_state": "needs_data"},
        {"applied": True, "ue_id": 0, "time_s": 4.0, "demand_state": "stationary"},
        {"applied": True, "ue_id": 1, "time_s": 2.0, "demand_state": "needs_data"},
    ]
    (tmp_path / "csp-control.jsonl").write_text("".join(json.dumps(row) + "\n" for row in rows))
    assert collect_control_time_shares(tmp_path, end_s=10.0) == {"needs_data": 11.0, "stationary": 6.0}


def test_background_target_attainment_weights_targets_by_active_time() -> None:
    rows = [
        {"target_rate_mbps": 4.0, "active_s": 10.0, "delivered_bytes": 4e6 * 10 / 8},
        {"target_rate_mbps": 1.0, "active_s": 30.0, "delivered_bytes": 0.5e6 * 30 / 8},
    ]
    assert background_target_attainment(rows) == pytest.approx((40 + 15) / (40 + 30))
    assert background_target_attainment([]) is None


def test_fikore_control_adapter_baseline_follows_the_scenario_priority() -> None:
    from capcsp.collaboration.adapters.fikore_control import FikoreControlAdapter

    class Backend:
        scenario_priority_by_ue = {0: 4.0}

    adapter = FikoreControlAdapter(Backend(), baseline_by_ue={1: CspControlIntent(priority=2.0)})
    assert adapter.read_baseline(0).priority == 4.0
    assert adapter.read_baseline(1).priority == 2.0
    assert adapter.read_baseline(2).priority == 1.0


def test_fikore_control_adapter_baseline_with_only_a_rate_cap_keeps_the_scenario_priority() -> None:
    from capcsp.collaboration.adapters.fikore_control import FikoreControlAdapter

    class Backend:
        scenario_priority_by_ue = {0: 4.0}

    adapter = FikoreControlAdapter(
        Backend(),
        baseline_by_ue={0: CspControlIntent(max_downlink_mbps=10.0), 1: CspControlIntent(max_downlink_mbps=5.0)},
    )
    assert adapter.read_baseline(0) == CspControlIntent(priority=4.0, max_downlink_mbps=10.0)
    assert adapter.read_baseline(1) == CspControlIntent(priority=1.0, max_downlink_mbps=5.0)
