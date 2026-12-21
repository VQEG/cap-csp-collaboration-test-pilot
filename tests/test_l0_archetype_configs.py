"""Validation and end-to-end execution checks for L0 archetype example configs and grids."""

import shutil
from pathlib import Path

import pytest

from capcsp.runner.grid_specification import GridSpecification
from capcsp.runner.kpis import collect_kpis
from capcsp.runner.run import load_config, run_experiment
from capcsp.runner.terminal_display import grid_summary_table, kpi_table

CONFIGS = Path(__file__).resolve().parents[1] / "configs"


def test_l0_archetype_experiment_and_grid_configs_parse() -> None:
    cr_cfg = load_config(CONFIGS / "experiments" / "l0-archetypes" / "constant-rate-a1-vs-a2-htw.json")
    assert cr_cfg["content_loops"] == 3
    m04_cfg = load_config(CONFIGS / "experiments" / "l0-archetypes" / "m04-a5-balanced-htw.json")
    assert m04_cfg["condition"] == "M04"

    core4 = GridSpecification.from_file(CONFIGS / "grids" / "l0-archetypes-core4-5g.json").cells()
    assert len(core4) == 5 * 2 * 8 * 3
    full6 = GridSpecification.from_file(CONFIGS / "grids" / "l0-archetypes-full6-5g.json").cells()
    assert len(full6) == 5 * 2 * 12 * 3


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js is not installed")
def test_constant_rate_a1_vs_a2_archetypes_run_end_to_end(tmp_path: Path) -> None:
    cfg_path = CONFIGS / "experiments" / "l0-archetypes" / "constant-rate-a1-vs-a2-htw.json"
    out_dir = tmp_path / "out"
    manifest = run_experiment(cfg_path, out_dir)
    assert manifest["status"] == "completed"
    rows = collect_kpis(out_dir)
    assert len(rows) == 2
    a1_row, a2_row = rows
    assert a1_row["archetype"] == "A1_Zapper"
    assert a2_row["archetype"] == "A2_Quality"
    assert a1_row["played_vmaf_mean"] is not None and a2_row["played_vmaf_mean"] is not None
    assert a1_row["sfv_nt_mos_dead_zone"] is not None and a2_row["sfv_nt_mos_dead_zone"] is not None
    assert (
        a1_row["sfv_nt_mos_blank_penalized"] is not None
        and a2_row["sfv_nt_mos_blank_penalized"] is not None
    )
    # Under rapid skip streaks at 2.5 Mbps, breadth-first A1_Zapper starts faster while A2_Quality targets higher VMAF
    assert a1_row["swipe_to_playback_delay_mean_s"] < a2_row["swipe_to_playback_delay_mean_s"]
    assert a2_row["played_vmaf_mean"] > a1_row["played_vmaf_mean"]

    # Terminal tables show configured archetype names instead of collapsing both into "B2 (preload)"
    run_cells = list(kpi_table(rows, "test").columns[1].cells)
    summary_cells = list(grid_summary_table(rows).columns[1].cells)
    assert run_cells == ["A1_Zapper (preload)", "A2_Quality (preload)"]
    assert summary_cells == ["A1_Zapper (preload)", "A2_Quality (preload)"]
