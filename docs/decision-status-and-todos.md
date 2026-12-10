# Decision Status and Action Items

This page tracks open work. Implemented behavior belongs in the linked reference pages.

Master includes the L3 buffer-aware priority controller and the CAP demand and startup fields from pilot PR #13 and SFV PR #6. It also records background UE goodput and cell KPIs. See [Signaling and Shared State](signaling.md) for controller behavior and defaults. See [Results and Scoring](results-and-scoring.md#cell-kpis) for the metrics.

## Player and Video Definitions

Owner: Michi's group.

The current B1/B2 rules and their defaults are described in [Baseline Policies](player-api.md#baseline-policies). Available content is listed in [Content Registry](experiments.md#content-registry).

- [ ] Choose the final pilot content catalogue and encoder set. The L3 comparison grid uses the five 5 s per-title catalogues. Layered and L1-cap configs still use the provisional synthetic catalogue.
- [ ] Replace the synthetic split of each encoded representation with measured segment sizes.
- [ ] Define swipe profiles SP1–SP3 and decide whether the slow SP1 profile is needed.
- [ ] Agree on a user model beyond the current seeded watch-time model. Open choices include video-duration dependence and reactions to loading delays or stalls.
- [ ] If swipe times depend on playback, implement the model inside SFV and pass its settings through the harness.

## FikoRE Co-Simulation

Owner: Pablo.

The implemented transport and control boundary is described in [FikoRE Co-simulation](fikore-cosim.md).

- [ ] Calibrate transport profiles against real HTTP traffic.
- [ ] Add core-network rate or queue shaping if core-bottleneck or satellite conditions are needed.

## Network Conditions

Owners: Karan and Pablo.

The [parametric conditions reference](../configs/experiments/layered/README.md) defines M01–M11 and the Core-6 subset.

- [ ] Recalibrate the explorer's M11 RTT and loss bands for the urban bus trajectory.
- [ ] Recalibrate the M10 and M11 resource-block costs with the full 20-seed grid.
- [ ] Confirm whether the pilot needs additional operator throttling or non-terrestrial conditions.
- [ ] Choose input traces for the planned trace backend.
- [ ] Calibrate the constant-rate backend's `synthetic_delay_ms` against live non-radio delay.

## Common Harness

Owner: Werner.

- [ ] Compare B2 on `constant_rate` with the analytical results of Wehner et al.
- [ ] Implement the [trace backend](experiments.md#trace-backend).
- [ ] Add swipe profiles as a grid axis once they are defined.
- [ ] Add SFV policies that use [live L2 fields](signaling.md#signaling-levels).
- [ ] Build the [real-HTTP validation path](network-backend-api.md#real-http-validation-architecture) through FikoRE to an origin server. Match its request events and session records to the offline outputs.
- [ ] Decide whether to unify the camelCase result wrapper and snake_case `sessionRecord` fields.

## L3 Bidirectional Collaboration Controller

Owners: Pablo and Werner.

The [controller reference](signaling.md#l3-buffer-aware-priority-controller) describes the merged implementation. The [L3 comparison grid](../configs/grids/l3-priority-vs-l2.json) pairs L2 and L3 with the same seeds.

- [ ] Evaluate several video UEs per cell and decide whether a priority budget is needed.
- [ ] Decide whether to use `prefetched_next_videos_s` in the controller.
- [ ] Evaluate background UEs running SFV players rather than application-paced TCP traffic.
- [ ] Decide whether transport RTT belongs in CAP telemetry rather than CSP fields.
- [ ] Decide whether to expose achievable channel rate as another L2 field.

## L4 Lookahead Capacity Oracle

Owners: Werner and Pablo.

- [ ] Define and generate the [single-UE oracle traces](signaling.md#l4-capacity-oracle).
- [ ] Decide whether a multi-UE oracle is an exogenous upper bound or depends on player demand.
- [ ] Connect the oracle trace to the player. L4 currently runs with L3 visibility and controller behavior.

## Evaluation Metrics and QoE Models

Owners: Werner, Markus and Federica.

The implemented models and assumptions are in [QoE Estimation Models](results-and-scoring.md#qoe-estimation-models).

- [ ] Replace the constant assumed audio score with measured audio quality. This requires audio requests and records in the player as well as suitable content.
