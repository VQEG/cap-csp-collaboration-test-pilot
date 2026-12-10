# Experiment Report

This report belongs to the [saved November 2026 snapshot](README.md). Its figures and model versions describe that run.

## Runs

- `swipe-during-dropout-b1-b2`: backend `transport_fikore`, 20 s simulated in 3.272 s, 2 UEs, status completed, bytes conserved

## KPIs per UE

| Run | UE | Player | Initial delay (s) | Swipe delay (s) | Stalls | Stall time (s) | Switches | Delivered (kB) | Wasted | O46 | O35 | O23 | Bitrate (kbit/s) | Prefetch eff. | SFV NT MOS | Goodput (Mbit/s) | Throughput (Mbit/s) | RTT (ms) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| swipe-during-dropout-b1-b2 | 0 | simple | 0.270 | 0.510 | 0 | 0.000 | 1 | 631 | 5.0% | 3.71 | 4.15 | 4.32 | 504 | 95.1% | 4.23 | 0.53 | 0.42 | 84.0 |
| swipe-during-dropout-b1-b2 | 1 | preload | 0.310 | 0.020 | 1 | 1.980 | 1 | 600 | 26.6% | 3.10 | 3.62 | 3.92 | 254 | 73.9% | 4.05 | 0.53 | 0.44 | 89.8 |

KPI definitions are in [Results and Scoring](../../results-and-scoring.md#kpi-table). The wasted fraction uses delivered media bytes as its denominator.
## Cell Fairness

| Run | UEs | Hoßfeld F (O46) | Hoßfeld F (SFV NT) | Jain J (Goodput) | Jain J (Throughput) |
|---|---|---|---|---|---|
| swipe-during-dropout-b1-b2 | 2 | 0.848 | 0.957 | 1.000 | 1.000 |

Fairness formulas are defined in [Cell Fairness](../../results-and-scoring.md#cell-fairness).
## P.1203 Scores per Video

| Run | UE | Video | Watched (s) | O46 | O35 | O23 |
|---|---|---|---|---|---|---|
| swipe-during-dropout-b1-b2 | 0 | v1 | 2.7 | 3.16 | 3.47 | 4.29 |
| swipe-during-dropout-b1-b2 | 0 | v3 | 6.0 | 3.96 | 4.45 | 4.33 |
| swipe-during-dropout-b1-b2 | 1 | v1 | 2.7 | 3.14 | 3.47 | 4.25 |
| swipe-during-dropout-b1-b2 | 1 | v2 | 4.0 | 2.32 | 3.47 | 2.71 |
| swipe-during-dropout-b1-b2 | 1 | v3 | 6.0 | 3.60 | 3.80 | 4.58 |

Scoring assumptions and short-video limits are described in [QoE Estimation Models](../../results-and-scoring.md#qoe-estimation-models).

## Quality Models

- `swipe-during-dropout-b1-b2`: ITU-T P.1203.3 (`itu-p1203` 1.11.0, commit ffed467), ITU-T P.1204.1 Mode 0 (AVQBits|M0) (`mode0-retraining` 0.1.0, commit e4ebd2e), swipe-delay QoE model Nguyen & Tran (arXiv:2603.18575) (alpha 4.52, beta -0.1, gamma -0.23, lambda 0.55), device mobile, display 1080x1920, frame rate from the content file, fallback 30 fps, assumed constant audio score O21 5
