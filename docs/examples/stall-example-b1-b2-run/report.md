# Experiment Report

This report belongs to the [saved November 2026 snapshot](README.md). Its figures and model versions describe that run.

## Runs

- `stall-example-b1-b2`: backend `transport_fikore`, 20 s simulated in 2.963 s, 2 UEs, status completed, bytes conserved

## KPIs per UE

| Run | UE | Player | Initial delay (s) | Swipe delay (s) | Stalls | Stall time (s) | Switches | Delivered (kB) | Wasted | O46 | O35 | O23 | Bitrate (kbit/s) | Prefetch eff. | SFV NT MOS | Goodput (Mbit/s) | Throughput (Mbit/s) | RTT (ms) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| stall-example-b1-b2 | 0 | simple | – | 0.290 | 1 | 5.100 | 1 | 278 | 5.6% | 2.29 | 3.79 | 2.23 | 334 | 94.6% | 4.26 | 0.30 | 0.25 | 86.0 |
| stall-example-b1-b2 | 1 | preload | – | 0.270 | 1 | 5.280 | 1 | 401 | 8.1% | 2.27 | 3.79 | 2.19 | 334 | 92.1% | 4.26 | 0.41 | 0.36 | 82.6 |

KPI definitions are in [Results and Scoring](../../results-and-scoring.md#kpi-table). The wasted fraction uses delivered media bytes as its denominator.
## Cell Fairness

| Run | UEs | Hoßfeld F (O46) | Hoßfeld F (SFV NT) | Jain J (Goodput) | Jain J (Throughput) |
|---|---|---|---|---|---|
| stall-example-b1-b2 | 2 | 0.996 | 1.000 | 0.973 | 0.968 |

Fairness formulas are defined in [Cell Fairness](../../results-and-scoring.md#cell-fairness).
## P.1203 Scores per Video

| Run | UE | Video | Watched (s) | O46 | O35 | O23 |
|---|---|---|---|---|---|---|
| stall-example-b1-b2 | 0 | v2 | 6.0 | 2.29 | 3.79 | 2.23 |
| stall-example-b1-b2 | 1 | v2 | 6.0 | 2.27 | 3.79 | 2.20 |

Scoring assumptions and short-video limits are described in [QoE Estimation Models](../../results-and-scoring.md#qoe-estimation-models).

## Quality Models

- `stall-example-b1-b2`: ITU-T P.1203.3 (`itu-p1203` 1.11.0, commit ffed467), ITU-T P.1204.1 Mode 0 (AVQBits|M0) (`mode0-retraining` 0.1.0, commit e4ebd2e), swipe-delay QoE model Nguyen & Tran (arXiv:2603.18575) (alpha 4.52, beta -0.1, gamma -0.23, lambda 0.55), device mobile, display 1080x1920, frame rate from the content file, fallback 30 fps, assumed constant audio score O21 5
