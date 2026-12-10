# Copyright 2026 VQEG Contributors
# SPDX-License-Identifier: MIT
"""L3 controller that sets each video UE's scheduler priority from its CAP reports.

The design is in docs/signaling.md (L3 Buffer-Aware Priority Controller). In short: every
``control_interval_s`` the controller reads each UE's latest CAP report and puts the UE in one
of three demand states. A UE that is stalled or starts a video, or has a low buffer while it
still waits for data, *needs data* and gets a higher priority. A UE with a full buffer is
*stationary* and gets a slightly lower one. Otherwise the UE keeps its state (hysteresis between
the two buffer thresholds). A new state is held for at least ``min_hold_s``, except that a stall
or a video start always raises the priority at once.
"""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass, fields
from enum import StrEnum
from pathlib import Path
from typing import Any

from capcsp.collaboration.control_decision_log import ControlDecisionLog
from capcsp.collaboration.csp_controller import BackendControlAdapter
from capcsp.collaboration.types import ControlDecision, CspControlIntent
from capcsp.shared_state.signaling import parse_signaling_level
from capcsp.shared_state.table import SharedStateTable
from capcsp.shared_state.types import CapReport


class UeDemandState(StrEnum):
    NEUTRAL = "neutral"
    NEEDS_DATA = "needs_data"
    STATIONARY = "stationary"


@dataclass(frozen=True)
class BufferAwarePriorityControllerSettings:
    """Thresholds and factors of the controller, from ``csp_controller_settings``."""

    control_interval_s: float = 1.0
    """Time between two evaluations, on the simulation clock"""
    low_buffer_threshold_s: float = 5.0
    """Below this playable buffer, a UE with open requests needs data"""
    high_buffer_threshold_s: float = 7.5
    """At or above this playable buffer, a UE that is not stalled is stationary"""
    needs_data_priority_factor: float = 8.0
    """Priority multiplier on the baseline while a UE needs data"""
    stationary_priority_factor: float = 0.75
    """Priority multiplier on the baseline while a UE is stationary"""
    min_hold_s: float = 2.0
    """Minimum time a UE stays in a demand state before it may change again"""

    @classmethod
    def from_dict(cls, values: dict[str, Any] | None) -> BufferAwarePriorityControllerSettings:
        values = dict(values or {})
        known = {field.name for field in fields(cls)}
        unknown = set(values) - known
        if unknown:
            raise ValueError(f"Unknown csp_controller_settings: {sorted(unknown)}")
        for key, value in values.items():
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ValueError(f"csp_controller_settings.{key} must be a finite number")
        settings = cls(**{key: float(value) for key, value in values.items()})
        if settings.control_interval_s <= 0:
            raise ValueError("control_interval_s must be positive")
        if not 0 <= settings.low_buffer_threshold_s <= settings.high_buffer_threshold_s:
            raise ValueError("buffer thresholds must satisfy 0 <= low <= high")
        if settings.needs_data_priority_factor <= 0 or settings.stationary_priority_factor <= 0:
            raise ValueError("priority factors must be positive")
        if settings.min_hold_s < 0:
            raise ValueError("min_hold_s must not be negative")
        return settings

    def priority_factor(self, state: UeDemandState) -> float:
        if state is UeDemandState.NEEDS_DATA:
            return self.needs_data_priority_factor
        if state is UeDemandState.STATIONARY:
            return self.stationary_priority_factor
        return 1.0


def classify_ue_demand(
    report: CapReport,
    current_state: UeDemandState,
    settings: BufferAwarePriorityControllerSettings,
) -> tuple[UeDemandState, str]:
    """Return the demand state that the report calls for, and the reason.

    A report without ``open_request_count`` (older CAP) counts as waiting for data. The CAP
    reports a video start as a stall; ``is_starting_up`` tells the two apart. A report without it
    (older CAP) counts as a stall.
    """
    waiting_for_data = report.open_request_count is None or report.open_request_count > 0
    if report.is_stalled:
        return UeDemandState.NEEDS_DATA, "startup" if report.is_starting_up else "stalled"
    if report.playable_buffer_s < settings.low_buffer_threshold_s and waiting_for_data:
        return UeDemandState.NEEDS_DATA, "low_buffer_with_open_requests"
    if report.playable_buffer_s >= settings.high_buffer_threshold_s:
        return UeDemandState.STATIONARY, "buffer_at_or_above_high_threshold"
    if current_state is UeDemandState.NEEDS_DATA and not waiting_for_data:
        return UeDemandState.NEUTRAL, "no_open_requests"
    return current_state, "within_hysteresis_band"


@dataclass
class _UeControlState:
    demand_state: UeDemandState = UeDemandState.NEUTRAL
    entered_at_s: float = -math.inf


class BufferAwarePriorityController:
    """Applies priority changes through the backend's control adapter at L3 and above."""

    def __init__(
        self,
        *,
        signaling_level: str,
        settings: BufferAwarePriorityControllerSettings,
        log_path: Path | None = None,
    ) -> None:
        self._signaling_level = signaling_level.strip().upper()
        self._enabled = parse_signaling_level(self._signaling_level) >= 3
        self.settings = settings
        self._log = ControlDecisionLog(log_path)
        self._next_evaluation_s = 0.0
        self._ue_states: dict[int, _UeControlState] = {}

    def close(self) -> None:
        self._log.close()

    def demand_state(self, ue_id: int) -> UeDemandState:
        return self._ue_states.get(ue_id, _UeControlState()).demand_state

    def on_collaboration_tick(
        self,
        *,
        time_s: float,
        ue_ids: set[int],
        table: SharedStateTable,
        control: BackendControlAdapter,
    ) -> list[ControlDecision]:
        if not self._enabled or time_s < self._next_evaluation_s - 1e-9:
            return []
        interval = self.settings.control_interval_s
        self._next_evaluation_s = (math.floor(time_s / interval + 1e-9) + 1) * interval
        decisions: list[ControlDecision] = []
        for ue_id in sorted(ue_ids):
            report = table.read_cap_report(ue_id)
            if report is None:
                continue
            state = self._ue_states.setdefault(ue_id, _UeControlState())
            target, reason = classify_ue_demand(report, state.demand_state, self.settings)
            if target is state.demand_state:
                continue
            held_s = time_s - state.entered_at_s
            urgent = target is UeDemandState.NEEDS_DATA and report.is_stalled
            if held_s < self.settings.min_hold_s - 1e-9 and not urgent:
                continue
            baseline = control.read_baseline(ue_id)
            baseline_priority = baseline.priority if baseline.priority is not None else 1.0
            proposed = CspControlIntent(
                priority=baseline_priority * self.settings.priority_factor(target),
                max_downlink_mbps=None,
            )
            control.apply(ue_id, proposed)
            decision = ControlDecision(
                time_s=time_s,
                ue_id=ue_id,
                signaling_level=self._signaling_level,
                baseline=baseline,
                proposed=proposed,
                applied=True,
                reason=reason,
                demand_state=target.value,
                previous_demand_state=state.demand_state.value,
                cap_report=asdict(report),
            )
            state.demand_state = target
            state.entered_at_s = time_s
            decisions.append(decision)
            self._log.append(decision)
        return decisions
