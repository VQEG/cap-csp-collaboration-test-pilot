# Copyright 2026 VQEG Contributors
# SPDX-License-Identifier: MIT
"""Collaboration control types (network-side actions, audit rows)."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any


# Scheduler priority of every UE, video or background, when nothing else is configured. It
# matches the priority that the parametric cells (M01-M11) give all UEs.
DEFAULT_BASELINE_PRIORITY = 1.0


@dataclass(frozen=True)
class CspControlIntent:
    """Backend-agnostic control intent; adapters map this to concrete knobs."""

    priority: float | None = None
    max_downlink_mbps: float | None = None


@dataclass(frozen=True)
class ControlDecision:
    """One CSPController tick outcome for JSONL audit."""

    time_s: float
    ue_id: int
    signaling_level: str
    baseline: CspControlIntent
    proposed: CspControlIntent
    applied: bool
    reason: str
    demand_state: str | None = None
    """Demand state the controller put the UE in, if it uses demand states"""
    previous_demand_state: str | None = None
    cap_report: dict[str, Any] | None = None
    """The CAP report the decision is based on"""

    def to_log_row(self) -> dict[str, Any]:
        row: dict[str, Any] = {
            "record_type": "control_applied" if self.applied else "control_proposal",
            "time_s": self.time_s,
            "ue_id": self.ue_id,
            "signaling_level": self.signaling_level,
            "baseline": asdict(self.baseline),
            "proposed": asdict(self.proposed),
            "applied": self.applied,
            "reason": self.reason,
        }
        if self.demand_state is not None:
            row["demand_state"] = self.demand_state
            row["previous_demand_state"] = self.previous_demand_state
        if self.cap_report is not None:
            row["cap_report"] = self.cap_report
        return row
