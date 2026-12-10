"""KPIs of a whole cell: background UEs, fairness across all UEs and L3 control activity.

Priority is zero-sum under proportional-fair scheduling: what an L3 controller gives the video
UEs it takes from the other UEs of the cell. The per-UE KPIs only cover the video UEs, so these
KPIs add the background UEs and summarize what the controller did.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

from capcsp.runner.kpis import collect_cell_fairness, collect_kpis, jain_fairness


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def collect_background_ue_kpis(run_dir: Path) -> list[dict[str, Any]]:
    """One row per background UE: active time, delivered bytes, goodput while active and target rate."""
    totals: dict[str, dict[str, Any]] = {}
    for sample in _read_jsonl(run_dir / "background-telemetry.jsonl"):
        row = totals.setdefault(
            sample["background_ue"],
            {
                "background_ue": sample["background_ue"],
                "active_s": 0.0,
                "delivered_bytes": 0,
                "target_rate_mbps": sample["target_rate_mbps"],
            },
        )
        row["active_s"] += sample["active_s"]
        row["delivered_bytes"] += sample["delivered_bytes"]
    rows = []
    for row in totals.values():
        if row["active_s"] <= 0:
            continue
        goodput = row["delivered_bytes"] * 8 / row["active_s"] / 1e6
        rows.append(
            {
                **row,
                "goodput_while_active_mbps": goodput,
                "target_attainment_ratio": goodput / row["target_rate_mbps"] if row["target_rate_mbps"] else None,
            }
        )
    return rows


def collect_control_time_shares(run_dir: Path, end_s: float) -> dict[str, float]:
    """Seconds that the video UEs spent in each demand state of the L3 controller, summed over UEs."""
    seconds: dict[str, float] = {}
    rows_by_ue: dict[int, list[dict[str, Any]]] = {}
    for row in _read_jsonl(run_dir / "csp-control.jsonl"):
        if row.get("applied") and row.get("demand_state"):
            rows_by_ue.setdefault(row["ue_id"], []).append(row)
    for rows in rows_by_ue.values():
        rows.sort(key=lambda row: row["time_s"])
        for row, following in zip(rows, [*rows[1:], None]):
            until = following["time_s"] if following else end_s
            seconds[row["demand_state"]] = seconds.get(row["demand_state"], 0.0) + max(0.0, until - row["time_s"])
    return seconds


def collect_cell_kpis(run_dir: Path) -> dict[str, Any]:
    """One row for the run in `run_dir`.

    - `video_goodput_mean_mbps`: mean goodput of the video UEs, as in kpis.csv
    - `background_ue_count`: background UEs that had a session attached at some time
    - `background_goodput_mean_mbps`: bytes of all background UEs over their summed active time
    - `background_target_attainment_ratio`: that goodput divided by the mean target rate, weighted by active time
    - `video_hossfeld_*`, `video_jain_*`: the fairness among the video UEs, from `collect_cell_fairness`
    - `jain_all_ue_goodput`: Jain's index over the goodput of every video and background UE
    - `l3_control_changes`: priority changes the controller applied
    - `l3_needs_data_s`, `l3_stationary_s`: time the video UEs spent boosted or lowered, summed over UEs
    """
    manifest = json.loads((run_dir / "run-manifest.json").read_text(encoding="utf-8"))
    end_s = manifest.get("sim_time_s", manifest["config"]["duration_s"])
    video_rows = collect_kpis(run_dir)
    background_rows = collect_background_ue_kpis(run_dir)
    video_goodputs = [row["goodput_mbps"] for row in video_rows if row.get("goodput_mbps") is not None]
    background_active_s = sum(row["active_s"] for row in background_rows)
    background_bytes = sum(row["delivered_bytes"] for row in background_rows)
    background_goodput = background_bytes * 8 / background_active_s / 1e6 if background_active_s > 0 else None
    control_rows = [row for row in _read_jsonl(run_dir / "csp-control.jsonl") if row.get("applied")]
    time_shares = collect_control_time_shares(run_dir, end_s)
    row: dict[str, Any] = {
        "run_id": manifest["run_id"],
        "condition": manifest["config"].get("condition"),
        "signaling_level": manifest["config"].get("signaling_level"),
        "csp_controller": manifest["config"].get("csp_controller"),
        "video_ue_count": len(video_rows),
        "video_goodput_mean_mbps": sum(video_goodputs) / len(video_goodputs) if video_goodputs else None,
        "background_ue_count": len(background_rows),
        "background_goodput_mean_mbps": background_goodput,
        "background_target_attainment_ratio": background_target_attainment(background_rows),
        **{f"video_{key}": value for key, value in collect_cell_fairness(video_rows).items() if key != "ue_count"},
        "jain_all_ue_goodput": jain_fairness(
            video_goodputs + [row["goodput_while_active_mbps"] for row in background_rows]
        ),
        "l3_control_changes": len(control_rows),
        "l3_needs_data_s": time_shares.get("needs_data", 0.0),
        "l3_stationary_s": time_shares.get("stationary", 0.0),
    }
    return {key: round(value, 4) if isinstance(value, float) else value for key, value in row.items()}


def background_target_attainment(background_rows: list[dict[str, Any]]) -> float | None:
    """Delivered bytes over the bytes the targets ask for in the same active time, over all background UEs.

    This equals the pooled goodput divided by the mean target rate weighted by active time.
    """
    target_bits = sum(row["target_rate_mbps"] * 1e6 * row["active_s"] for row in background_rows)
    if target_bits <= 0:
        return None
    return sum(row["delivered_bytes"] * 8 for row in background_rows) / target_bits


def write_cell_kpis(rows: list[dict[str, Any]], path: Path) -> None:
    if not rows:
        return
    with open(path, "w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
