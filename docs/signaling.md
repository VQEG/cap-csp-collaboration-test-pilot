# Signaling and Shared State

The signaling level sets what network information the CAP may receive and whether a network-side `CSPController` may read CAP reports. It does not change the player engine or the network backend. How the harness moves the data is in [Collaboration Runtime](collaboration.md).

## Signaling Levels

The harness writes all CSP fields and CAP reports to the shared table at every level. The level filters what can be read back:

- **L0**: the CAP receives no CSP fields. The policy relies on its download history.
- **L1**: the CAP receives the provisioned downlink rate (`plan_downlink_mbps`).
- **L2**: the CAP receives all `CspFields`.
- **L3**: as L2. In addition, a `CSPController` may read CAP reports and act on the CSP.
- **L4**: the CAP receives a capacity oracle trace. The harness does not implement L4 yet.

At `L1` and above, `B1` and `B2` use one CSP field: when `plan_downlink_mbps` is set and positive, they cap their ABR bitrate ceiling at `plan_downlink_mbps * planSafetyFactor`. `planSafetyFactor` defaults to the safety factor of the throughput estimator. The cap only lowers the throughput estimate (it sets the estimate only on a cold start when `usePlanOnColdStart` is true), and without a plan rate the policies behave as at `L0`. A `transport_fikore` run with `parametric_cell.study_dl_rmax_mbps` derives the plan rate from that static cap automatically, unless `plan_downlink_mbps_by_ue` sets it explicitly. The `L2` live telemetry fields (`achieved_throughput_mbps`, `rtt_ms`, `loss_rate`, `congestion_rate`) reach the player but are not consumed by the `B1` and `B2` rules yet; this is tracked in [Decision Status and Action Items](decision-status-and-todos.md). At `L3`, the buffer-aware priority controller changes the scheduler priority of the video UEs (see [below](#l3-buffer-aware-priority-controller)).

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

- `plan_downlink_mbps`: provisioned tariff rate from experiment configuration.
- `achieved_throughput_mbps`: delivered downlink throughput over the preceding telemetry interval. It represents measured delivery, not estimated spare capacity or maximum channel rate.

Field mappings from backend telemetry to `CspFields` are logged explicitly. For example, radio packet drop rate maps to `loss_rate` only when configured for that experiment.

Under FikoRE co-simulation, `rtt_ms` comes from the modelled transport's acknowledgement path. FikoRE's one-way PDCP latency remains a separate backend measurement and is not doubled to manufacture RTT.

`rtt_ms` is a transport measurement. A network operator does not see the end-to-end TCP round trip; the application's transport does. It is an open point whether `rtt_ms` should become a CAP field, with `CspFields` keeping only a network delay such as RAN or core delay.

The backend samples CSP telemetry every `csp_telemetry_interval_s` of simulation time (1 s by default, the same as the CAP report rate limit). Each sample covers the time since the previous one. The last sample of a run covers the remainder.

FikoRE additionally knows each UE's CQI, MCS, spectral efficiency and rank, which yield an achievable rate for that UE's current channel. That is neither measured throughput nor an oracle, and it is closer to what a real CSP could publish than either. It is a candidate additional L2 field, kept out of `CspFields` until an experiment needs it.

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
- `outstanding_request_bytes`: the bytes these requests still need.
- `prefetched_next_videos_s`: seconds of video cached for the videos after the current one in the playlist. A segment cached in several representations counts once.

The demand fields tell a controller whether a UE with a low buffer actually waits for data, or whether it has nothing left to fetch, for example at the end of a video. A CAP that does not send the last four fields leaves them `None`.

The SFV engine emits a CAP report when a stall starts or ends, when the current video changes, when `playable_buffer_s` or `prefetched_next_videos_s` has moved by at least 1.0 s since the last report, or when the UE starts or stops waiting for data (`open_request_count` changes between zero and non-zero). Byte progress alone does not trigger a report. Each UE sends at most one report per second of session time. A change inside that second is reported, with the state current at that time, once the second has passed. The report at the end of the run is exempt from the limit.

CAP reports are application telemetry. They are separate from the policy's `Action` returns.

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
- **Emulated live mode**: a telemetry collector translates live FikoRE metrics into `CspFields`. The HTTP client supplies application-layer observations (e.g., request latency and application throughput).

All telemetry records use backend simulation or elapsed run time.

## L3 Network Controller Interface

At L3, a `CSPController` reads CAP reports from the table and may adjust scheduling per UE through a `UeControl` (scheduler priority and rate cap). `FikoreControlAdapter` maps a `CspControlIntent` to `TransportBackend.set_ue_control`. Both parameters are written per UE at runtime through the [control protocol](fikore-cosim-messages.md#set), applied at a stated TTI and acknowledged with the exact instant of application. SINR offset, mobility, background traffic rate and the delay budget are in the same knob catalogue, so the controller's action space is not limited by the interface.

Two controllers exist, selected with `csp_controller`:

- `"dummy"`: `DummyCSPController` logs a proposal (priority × 2 on a stall) and never applies it.
- `"buffer_aware_priority"`: `BufferAwarePriorityController` applies priority changes, as described below.

Below L3, neither controller is created, so an L2 run with the same configuration is the reference for an L3 run.

## L3 Buffer-Aware Priority Controller

The controller follows Pablo's proposal from October 2026: lower a video UE's priority slightly while it does not need data, and raise it strongly while it does. It changes the scheduler priority only and sets no rate caps.

Priority only has an effect under a scheduler that uses it. The parametric cells (M01–M11) use proportional fair scheduling, where priority weights the share of resource block groups. `constant_rate` ignores priority, because its UEs do not share capacity, and `mock` has no control plane.

### Baseline Priorities

Every UE, video or background, has priority 1 at baseline. This is what the parametric cells set for the study UE and for the background UEs, and Pablo agreed that background UEs, which model generic traffic, stay at 1.

The controller scales each video UE's baseline priority. The baseline is, in this order:

1. `csp_baseline_control_by_ue` from the run configuration, applied to the network before the first step at every signaling level, so that L2 and L3 runs start from the same state
2. the priority that the FikoRE scenario gives the study UE group, including `fikore_ue_overrides`
3. 1

The run manifest records the result in `baseline_priority_by_ue`, and for FikoRE runs the background groups' priorities in `background_priority_by_group`. Some example INIs in the FikoRE repository give the study UE priority 4 or 20; the pilot's configurations do not use them, and if one did, the controller would scale that value instead of assuming 1.

### Demand States

Every `control_interval_s` (1 s by default, aligned to whole intervals of simulation time), the controller reads the latest CAP report of each video UE and decides on one of three states:

| State | Condition | Priority |
|---|---|---|
| `needs_data` | stalled or starting a video, or `playable_buffer_s` below `low_buffer_threshold_s` while `open_request_count` > 0 | baseline × `needs_data_priority_factor` |
| `stationary` | not stalled and `playable_buffer_s` at or above `high_buffer_threshold_s` | baseline × `stationary_priority_factor` |
| `neutral` | the start state, and the state after `needs_data` once the UE has no open requests | baseline |

Between the two thresholds, a UE keeps its state. This hysteresis keeps the controller from following every segment download. A report without `open_request_count` (an older CAP) counts as waiting for data.

A UE stays in a new state for at least `min_hold_s`. The exceptions are a stall and a video start: they raise the priority at once, because waiting for a frame is what the controller is there to prevent.

The controller acts on a low buffer, not only on stalls. A CAP report arrives at most once per second, so by the time the controller sees a stall, it has already started.

### Settings

All thresholds and factors are in `csp_controller_settings`, so a grid can sweep them:

| Key | Default | Meaning |
|---|---|---|
| `control_interval_s` | 1.0 | Time between two evaluations. Pablo considers 1 s realistic for a RAN control loop |
| `low_buffer_threshold_s` | 5.0 | Below this playable buffer, a UE with open requests needs data |
| `high_buffer_threshold_s` | 7.5 | At or above this playable buffer, a UE is stationary |
| `needs_data_priority_factor` | 8.0 | Multiplier while the UE needs data |
| `stationary_priority_factor` | 0.75 | Multiplier while the UE is stationary |
| `min_hold_s` | 2.0 | Minimum time in a state |

The thresholds are seconds of playable buffer, because the network does not know the segment duration of a stream. They must lie inside the range of buffer levels that the players actually reach, and the defaults fit the content and players of the pilot grids. With 5 s segments and a buffer target of two segments, B1 and B2 hold between about 5 and 10 s of buffer while they play. A high threshold at the top of that range (10 s) is hardly ever seen at a tick, so the stationary state never begins. Thresholds far below it, such as the first defaults of 1.5 s and 3 s, are passed by a single segment arrival. Other content or players may need other values, which a grid can sweep.

With the 5 s per-title catalogues of all five encoders (grid `configs/grids/l3-priority-vs-l2.json`, M04, M05 and M09, 5 paired replications) and the default settings, L3 compares with L2 as follows:

- B1: the mean swipe-to-playback delay drops by 0.6–1.0 s depending on the encoder (1.29 s in M04, 0.91 s in M05, 0.16 s in M09). The played bitrate rises by 0.5–1.4 Mbit/s, P.1203 O46 rises by 0.19–0.28 (0.38 in M04), and data waste falls by 5–13 percentage points.
- B2: the effects are small. O46 rises by 0.01–0.06, the swipe delay, already below 0.2 s at L2, drops by up to 0.1 s, and data waste changes by −1 to +2.4 percentage points.
- Neither behaviour stalls at either level.
- Background UEs reach 0.9–3.2 percentage points less of their target rate, most in M09 with B1. Jain's index over all UEs drops by about 0.2 for B1 and 0.08–0.12 for B2 in M04 and M05. Since the background UEs lose so little, this drop mostly reflects the video UE's goodput while downloading moving further above theirs (for B1 in M04 from about 5 to about 16 Mbit/s), which a goodput index counts as unfair even when every UE gets what it asks for.
- The controller changes priority 13–15 times per 65 s run. The changes follow the swipes, not the segments: each new video starts with an empty buffer, which raises the priority (reason `startup`), and the priority drops again once the buffer reaches 7.5 s or the player has no open requests.

The thresholds of 1.5 s and 3 s, and of 5 s and 10 s, gave almost the same results for B1 (O46 within 0.03, with a needs-data factor of 4). For B2, 1.5 s and 3 s raised data waste by up to 4 percentage points.

### Factor Sweep

The same grid ran at L3 with every combination of the needs-data factors 2, 4 and 8 and the stationary factors 0.5, 0.75 and 1, plus a needs-data factor of 16 with a stationary factor of 0.75. Each combination was compared with the same L2 runs.

- The needs-data factor sets the size of the effect. For B1 in M04, the swipe delay drops by 0.25, 0.83, 1.29 and 1.49 s at factors 2, 4, 8 and 16, and O46 rises by 0.14, 0.24, 0.38 and 0.42. Background UEs lose 0.7, 1.6, 2.1 and 2.4 percentage points of their target rate.
- Above 8, the gain is small in M04 and M05. In M09, the factor helps little at any value, and at 16 the swipe delay gain shrinks to 0.05 s while background UEs lose 5.4 percentage points.
- The stationary factor has no measurable effect: results differ by less than the spread between replications, although the video UE spends 23–36 s of a 65 s run in the stationary state. A UE with a full buffer has hardly any data queued, and proportional fair scheduling gives a UE without queued data nothing, whatever its priority. The factor stays at 0.75 for setups where a stationary UE still downloads, such as several video UEs that prefetch.

The default needs-data factor is 8: it gives most of the gain, and background UEs lose at most 3.2 percentage points of their target rate.

### Side Effects to Evaluate

- **Fairness**: priority is zero-sum under proportional fair scheduling. What the video UEs gain, the background UEs lose. The cell KPIs (`cell-kpis.csv`) report the background UEs' goodput and Jain's index over all UEs, so that L3 is not judged on the video UEs alone. If the cost is too high, a priority budget could keep the sum of the video UEs' priorities constant.
- **Oscillation**: the player still receives the L2 fields at L3 and may change its ABR decisions in response to the throughput that the controller causes. Hysteresis and the minimum hold limit this.
- **Data waste**: a boost during prefetching is wasted when the user swipes away before the prefetched video plays. Compare `data_wastage_ratio` between L2 and L3.
- **Paired comparison**: L3 and L2 runs must use the same seeds, swipes and conditions, so that the controller is the only difference. The grid runner gives every signaling level the same seeds; see `configs/grids/l3-priority-vs-l2.json`.

### Output

Every applied change is a row in `csp-control.jsonl` with `record_type` `"control_applied"`, the `demand_state` and `previous_demand_state`, the `reason` (`startup`, `stalled`, `low_buffer_with_open_requests`, `buffer_at_or_above_high_threshold` or `no_open_requests`) and the `cap_report` it is based on.

### Not Yet Covered

- `prefetched_next_videos_s` is reported but not yet used by the controller.
- Rate caps, and other knobs such as the delay budget.
- Background UEs that are SFV players themselves (Pablo's second scenario).
- Several video UEs per cell. If all of them need data at once, their raised priorities cancel out among them, and only the background UEs lose.

## L4 Capacity Oracle

Under L4, the player receives a piecewise-constant trace of future available capacity from the current timestamp forward.

For single-UE runs, this trace derives from an offline full-buffer FikoRE run matching channel, mobility, and background load seeds.

For multi-UE runs, future capacity depends on mutual scheduling competition among adaptive players. Multi-UE experiments must document whether L4 is evaluated as an exogenous upper bound or a demand-coupled oracle trace.
