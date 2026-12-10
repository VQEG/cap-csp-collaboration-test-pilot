# Results and Scoring

Each run produces one structured session record per video UE. Scoring is computed post-simulation to ensure metric calculations do not alter player execution or network timing.

## Run Output

`capcsp run` writes these files to the output directory, which git ignores. Example output folders are available in [`examples/stall-example-b1-b2-run/`](examples/stall-example-b1-b2-run/README.md) and [`examples/swipe-during-dropout-b1-b2-run/`](examples/swipe-during-dropout-b1-b2-run/README.md).

- `sessions/ue-<id>.json`: full player result per UE: `events`, `requests`, `ruleState`, `cache` and `sessionRecord`
- `run-manifest.json`: configuration, source revisions and dirty flags, timing, byte accounting when supported, scoring model versions, `cell_fairness` and collaboration metadata. It records `baseline_priority_by_ue` and, when present, `background_priority_by_group`. Log paths include `shared_state_log`, `csp_control_log` and `background_telemetry_log`.
- `network-steps.jsonl`: every network step with the player's response (download events only, plus `collaboration`)
- `telemetry.jsonl`: CSP telemetry samples per UE, one every `csp_telemetry_interval_s` (1 s by default) plus a final partial one; the same samples are written to the shared table, and they are the KPI input
- `shared-state.jsonl`: append-only audit of shared table writes (CSP and CAP fields per UE)
- `csp-control.jsonl`: present when `signaling_level` is L3+ and `csp_controller` is set; proposals of the dummy controller, or the priority changes of the buffer-aware priority controller ([Signaling](signaling.md#l3-buffer-aware-priority-controller))
- `background-telemetry.jsonl`: `transport_fikore` runs with application-paced background TCP UEs. Its interval records are defined under [Background UE Telemetry](#background-ue-telemetry).
- `kpis.csv` and `report.md`: KPIs per UE, including the combined P.1203 scores and the swipe-delay score; the report also lists the cell fairness, the background UEs and L3 control, scores per video and the model versions
- `cell-kpis.csv`: one row of cell KPIs per run, see [Cell KPIs](#cell-kpis)
- `player.log`: error output of the player process
- `fikore-effective.ini`, `fikore.log`, and (when synthesized by `parametric_cell`) `fikore-timeline.ndjson`: scenario, log, and replayed control timeline of the FikoRE backend

## Session Record Format

Session records serve as the primary dataset for evaluation. All metrics include explicit units in their field names. The record is the `sessionRecord` field of `sessions/ue-<id>.json`, with schema version 2. SFV uses camelCase for the outer result and snake_case inside the record.

This excerpt illustrates one video entry and session summary (some fields omitted):

```json
{
  "schema_version": 2,
  "run_id": "layered-m01-b1",
  "session_id": "m01-b1-ue0",
  "ue_id": 0,
  "condition": "M01",
  "network_backend": "transport_fikore",
  "signaling_level": "L0",
  "player_behavior": "simple",
  "swipe_profile": "scripted",
  "resolved_swipe_times_s": [0.1],
  "seed": 17,
  "termination_reason": "simulation_cutoff",
  "videos": [
    {
      "video_id": "v2",
      "video_sequence_number": 1,
      "video_duration_s": 6,
      "watch_duration_s": 6,
      "swiped_away": false,
      "time_to_first_byte_s": 0.02,
      "initial_loading_delay_s": 0.33,
      "swipe_to_playback_delay_s": 0.33,
      "stall_count": 0,
      "stall_duration_s": 0,
      "stall_events": [],
      "quality_switch_count": 0,
      "representation_intervals": [
        {
          "video_id": "v2",
          "representation_id": "2",
          "bitrate_kbps": 650,
          "width": 360,
          "height": 640,
          "codec": "avc1",
          "frame_rate_fps": 30,
          "segment_index": 0,
          "segment_index_end": 2,
          "start_at_s": 0.43,
          "end_at_s": 6.43,
          "start_position_s": 0.005,
          "end_position_s": 6,
          "played_duration_s": 5.995
        }
      ],
      "bytes_delivered": 519838,
      "bytes_media_delivered": 516322,
      "bytes_data_wastage": 0,
      "data_wastage_by_reason": {
        "swipe": 0,
        "representation_superseded": 0,
        "cache_admission_rejected": 0,
        "session_end": 0
      },
      "bytes_unresolved_at_cutoff": 0
    }
  ],
  "session_summary": {
    "initial_playback_delay_s": null,
    "swipe_to_playback_delays_s": [0.33],
    "videos_started": 1,
    "videos_completed": 1,
    "stall_count_total": 0,
    "stall_duration_total_s": 0,
    "quality_switch_count_total": 0,
    "bytes_delivered": 614204,
    "bytes_media_delivered": 607174,
    "bytes_data_wastage": 90852,
    "data_wastage_ratio": 0.1496,
    "bytes_unresolved_at_cutoff": 0
  }
}
```

The record also holds the transport settings, session timing, cache lifecycle, playback latency and `playback_metrics`, which combines the quality intervals and stalls of all videos. The manifest holds the configuration and source revisions. Request timestamps and events are in the other fields of the session file.

Scoring adds these fields after the simulation. See [QoE Estimation Models](#qoe-estimation-models).

- `videos[].p1204_1_segment_scores`: played segments with their model inputs and `video_quality_mos`; `frame_rate_fps` is the frame rate used for the segment and `frame_rate_from_content` says whether it came from the content file or the fallback
- `videos[].p1203_output`: `O46`, `O35`, `O23` and the per-second `O22` of the video, or `null` if less than 0.5 s was played
- `session_summary.p1203_output`: means of `O46`, `O35` and `O23` over the scored videos, weighted by played duration, or `null` if no video was scored
- `session_summary.sfv_nguyen_tran_output`: swipe-delay QoE of the session, or `null` if it has no videos. See [Swipe-Delay Model](#swipe-delay-model).

## KPI Table

`kpis.csv` has one row per UE. Empty cells are `null` values. `capcsp/runner/kpis.py` computes the table.

Run and session:

- `run_id`, `network_backend`, `condition`, `signaling_level`: run identifiers from the configuration
- `ue_id`, `player_behavior`: UE number and player, `simple` (B1) or `preload` (B2)
- `termination_reason`: `session_end` or `simulation_cutoff`
- `requests`: number of requests in the session file

Swipes and delays:

- `swipes`: number of swipes
- `swipe_to_playback_delay_mean_s`: mean time from a swipe to playback of the next video, without swipes where playback did not start
- `swipe_wait_total_s`: sum of all swipe delays
- `initial_playback_delay_s`: time to the start of playback of the first video, empty if the user swiped away before it started

Playback:

- `videos_started`, `videos_completed`: videos with played media, and videos played to their end
- `stall_count_total`, `stall_duration_total_s`: number and total duration of stalls
- `quality_switch_count_total`: quality changes within and between videos

Bytes, as described in [Byte Attribution and Waste Classification](#byte-attribution-and-waste-classification):

- `bytes_delivered`: all delivered bytes
- `bytes_data_wastage`: delivered media bytes that can no longer be used
- `data_wastage_ratio`: `bytes_data_wastage` divided by the delivered media bytes
- `bytes_unresolved_at_cutoff`: unplayed bytes that could still become useful at the simulation cutoff

Quality, from `session_summary.p1203_output`, on a scale of 1 to 5. See [QoE Estimation Models](#qoe-estimation-models).

- `p1203_o46`: final audiovisual score
- `p1203_o35`: audiovisual score without the effect of stalls
- `p1203_o23`: stalling indication, where 5 means no effect of stalls
- `sfv_nt_mos`: swipe-delay score of Nguyen and Tran, from `session_summary.sfv_nguyen_tran_output.mos`

Swipes and prefetching, from `videos[]` of the session record:

- `mid_video_swipes`: videos swiped away before their end. A swipe after a full playback does not count.
- `time_to_first_byte_mean_s`: mean of `time_to_first_byte_s` over the videos that have one
- `played_bitrate_mean_kbps`: mean `bitrate_kbps` of the `representation_intervals`, weighted by `played_duration_s`, or empty if nothing was played
- `bytes_media_delivered`: delivered media bytes of the session
- `bytes_wasted_swipe`: sum of `data_wastage_by_reason.swipe` over the videos
- `prefetch_efficiency`: see [Prefetch Efficiency](#prefetch-efficiency)

Network:

- `active_download_time_s`: time with at least one request open
- `goodput_mbps`: bytes delivered across the player's requests, converted to megabits and divided by `active_download_time_s`
- `throughput_mbps`: network-side diagnostic. Mean throughput of the CSP telemetry samples in `telemetry.jsonl` whose interval overlaps a time with a request open, including retransmissions
- `rtt_mean_ms`: network-side diagnostic. Mean transport round-trip time of the same samples

`throughput_mbps` and `rtt_mean_ms` describe the network as the CSP sees it, at the cadence of the CSP telemetry (`csp_telemetry_interval_s`, 1 s by default). They are not application measurements. A sample that covers both download and idle time counts in full. For bursty sessions, `throughput_mbps` is therefore well below `goodput_mbps`. Use `goodput_mbps` for the throughput the player obtained.

## Byte Attribution and Waste Classification

Delivered bytes map directly to the corresponding media object in the request registry, regardless of which video is actively displaying when bytes arrive.

Data wastage counts delivered media bytes that can no longer be used. `data_wastage_by_reason` separates these reasons:

- `swipe`: unplayed bytes of a video the user swiped away, including preloaded segments and bytes of cancelled requests
- `representation_superseded`: a completed segment replaced by a higher-quality representation of the same segment
- `cache_admission_rejected`: delivered bytes the cache did not accept
- `session_end`: unplayed bytes when the user session ends

A simulation cutoff is not a session end. Unplayed bytes that could still become useful at the cutoff are reported as `bytes_unresolved_at_cutoff`, not as wastage. For example, preloaded segments of a video that was never reached are unresolved.

`data_wastage_ratio` is `bytes_data_wastage` divided by `bytes_media_delivered`, or `null` if no media bytes were delivered.

Retransmitted or dropped radio packets are tracked separately as network-layer overhead.

## Per-Video Metrics

Each video record includes:

- Watch duration and swipe flag
- Rendered quality representations over time
- Time to first byte
- Initial loading delay and swipe-to-playback delay
- Stall events, stall count and aggregate stall duration
- Delivered, wasted and unresolved byte totals
- P.1204.1 Mode 0 segment scores and P.1203 scores

Time to first byte uses the first-byte timestamp minus the request start timestamp for the earliest request of the video that received a byte. It is `null` if no request of the video received a byte. Aggregate KPIs exclude `null` values.

## Background UE Telemetry

`capcsp/network/transport_fikore.py` samples the application-paced background TCP sessions. They do not run SFV players and do not write CAP reports.

Each `background-telemetry.jsonl` row contains:

- `time_s` and `interval_s`: the interval end and duration
- `background_ue` and `external_ue_id`: the background slot name and its internal negative UE ID
- `active_s`: time with an active TCP session in the interval
- `delivered_bytes`: bytes received in order, including data that drains from retiring sessions
- `throughput_mbps`: delivered megabits divided by `interval_s`
- `target_rate_mbps`: the configured application target rate

Rows include inactive slots. Cell goodput uses summed `active_s`, rather than the full run duration. It therefore differs from the interval's `throughput_mbps` when a slot is active for only part of the interval.

## Cell KPIs

`cell-kpis.csv` has one row per run, and a grid writes all rows to its own `cell-kpis.csv`. `capcsp/runner/cell_kpis.py` computes them. They show what happens to the rest of the cell, which matters at L3, where priority given to the video UEs is taken from the others.

- `video_goodput_mean_mbps`: mean `goodput_mbps` of the video UEs
- `background_ue_count`: distinct background UE slots with positive active time
- `background_goodput_mean_mbps`: bytes received in order by all background UEs, converted to megabits and divided by their summed active TCP session time
- `background_target_attainment_ratio`: total delivered bits divided by `sum(target_rate_mbps × 10^6 × active_s)` over background slots. This weights different target rates by active time.
- `video_hossfeld_p1203_o46`, `video_hossfeld_sfv_nt_mos`, `video_jain_goodput_mbps`, `video_jain_throughput_mbps`: the [cell fairness](#cell-fairness) among the video UEs
- `jain_all_ue_goodput`: Jain's index, as in [Cell Fairness](#cell-fairness), over the goodput of every video and background UE; the UEs have different demands, so compare it between paired runs rather than read it absolutely
- `l3_control_changes`: number of control-log rows with `applied: true`
- `l3_needs_data_s`, `l3_stationary_s`: time in these demand states, derived from applied log rows through the run end and summed over video UEs

Identifier columns are `run_id`, `condition`, `signaling_level` and `csp_controller`. `video_ue_count` counts the video sessions.

The control metrics reflect logged adapter calls. On `mock` and `constant_rate`, priority changes have no effect on delivery. See [Collaboration Output](collaboration.md#output-files). Without background sessions, the background rates and target ratio are empty. Without applied controller rows, the L3 counts and times are 0.

## L3 Priority Experiments

Earlier local runs of `configs/grids/l3-priority-vs-l2.json` compared L2 with L3 on M04, M05 and M09. They used one video UE, each of the five 5 s per-title catalogues and five paired replications. Each run lasted 65 s. The saved manifests record pilot revision `2a141845` and controller factors 8 and 0.75. These outputs are not versioned in the repository.

Averaging the available KPI rows over encoders and replications gives these L3 changes relative to L2:

| Player | Condition | Swipe delay change (s) | O46 change | Background target change (percentage points) |
|---|---|---|---|---|
| B1 | M04 | −1.285 | +0.377 | −2.07 |
| B1 | M05 | −0.909 | +0.244 | −1.52 |
| B1 | M09 | −0.155 | +0.051 | −3.25 |
| B2 | M04 | −0.029 | +0.049 | −0.93 |
| B2 | M05 | +0.011 | +0.028 | −1.02 |
| B2 | M09 | −0.193 | +0.025 | −1.81 |

These runs predate `is_starting_up`. Their controller logs label initial waits as `stalled`. Current master labels these changes `startup`. Keep source revisions with results when comparing runs.

The earlier factor sweep informed the default needs-data factor. The checked-in grid fixes its settings rather than reproducing the whole sweep. See [Factor Sweep](signaling.md#factor-sweep) for how to vary them. Validate settings against both video KPIs and background target attainment.

## Aggregate Evaluation Formulas

The per-UE inputs are columns of `kpis.csv`. `capcsp/runner/kpis.py` computes the formulas.

### Prefetch Efficiency

$$\text{Efficiency} = 1 - \frac{\text{bytes\_wasted\_swipe}}{\text{bytes\_delivered}}$$

`prefetch_efficiency` in `kpis.csv`. It is `null` when no bytes were delivered. The session record only separates the bytes wasted by swipes, so other wastage reasons do not lower the efficiency.

### Cell Fairness

`cell_fairness` in `run-manifest.json` holds the fairness across the $K$ video UEs of the run, together with `ue_count`. A value is `null` if no UE has a valid input. For $K = 1$, the Hoßfeld index is 1, and Jain's index is 1 if the rate is positive.

**QoE fairness (Hoßfeld index).** For the session MOS values of the UEs:

$$F = 1 - \frac{2 \cdot \sigma(\text{MOS})}{5 - 1}$$

where $\sigma$ is the population standard deviation. $F$ is 1 if all UEs have the same MOS and 0 for the largest possible spread. UEs without a value are left out.

- `hossfeld_p1203_o46`: over `p1203_o46`
- `hossfeld_sfv_nt_mos`: over `sfv_nt_mos`

**Rate fairness (Jain's index).** For the rate $x_k$ of each UE $k \in \{1, \dots, K\}$:

$$J = \frac{\left(\sum_{k=1}^K x_k\right)^2}{K \cdot \sum_{k=1}^K x_k^2}$$

$J$ is 1 for equal rates and $1/K$ if one UE gets everything. It is `null` when the rates sum to zero.

- `jain_goodput_mbps`: over `goodput_mbps`
- `jain_throughput_mbps`: over `throughput_mbps`

## QoE Estimation Models

The primary audiovisual score uses ITU-T P.1203.3 integration, applied to each video on its own and computed by the [P.1203 reference implementation](https://github.com/itu-p1203/itu-p1203). Video scores come from ITU-T P.1204.1 Mode 0 (AVQBits|M0) instead of the P.1203.1 video module, using [`mode0-retraining`](https://github.com/aveq-research/p1203-mode0-retraining) with its default coefficients. `capcsp/scoring/` holds this code. Both packages are pinned in `pyproject.toml`.

Scoring works as follows:

1. Split each played interval into media segments. The representation gives the resolution and codec. The segment size and duration in the content file give the segment bitrate.
2. Compute one Mode 0 score per segment.
3. Sample the segment scores once per played second as O22. The number of samples is the played duration rounded to full seconds.
4. Pass O21, O22 and the stalling events of the video to `P1203Standalone`. All amendment switches are off.
5. Combine the video scores into the session score as their mean, weighted by played duration. Videos are not joined into one P.1203 session.

The stalling events of a video are its initial loading delay at position 0 and its stall events at their played media position. The initial loading delay is the wait after a swipe or, for the first video, the wait for the first playback.

The optional `scoring` block of an experiment configuration sets the model inputs that session records and content files do not hold:

- `device`: `mobile` (default) or `pc`
- `display_width` and `display_height`: display resolution for the upscaling degradation, by default 1080x1920 (portrait full HD)
- `fallback_frame_rate_fps`: frame rate for representations without `frameRateFps` in the content file, by default 30. The scoring otherwise uses the `frameRateFps` of each representation.
- `audio_o21`: assumed constant audio score, by default 5.0 (constant good quality), as the player does not request audio

P.1203 is only valid for media of 1 minute or longer. Shorter videos are scored fully anyway, knowing this limit. Videos whose attributed played duration rounds to 0 s have no score because they have no per-second O22 value. This includes exactly 0.5 s under Python's rounding rule. They do not count towards the session score.

Audio is an assumption, not a measured input, and must be addressed for future encodings. It is assumed to be of constant good quality. This raises the audiovisual score: at O21 5.0, an O22 of 3.5 gives an O35 of 4.6. Scores do not reflect real audio quality or audio delivery.

Reports must state model versions. Short-Video Streaming Challenge metrics may be reported as supplementary comparative benchmarks.

## Swipe-Delay Model

`capcsp/scoring/sfv_nguyen_tran.py` scores the delays between swipes and the start of the next video with Eq. 1 and the coefficients of Table IV of Nguyen and Tran ([arXiv:2603.18575](https://arxiv.org/abs/2603.18575)), following the prototype of Sara Baldoni:

$$\text{MOS} = \alpha + \beta B + \gamma N_d, \qquad B = \sum_{i} d_i \, e^{\lambda t_i / T}$$

with $\alpha = 4.52$, $\beta = -0.10$, $\gamma = -0.23$ and $\lambda = 0.55$. $d_i$ is the `swipe_to_playback_delay_s` of video $i + 1$, the delay after the swipe from video $i$, and 0 after the last video. $t_i$ is the cumulative watch time up to video $i$, $T$ the total watch time, and $N_d$ the number of non-zero delays. Null delays count as 0. The result is clamped to 1 to 5.

The SFV player sets `swiped_away` also when the user swipes after a video played in full, but the model is defined for swipes that interrupt a video. A swipe is a mid-video swipe if the video has `swiped_away` and the `watch_duration_s` is more than 1 ms shorter than the `video_duration_s`, or the duration is unknown. `session_summary.sfv_nguyen_tran_output` holds:

- `mos`: score that only counts the delays after mid-video swipes. This is the score in `sfv_nt_mos`.
- `raw_mos`, `raw_unclamped_mos`: score that counts all delays, as in the prototype script, with and without clamping to 1 to 5. Use it to compare with the prototype.
- `mid_video_swipes`: number of mid-video swipes
- `delayed_mid_video_swipes`: mid-video swipes followed by a non-zero delay ($N_d$ of `mos`)
- `weighted_swipe_delay_s`: $B$ of `mos`

The model ignores the initial loading delay and stalls. It is a supplementary score next to P.1203, and its coefficients and reference are in `scoring.sfv_swipe_model` of the manifest.

Request transitions and terminal events are in the session result's `requests` and `events`. The network transcript records cumulative byte delivery. The [run output inventory](#run-output) lists the telemetry and collaboration logs.
