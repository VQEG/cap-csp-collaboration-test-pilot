# Experiments and Configuration

An experiment configuration defines the player policy, signaling level, network condition, swipe model, media content, and random seed. The runner expands configuration grids into cell runs and records the realized parameters alongside output metrics.

## Reproducibility

Simulation results are deterministic for the same configuration, input files, code revisions and seeds. Wall-clock timestamps and execution times in the manifest vary between runs.

`tests/test_runs.py` checks session records, network steps, shared-state writes and telemetry across separate processes with different Python hash seeds.

The FikoRE run seed is `network.fikore_section_overrides.Global.seed`. Parametric synthesis uses this seed for background sessions, positions and mobility timelines. Each player session has its own `config.seed` for the user model. The playlist follows the content catalogue order.

The grid runner pairs these seeds across signaling levels. See [Experiment Grid](#experiment-grid) for the seed formulas.

## Cell Runs

A cell run models all video UEs competing within a shared network instance. The UEs of a cell can use different player behaviours, as real users run different apps. All UEs of a cell share the signaling level. The number of UEs per cell is a grid axis.

The runner initializes one session per UE and one shared network backend. Cell-level aggregations are computed once all session records complete.

## Network Conditions

Conditions use descriptive identifiers mapped to backend-specific parameters.

FikoRE conditions use `network.parametric_cell`. The [parametric conditions reference](../configs/experiments/layered/README.md) defines M01–M11, the Core-6 subset and the configurable load, geometry, arrivals, mobility and static cap. `capcsp/network/parametric_cell.py` defines accepted values and defaults.

Each run synthesizes its scenario and any control timeline from the run seed. The harness also supports a raw scenario through `network.fikore_base_ini`. Set one of `parametric_cell` and `fikore_base_ini`, not both.

This excerpt shows the network block of a run configuration:

```json
{
  "network_backend": "transport_fikore",
  "network": {
    "congestion_control": "cubic",
    "receive_window_bytes": 262144,
    "tcp_connection_mode": "persistent",
    "max_idle_tcp_connections_per_ue": 6,
    "step_ms": 10,
    "study_ues": ["studyVqeg"],
    "ack_over_link": true,
    "delay_budget_s": null,
    "random_v": null,
    "parametric_cell": {
      "preset": "M04"
    },
    "fikore_section_overrides": {
      "Global": {"seed": 20260927}
    }
  }
}
```

The transport and ACK-path settings are described in [Transport Models](network-backend-api.md#transport-models). Delay sources are described in [Latency Decomposition](network-backend-api.md#latency-decomposition).

The harness replays a scenario's control timeline over the co-simulation socket. See [Scenario Templates and Socket Timeline Replay](fikore-cosim.md#scenario-templates-and-socket-timeline-replay) for path resolution and timing.

## Content Registry

The runner reads the SFV JSON content format. It loads the file given by `content`, relative to the experiment configuration. Without `content`, it uses the SFV smoke-test fixture.

The catalogue contains:

- `schemaVersion` and `videos`
- `videoId`, `manifestUrl`, `manifestBytes`, `durationS` and `segmentDurationS` per video
- `representations.video` with representation IDs, bitrate, dimensions, codec, frame rate and initialization resource sizes
- `segments` with `index`, `startS`, `durationS`, `url` and `bytes` per representation

The player resolves manifests, initialization resources and media segments to exact byte sizes before submitting network requests. Offline runs use these sizes without fetching the URLs.

The checked-in catalogues are:

- `sfv-reference-implementation/fixtures/content/content.json`: three 6 s smoke-test videos (`180`–`650 kbps`).
- `configs/content/sfv-portrait-hd-90s.json`: a **provisional** synthetic 18-video (`8 s` each, `4 × 2 s` segments, 6-rung portrait Full HD `270×480`–`1080×1920` ladder at `300`–`8000 kbps`) catalogue used to sustain `65 s` multi-swipe runs without feed exhaustion while Michi's group finalizes the pilot catalogue; see [Decision Status and Action Items](decision-status-and-todos.md#player-and-video-definitions).
- `configs/content/aomctc-a2-2k-long/<encoder>-segment-<n>s.json`: per-title ladders from real encodes of the 17 long AOM CTC a2_2k clips (5–19 s, 161 s per feed), one catalogue per encoder (x264, x265, VP9, libaom and SVT-AV1) and segment duration (1, 2, 4 and 5 s). Each video has up to five rungs, one per VMAF v1 5H target from 50 to 90. The representation sizes are measured; only their split into segments is synthetic. See the [catalogue README](../configs/content/aomctc-a2-2k-long/README.md).

## Experiment Grid

A grid file expands into one experiment configuration per cell. `capcsp grid` runs the cells in parallel. Existing grids are in `configs/grids/`. Save the following example in that directory so its relative base path resolves:

```json
{
  "grid_id": "example-grid",
  "base": "../experiments/b1-b2-two-ue-fikore.json",
  "conditions": {
    "M01": {"condition": "M01", "network": {"parametric_cell": {"preset": "M01"}}},
    "M04": {"condition": "M04", "network": {"parametric_cell": {"preset": "M04"}}}
  },
  "signaling_levels": ["L0"],
  "ue_counts": [1],
  "behavior_mixes": {"b1": ["simple"], "b2": ["preload"]},
  "replications": 5,
  "network_seed_base": 20260927
}
```

The keys:

- `base`: a normal experiment configuration, as a path relative to the grid file or inline as an object. Every cell starts from it. The [simulator explorer](simulator-explorer/README.md) writes grid files with an inline base.
- `conditions`: named partial configurations. Each is merged over the base: objects merge key by key, other values replace. Without `conditions`, the grid uses the base condition.
- `content_catalogues`: optional named content catalogues, as paths relative to the grid file, for example `{"svtav1-seg2s": "../content/aomctc-a2-2k-long/svtav1-segment-2s.json"}`. Each replaces the `content` of the base. Without this axis, all cells use the content of the base.
- `signaling_levels`: the signaling levels. All UEs of a cell share one level.
- `ue_counts`: the number of video UEs per cell.
- `behavior_mixes`: named behaviour patterns. A pattern repeats over the UEs of a cell, so `["simple", "preload"]` gives B1, B2, B1, B2 for four UEs. Each behaviour takes its session settings from the first base session with that behaviour.
- `replications`: the number of replications. Replication r sets the FikoRE seed to `network_seed_base + r` and the seed of UE k to `1000 r + k`. Cells of the same replication therefore see the same radio and the same users, so they can be compared in pairs.

Each cell is named `<grid_id>-<condition>-<level>-<n>ue-<mix>-r<replication>`. With `content_catalogues`, the catalogue name follows the condition. Names are lowercased and replication numbers have at least two digits, such as `r01`. The default output directory is `output/grids/<grid_id>`. It holds one directory per cell and these merged files:

- `index.csv` lists every cell with its axis values, a hash of its configuration, its status and its wall-clock time.
- `kpis.csv` merges the per-UE KPI tables of all finished cells.
- `cell-kpis.csv` holds one [cell KPI](results-and-scoring.md#cell-kpis) row per finished cell.

Both KPI files add the content catalogue, UE count, behaviour mix and replication as leading columns. Each cell directory also holds its resolved `experiment.json`.

A cell is finished when its manifest says `completed`, its saved configuration matches, and `kpis.csv` exists. A new invocation skips these cells. It reruns failed or changed cells. This check compares configuration, not code revisions or the contents of referenced input files. Use `--force` after code or content changes to rerun finished cells. Use `--list` to inspect cells without running them. A failed cell writes `error.log` and does not stop the others.

Collaboration configuration keys, including `csp_controller`, are listed in [Collaboration Runtime](collaboration.md#configuration). The [L3 comparison grid](../configs/grids/l3-priority-vs-l2.json) runs the buffer-aware priority controller against paired L2 runs. Its settings are validated at every level, but the controller is created only at L3 and above.

Swipes come from the SFV `userModel` of each session. The grid configurations in `configs/grids/layered-*.json` use the simple `seeded` model, which draws the time between swipes uniformly from `watchDurationRangeS` (2–16 s) with the session seed. That time runs from the previous swipe, so loading delays and stalls count towards it. Single-run and scripted examples keep fixed `swipeTimesS`. Without `swipe_profile`, records use the common user model type, `scripted` when no user model is set, or `mixed` when types differ between sessions. Swipe profiles are not yet a grid axis.

## Constant-Rate Backend

The `constant_rate` backend gives every UE a dedicated constant downlink rate; see the [Network Backend API](network-backend-api.md#constant-rate-backend) for its behaviour. Its settings go into the `network` object of the experiment configuration:

```json
{
  "network_backend": "constant_rate",
  "network": {
    "step_s": 0.01,
    "downlink_rate_mbps": 1.0,
    "downlink_rate_mbps_by_ue": {"1": 4.0},
    "synthetic_delay_ms": 25,
    "cancellation_tail_bytes": 0
  }
}
```

- `step_s`: length of one `NetworkStep` in seconds, 0.01 by default.
- `downlink_rate_mbps`: rate of every UE without an entry in `downlink_rate_mbps_by_ue`. It may be left out if every UE has one.
- `downlink_rate_mbps_by_ue`: optional rate per UE ID, overriding `downlink_rate_mbps`.
- `synthetic_delay_ms`: minimum wait after submission before a request can receive bytes, 0 by default.
- `cancellation_tail_bytes`: bytes a request may still receive after its cancellation, 0 by default.

Rates are in Mbps of application payload (10^6 bit/s). `configs/experiments/b1-b2-two-ue-constant-rate.json` runs B1 and B2 at 1 Mbps each with a 25 ms delay:

```bash
uv run capcsp run configs/experiments/b1-b2-two-ue-constant-rate.json
```

## Trace Backend

Trace replay is planned. The runner does not accept `network_backend: "trace"` yet. The trace format and per-UE sharing rules remain to be defined.

## Configuration Validation

`capcsp run` reads JSON. `load_config()` checks these values before backend or player startup:

- `network_backend` must be `mock`, `constant_rate` or `transport_fikore`.
- `network` must be an object.
- `duration_s` must be positive.
- `sessions` must be non-empty and have unique non-negative integer UE IDs.
- Each `player_behavior` must be `simple` or `preload`.
- `signaling_level` must be L0–L4.
- `clock_mode` must be `"simulation"`.
- Scoring and controller settings must pass their respective validators.

Backend constructors check their network settings. SFV validates the content, rule settings and actions during player initialization or execution. Validation is not a single schema pass.

For `transport_fikore`, `network.step_ms` controls the player-facing step duration. `network.csp_telemetry_interval_s` must be finite and at least 0.001 s. It need not align with the step duration. The [telemetry sampler](network-backend-api.md#interface-definition) reports when a due boundary is reached.

Parametric cells select proportional fair scheduling. Raw INIs can select other schedulers. Priority weights all non-round-robin metrics in the pinned FikoRE code; round robin ignores it. The runner does not enforce a scheduler choice for L3.

FikoRE runs use separate temporary working directories and Unix socket paths. Explicit baseline priorities are resolved as described in [Baseline Priorities](signaling.md#baseline-priorities).

## Backend Comparisons

Use the implemented backends for these comparisons:

- `mock` for interface tests
- `constant_rate` for dedicated-rate player baselines
- `transport_fikore` for shared-cell scheduling and L3 feedback

Trace replay and real HTTP remain planned. Condition labels do not imply identical numerical traces across backends.

The [run outputs reference](results-and-scoring.md#run-output) defines the manifest and output files.
