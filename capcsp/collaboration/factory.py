# Copyright 2026 VQEG Contributors
# SPDX-License-Identifier: MIT
"""Wire collaboration components from an experiment configuration."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from capcsp.collaboration.adapters.fikore_control import FikoreControlAdapter, baseline_from_config
from capcsp.collaboration.adapters.noop_control import NoOpControlAdapter
from capcsp.collaboration.buffer_aware_priority_controller import (
    BufferAwarePriorityController,
    BufferAwarePriorityControllerSettings,
)
from capcsp.collaboration.cap_reporter import SfVCapReporter
from capcsp.collaboration.csp_controller import CSPController, DummyCSPController
from capcsp.collaboration.telemetry import CspTelemetryWriter, NoCspTelemetry
from capcsp.network.api import NetworkBackend
from capcsp.shared_state.signaling import parse_signaling_level
from capcsp.shared_state.table import SharedStateTable


# Values of the `csp_controller` configuration key
CSP_CONTROLLERS = (None, "dummy", "buffer_aware_priority")


@dataclass
class CollaborationContext:
    """Per-run collaboration stack used by :func:`capcsp.player.bridge.run_sessions`
    and :func:`capcsp.collaboration.runtime.run_collaboration_tick`."""

    table: SharedStateTable
    telemetry: CspTelemetryWriter
    signaling_level: str
    cap_reporter: SfVCapReporter
    control: FikoreControlAdapter | NoOpControlAdapter
    csp_controller: CSPController | None

    def apply_configured_baseline(self, ue_ids: set[int]) -> list[int]:
        """Apply ``csp_baseline_control_by_ue`` to the network before the first step.

        Runs at every signaling level, so that L0 to L2 runs start from the same scheduler
        state as L3 runs. Returns the UEs it applied a baseline to.
        """
        applied = []
        for ue_id in sorted(ue_ids):
            if self.control.has_configured_baseline(ue_id):
                self.control.apply(ue_id, self.control.read_baseline(ue_id))
                applied.append(ue_id)
        return applied


def build_collaboration_stack(
    config: dict[str, Any],
    *,
    table: SharedStateTable,
    backend: NetworkBackend,
    bridge: Any,
    plan_downlink_mbps_by_ue: dict[int, float] | None,
    csp_control_log_path: Path | None,
) -> CollaborationContext:
    signaling_level = str(config.get("signaling_level", "L0"))
    baseline = baseline_from_config(config.get("csp_baseline_control_by_ue"))
    network_backend = config.get("network_backend", "mock")
    if network_backend in ("transport_fikore", "constant_rate"):
        control: FikoreControlAdapter | NoOpControlAdapter = FikoreControlAdapter(
            backend, baseline_by_ue=baseline
        )
    else:
        control = NoOpControlAdapter(baseline_by_ue=baseline)

    csp_controller: CSPController | None = None
    controller_name = config.get("csp_controller")
    if controller_name not in CSP_CONTROLLERS:
        raise ValueError(f"Unsupported csp_controller {controller_name!r}")
    controller_settings = config.get("csp_controller_settings")
    if controller_name != "buffer_aware_priority" and controller_settings is not None:
        raise ValueError('csp_controller_settings needs csp_controller "buffer_aware_priority"')
    if parse_signaling_level(signaling_level) >= 3:
        if controller_name == "dummy":
            csp_controller = DummyCSPController(
                signaling_level=signaling_level,
                log_path=csp_control_log_path,
            )
        elif controller_name == "buffer_aware_priority":
            csp_controller = BufferAwarePriorityController(
                signaling_level=signaling_level,
                settings=BufferAwarePriorityControllerSettings.from_dict(controller_settings),
                log_path=csp_control_log_path,
            )

    telemetry = CspTelemetryWriter(
        table,
        getattr(backend, "csp_telemetry", None) or NoCspTelemetry(),
        plan_downlink_mbps_by_ue=plan_downlink_mbps_by_ue,
    )
    return CollaborationContext(
        table=table,
        telemetry=telemetry,
        signaling_level=signaling_level,
        cap_reporter=SfVCapReporter(bridge),
        control=control,
        csp_controller=csp_controller,
    )
