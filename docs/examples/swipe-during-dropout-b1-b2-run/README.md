# Example Run: Swipes During a Dropout

Saved output of a FikoRE run from 24 November 2026 with long and short swipe delays, for developing code that reads swipe delays. It shows the file format only. It is not a VQEG condition or a performance result.

The scenario is the [stall example](../stall-example-b1-b2-run/README.md) with other swipe times: the signal drops by 50 dB from 2 s to 7 s, and both UEs swipe at 3 s and 9 s. The run lasts 20 s. The saved INI uses 20 MHz. The current [scenario configuration](../../../configs/experiments/swipe-example/swipe-during-dropout-b1-b2.json) uses 100 MHz. Running it on master can produce different results from this snapshot.

Run the current scenario from the repository root:

```bash
uv run capcsp run configs/experiments/swipe-example/swipe-during-dropout-b1-b2.json output/swipe-during-dropout
```

## Result

| UE | Player | Swipe at (s) | Next video | Swipe delay (s) | Status |
|---|---|---|---|---|---|
| 0 | `simple` | 3 | `v2` | `null` | `interrupted_by_next_swipe` |
| 0 | `simple` | 9 | `v3` | 0.51 | `started` |
| 1 | `preload` | 3 | `v2` | 0.02 | `started` |
| 1 | `preload` | 9 | `v3` | 0.02 | `started` |

UE 0 has no preloaded video at its first swipe during the dropout. It does not start `v2` before the next swipe at 9 s. It then starts `v3` after 0.51 s. UE 1 starts both next videos after 0.02 s from preloaded data. It stalls for 1.98 s after the preloaded portion of `v2` runs out, from 7.02 s to the next swipe at 9 s.

The watch durations are `2.735 s`, `0 s` and `6 s` for UE 0, and `2.695 s`, `4 s` and `6 s` for UE 1.

## Files

This folder is a reduced historical snapshot. Its manifest records the original revisions. The current [output inventory](../../results-and-scoring.md#run-output) also includes shared-state logs and `cell-kpis.csv`, which this snapshot does not contain. Diagnostic network steps, telemetry and process logs are omitted. The manifest's `config_path` and `content_path` were made relative to the repository root.

## Limits of This Example

- A swipe model has to define which delays count. The preloaded swipes of UE 1 are reported as delays of 0.02 s, and the delays tested by [Nguyen and Tran](https://arxiv.org/abs/2603.18575) start at 0.25 s.
- The session is shorter than the 1 to 5 minutes for which P.1203 is specified, so the scores show the format only.
- It uses the 3-video smoke-test fixture (three 6 s videos).
