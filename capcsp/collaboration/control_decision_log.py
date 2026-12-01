# Copyright 2026 VQEG Contributors
# SPDX-License-Identifier: MIT
"""Append-only ``csp-control.jsonl`` writer for CSPController decisions."""

from __future__ import annotations

import json
from pathlib import Path
from typing import TextIO

from capcsp.collaboration.types import ControlDecision


class ControlDecisionLog:
    """Writes one JSON row per decision; does nothing without a path."""

    def __init__(self, path: Path | None) -> None:
        self._path = path
        self._file: TextIO | None = None

    def append(self, decision: ControlDecision) -> None:
        if self._path is None:
            return
        if self._file is None:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            self._file = self._path.open("a", encoding="utf-8")
        self._file.write(json.dumps(decision.to_log_row(), allow_nan=False) + "\n")
        self._file.flush()

    def close(self) -> None:
        if self._file is not None:
            self._file.close()
            self._file = None
