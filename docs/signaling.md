# Signaling and Shared State

The signaling level sets what network information the CAP may receive and whether a network-side `CSPController` may read CAP reports. The selected rules and backend stay the same across levels. How the harness moves the data is in [Collaboration Runtime](collaboration.md).

## Signaling Levels

The harness stores CSP telemetry and CAP reports at every level. A configured plan rate is seeded at run start from L1. Read filters control visibility:

- **L0**: the CAP receives no CSP fields. The policy relies on its download history.
- **L1**: the CAP receives the provisioned downlink rate (`plan_downlink_mbps`).
- **L2**: the CAP receives all `CspFields`.
- **L3**: as L2. In addition, a `CSPController` may read CAP reports and act on the CSP.
- **L4**: planned L3 collaboration plus a future capacity trace. The accepted `L4` setting currently uses L3 visibility and controller behavior without an oracle.

At L1 and above, B1 and B2 use `plan_downlink_mbps` when it is positive:

- The ABR estimate is limited to the plan rate times `rule_config.planSafetyFactor`.
- `planSafetyFactor` defaults to the throughput estimator's safety factor. Its default is defined in [Baseline Policies](player-api.md#baseline-policies).
- The plan lowers an existing estimate. With no estimate, it is used only when `rule_config.usePlanOnColdStart` is `true`. That option is off by default.
- If no representation fits the limit, the rule still selects the lowest representation.

`plan_downlink_mbps_by_ue` supplies the plan rate explicitly. Without that map, `transport_fikore` derives it from `network.parametric_cell.study_dl_rmax_mbps`, when set. An explicit map takes precedence as a whole; missing UE entries do not fall back to the static cap.

B1 and B2 do not yet use the live L2 fields in decisions. At L3 and above, a configured controller can change network scheduling independently of those player rules.

Unavailable measurements default to `None`. Backends must not fabricate synthetic values for missing metrics.

## CSP Telemetry Fields

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class CspFields:
    updated_at_s: float
    plan_downlink_mbps: float | None
    achieved_throughput_mbps: float | None
    rtt_ms: float | None
    loss_rate: float | None
    congestion_rate: float | None
```

- `plan_downlink_mbps`: provisioned downlink rate, derived as described in [Signaling Levels](#signaling-levels).
- `achieved_throughput_mbps`: delivered downlink throughput over the preceding telemetry interval. It represents measured delivery, not estimated spare capacity or maximum channel rate.

The mapper in `capcsp/collaboration/adapters/fikore_mapper.py` uses these fields directly:

- `throughput_mbps` → `achieved_throughput_mbps`
- `rtt_ms` → `rtt_ms`
- `drop_rate` → `loss_rate`
- `ce_rate` → `congestion_rate`

FikoRE's sampler computes `drop_rate` as lost bytes divided by delivered plus lost bytes over the interval. Lost bytes include drops and expiry. `ce_rate` uses CE packet counters and an MSS-based estimate of received packets. It is `None` when no packets were received. With marking disabled and received packets present, it is 0.

Under FikoRE co-simulation, `rtt_ms` comes from the modelled transport's acknowledgement path. FikoRE's one-way PDCP latency remains a separate backend measurement and is not doubled to manufacture RTT.

The placement of transport RTT in CSP telemetry remains an [open design question](decision-status-and-todos.md#l3-bidirectional-collaboration-controller).

The backend samples CSP telemetry at `network.csp_telemetry_interval_s` (1 s by default). Sampling happens on the first player-facing step that reaches each due boundary. Each sample covers the time since the previous sample. The final poll closes any remaining partial interval.

Achievable channel rate is another candidate L2 field. It is not part of `CspFields`. This is tracked in [Decision Status](decision-status-and-todos.md#l3-bidirectional-collaboration-controller).

## CAP Telemetry Reports

```python
@dataclass(frozen=True)
class CapReport:
    time_s: float
    is_stalled: bool
    playable_buffer_s: float
    current_video_id: str
    swipe_rate_per_s: float
    open_request_count: int | None = None
    outstanding_request_bytes: int | None = None
    prefetched_next_videos_s: float | None = None
    is_starting_up: bool | None = None
```

- `is_stalled`: playback waits for data. This is also true before the first frame of each video.
- `is_starting_up`: the current video waits for its first frame. Together with `is_stalled`, it tells a video start after a swipe from a stall during playback.
- `open_request_count`: requests that are created, queued or active, that is, still waiting for bytes. Requests being cancelled do not count.
- `outstanding_request_bytes`: the bytes these requests still need. A request with an unknown size contributes 0 bytes.
- `prefetched_next_videos_s`: seconds of video cached for the videos after the current one in the playlist. A segment cached in several representations counts once.

The demand fields tell a controller whether a UE with a low buffer actually waits for data, or whether it has nothing left to fetch, for example at the end of a video. A CAP that does not send the last four fields leaves them `None`.

The SFV engine emits an initial report. Later reports are due when any of these values changes relative to the last emitted report:

- `is_stalled` or `is_starting_up`
- `current_video_id`
- `playable_buffer_s` or `prefetched_next_videos_s` by at least `config.capReport.bufferDeltaS` (default 1.0 s)
- `open_request_count` between zero and non-zero

Byte progress alone does not trigger a report. Reports are separated by at least `config.capReport.minIntervalS` (default 1.0 s). While the gate is closed, transitions are compared with the last emitted state. The first later poll reports the current state if it still differs enough. A transient change that has already reversed may produce no report. The final poll bypasses the time limit but still requires a changed state.

CAP reports are application telemetry. They are separate from SFV rule actions.

## Shared State Interface

```python
from typing import Protocol


class SharedStateTable(Protocol):
    def read_csp_fields(self, ue_id: int) -> CspFields | None: ...

    def write_csp_fields(
        self, ue_id: int, fields: CspFields, *, extensions: dict | None = None
    ) -> None: ...

    def read_cap_report(self, ue_id: int) -> CapReport | None: ...

    def write_cap_report(self, ue_id: int, report: CapReport) -> None: ...
```

Writes store the full payload. Optional `extensions`, such as radio hints from FikoRE, go to the log but not into `CspFields`. Reads return only the fields the signaling level permits. Only the Python harness uses the table; the CAP process does not read it.

## Reference Implementation

`InMemorySharedStateTable` in `capcsp/shared_state/` holds the latest `CspFields` and `CapReport` per UE. It appends a row to `shared-state.jsonl` each time a UE's stored CSP fields or CAP report change. Each row is a JSON object with at least:

- `record_type`: `"write"`, or `"read"` when `log_reads` is on
- `direction`: `"csp_to_cap"` or `"cap_to_csp"`
- `ue_id`, `time_s`, `signaling_level`
- `payload`: `csp_fields` with optional `extensions`, or `cap_report`

## Data Sources Across Modes

- **Offline co-simulation**: the backend's CSP telemetry source samples the link beside the byte path, as described in the [Network Backend API](network-backend-api.md). The harness maps the samples to `CspFields`.
- **Planned emulated live mode**: a collector would translate live FikoRE metrics into `CspFields`. This adapter is not implemented in the pilot.

All telemetry records use backend simulation or elapsed run time.

## L3 Network Controller Interface

At L3, a `CSPController` reads CAP reports from the table and may adjust scheduling per UE through a `UeControl` (scheduler priority and rate cap). `FikoreControlAdapter` maps a `CspControlIntent` to `TransportBackend.set_ue_control`. FikoRE applies these changes through its [control protocol](fikore-cosim-messages.md#set). The wire protocol supports other knobs, but the pilot control intent exposes only priority and a downlink rate cap.

Two controllers exist, selected with `csp_controller`:

- `"dummy"`: `DummyCSPController` logs a proposal (priority × 2 on a stall) and never applies it.
- `"buffer_aware_priority"`: `BufferAwarePriorityController` applies priority changes, as described below.

Below L3, neither controller is created, so an L2 run with the same configuration is the reference for an L3 run.

## L3 Buffer-Aware Priority Controller

The controller selects a priority multiplier from the latest CAP report. With the default settings, it raises priority while a UE needs data and lowers it while the buffer is high. It changes scheduler priority and leaves rate caps unchanged.

Priority only has an effect under a scheduler that uses it. The parametric cells (M01–M11) use proportional fair scheduling, where priority weights the share of resource block groups. `constant_rate` ignores priority, because its UEs do not share capacity, and `mock` has no control plane.

### Baseline Priorities

The parametric cells give video and background UEs priority 1 by default. Explicit baseline controls or scenario overrides can change this.

The controller scales each video UE's baseline priority. The baseline is, in this order:

1. The `priority` in `csp_baseline_control_by_ue`, applied through the adapter before the first step at every signaling level
2. The priority that the FikoRE scenario gives the study UE group, including `fikore_ue_overrides`
3. Priority 1

A baseline entry that sets only a rate cap still inherits the scenario priority on `transport_fikore`. The buffer-aware controller leaves that cap unchanged. The manifest records resolved priorities in `baseline_priority_by_ue`. FikoRE runs also record background priorities in `background_priority_by_group` when background groups exist.

### Demand States

At the first step and each due `control_interval_s` boundary, the controller reads the latest CAP report of each video UE and decides on one of three states:

| State | Condition | Priority |
|---|---|---|
| `needs_data` | `is_stalled` is true, including startup, or `playable_buffer_s` below `low_buffer_threshold_s` while `open_request_count` > 0 | baseline × `needs_data_priority_factor` |
| `stationary` | not stalled and `playable_buffer_s` at or above `high_buffer_threshold_s` | baseline × `stationary_priority_factor` |
| `neutral` | initial state; after `needs_data` when the UE has no open requests, is not stalled and is below the high threshold | baseline |

The conditions are checked in the order shown. Otherwise a UE keeps its state. This hysteresis keeps the controller from following every segment download. A report without `open_request_count` (an older CAP) counts as waiting for data.

A UE stays in a new state for at least `min_hold_s`. A report with `is_stalled: true` bypasses this hold at the next controller evaluation. `is_starting_up` selects the reason `startup`; otherwise the reason is `stalled`. It does not cause an extra evaluation between control ticks.

A low buffer with open requests can raise priority before a stall. CAP reporting and controller evaluation have separate intervals. A stall may begin before either side reports or acts on it.

### Settings

All thresholds and factors are in `csp_controller_settings`, so a grid can sweep them:

| Key | Default | Meaning |
|---|---|---|
| `control_interval_s` | 1.0 | Time between scheduled evaluations |
| `low_buffer_threshold_s` | 5.0 | Below this playable buffer, a UE with open requests needs data |
| `high_buffer_threshold_s` | 7.5 | At or above this playable buffer, a UE is stationary |
| `needs_data_priority_factor` | 8.0 | Multiplier while the UE needs data |
| `stationary_priority_factor` | 0.75 | Multiplier while the UE is stationary |
| `min_hold_s` | 2.0 | Minimum time in a state |

The implementation defaults are defined by `BufferAwarePriorityControllerSettings` in `capcsp/collaboration/buffer_aware_priority_controller.py`. All values must be finite numbers. The interval and both priority factors must be positive. The thresholds must satisfy `0 <= low <= high`, and `min_hold_s` must be non-negative.

Thresholds are in seconds of playable buffer. With the default two-segment active target, a 5 s catalogue can hold more buffer than a 2 s catalogue. Choose thresholds that the selected player and content can reach.

### Factor Sweep

The checked-in [L3 comparison grid](../configs/grids/l3-priority-vs-l2.json) fixes the controller settings and pairs L2 with L3. To sweep factors or thresholds, use separate grid files or condition overlays with different `csp_controller_settings`. There is no dedicated controller-settings grid axis.

Earlier local observations are described in [L3 Priority Experiments](results-and-scoring.md#l3-priority-experiments). Their source revisions belong with their results.

### Side Effects to Evaluate

- **Fairness**: priority changes redistribute shared radio resources. They can reduce background service. Compare the [cell KPIs](results-and-scoring.md#cell-kpis) between paired runs. A priority budget remains a possible extension.
- **Oscillation**: the player estimates throughput from its own downloads. A priority change can affect that estimate and later ABR choices. Hysteresis and the minimum hold limit controller state changes.
- **Data waste**: a boost during prefetching is wasted when the user swipes away before the prefetched video plays. Compare `data_wastage_ratio` between L2 and L3.
- **Paired comparison**: L3 and L2 runs must use the same seeds, swipes and conditions, so that the controller is the only difference. The grid runner gives every signaling level the same seeds; see `configs/grids/l3-priority-vs-l2.json`.

### Output

Every applied change is a row in `csp-control.jsonl` with `record_type` `"control_applied"`, the `demand_state` and `previous_demand_state`, the `reason` (`startup`, `stalled`, `low_buffer_with_open_requests`, `buffer_at_or_above_high_threshold` or `no_open_requests`) and the `cap_report` it is based on.

### Not Yet Covered

- `outstanding_request_bytes` and `prefetched_next_videos_s` are reported but not used to select demand states.
- Rate caps, and other knobs such as the delay budget.
- Background UEs that are SFV players themselves (Pablo's second scenario).
- Evaluation with several video UEs per cell. A common priority multiplier preserves their relative weights while changing their weight against background UEs.

## L4 Capacity Oracle

The planned L4 oracle supplies a piecewise-constant trace of future available capacity. The pilot has no trace generator or player delivery path yet.

The proposed single-UE source is an offline full-buffer FikoRE run with matching channel, mobility and background-load seeds.

For multi-UE runs, future capacity depends on mutual scheduling competition among adaptive players. Multi-UE experiments must document whether L4 is evaluated as an exogenous upper bound or a demand-coupled oracle trace.
