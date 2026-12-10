# Player API

The pilot runs the JavaScript SFV engine from the pinned `sfv-reference-implementation` submodule. The engine manages playback, buffers, swipes and requests. An SFV rule decides which resources to fetch, append or cancel.

## Policy Contract

Rules implement the JavaScript interface used by [`SFVAbrController`](../sfv-reference-implementation/src/core/SFVAbrController.js):

- `reset(config, seed)` resets rule state.
- `onObservationBatch(events, context)` receives events before a decision.
- `getSwitchRequest(context)` returns `{ rule, reason, actions }`.
- `getState()` and `setState(state)` save and restore rule state.

Rules can keep state. Both baseline rules keep a throughput estimator.

[`SFVRulesContext`](../sfv-reference-implementation/src/core/SFVRulesContext.js) exposes the current time, session, playlist, playback state, media catalogue, cached resources and in-flight requests. It also exposes network, user and playback histories. `getCspFields()` returns the latest filtered CSP snapshot.

The pilot does not export Python `Observation` or `Action` schemas. The Python–Node boundary carries opaque byte requests and download events. See the SFV [co-simulation protocol](../sfv-reference-implementation/docs/CO_SIMULATION.md) and the pilot [Network Backend API](network-backend-api.md).

## Decision Triggers

The SFV engine queues observations and evaluates a rule when an observation requests a decision. Triggers include:

- Session start and video activation
- User swipes and video completion
- Request completion, cancellation and other request lifecycle events
- Playback start, stall start and recovery
- Playback crossing a media segment boundary
- Request progress when `config.scheduling.requestProgress` is enabled

`requestProgress` defaults to `false`. A changed CSP snapshot is stored by `applyCspUpdate()` with `triggerDecision: false`. The rule reads it at the next decision.

The co-simulation adapter processes all UEs at the same backend timestamp. It applies playback progress, download events and swipes before evaluating pending decisions. Appending cached media can cause another decision in the same step. A clock tick alone does not trigger a rule.

## Action Validation

SFV actions use `actionType`:

- `FETCH_MANIFEST`
- `FETCH_INIT`
- `FETCH_MEDIA`
- `APPEND`
- `ABORT`

[`SFVActionValidator`](../sfv-reference-implementation/src/core/SFVActionValidator.js) checks that manifests are in a fetchable state, appended resources are cached, and aborted requests are queued or active. It rejects duplicate fetches within a batch and resources already cached or in flight. Abort actions are dispatched before other actions.

The request manager assigns request IDs and resolves resources against the media catalogue. It enforces `config.scheduling.maxConcurrentRequests`. The default is unlimited concurrency. The pilot examples usually set a limit per session.

A rejected action raises an error and records `SFV_ACTION_REJECTED` in the observation log. The Python bridge separately validates request identities, byte sizes and cumulative delivery counters.

## Concurrency and Multi-Video Requests

One rule decision can request resources from several videos. The request manager queues them up to the session's concurrency limit. Requests handed to the network backend can transfer concurrently. They may finish in a different order from submission.

## Swipes and Buffer Invalidation

Swipes come from session-relative `config.swipeTimesS` or a `config.userModel`. A session must not set both. See [Experiment Grid](experiments.md#experiment-grid) for the seeded user model used by the grids.

A swipe advances to the next playlist item. Reaching the end of a video alone does not advance the playlist.

On a swipe, the engine:

- Saves the departing video's playback state.
- Releases its cached resources.
- Cancels its queued and active playback requests when `config.scheduling.swipeCancellation` is `true`, the default.
- Activates the next video and triggers a rule decision.

Requests and cached resources for later videos remain available. Byte classification is defined in [Results and Scoring](results-and-scoring.md#byte-attribution-and-waste-classification). The wait for the next video's first frame is its initial loading delay. Stalls after that first frame are recorded separately.

## Prefetching Terminology

- **Segments per video (SPV)**: the number of segments in a video. This depends on the catalogue and is not a pilot configuration key.
- **Max preloaded segments (MPS)**: `rule_config.max_preload_segments`, the total media segment budget for future videos.
- **Preload segments per video (PSPV)**: `rule_config.preload_segments_per_video`, the media segment budget for each future video.

Cached and in-flight media segments of future videos count against these budgets. Manifests and initialization resources do not count as media segments.

For example, MPS 6 with PSPV 3 can preload three segments of each of the next two videos. With PSPV 1, the same budget can preload the first segment of each of the next six videos.

## Baseline Policies

The `player_behavior` of a session selects its rule:

- `simple` selects **B1**, [`SFVCurrentVideoRule`](../sfv-reference-implementation/src/rules/SFVCurrentVideoRule.js). It loads the current manifest and initialization resource. It requests segments ahead of the playhead up to `rule_config.activeBufferTargetSegments`, which defaults to 2. It fetches no future videos.
- `preload` selects **B2**, [`SFVMultiVideoPrefetchRule`](../sfv-reference-implementation/src/rules/SFVMultiVideoPrefetchRule.js). It performs the B1 actions, then preloads future videos within MPS and PSPV. The SFV defaults are MPS 6 and PSPV 2. Many pilot configs explicitly use MPS 4 and PSPV 2.

Both rules choose the highest representation within their safe throughput estimate. If no representation fits, they use the lowest one. With no estimate, they also start at the lowest representation unless the plan-rate cold-start option is enabled.

The shared [`DashStyleThroughputEstimator`](../sfv-reference-implementation/src/rules/DashStyleThroughputEstimator.js) uses completed media requests. Samples measure delivered bytes from first byte to completion. The default fast and slow EWMA half-lives are 3 s and 8 s. The estimator takes the smaller corrected estimate and applies a safety factor of 0.9. These settings live under `rule_config.throughput`.

Plan-rate handling and the L2 fields are defined in [Signaling Levels](signaling.md#signaling-levels). CAP report fields and reporting cadence are defined in [CAP Telemetry Reports](signaling.md#cap-telemetry-reports).

## Multi-Video dash.js Integration

The SFV submodule contains a patched dash.js browser player and the Node.js simulation engine. They share B1/B2 rule code. The submodule is pinned to a commit, including the merged SFV PR #6.

The pilot starts `scripts/cosim-network-step-worker.mjs` through `capcsp/player/bridge.py`. It exchanges JSON lines with one Node.js process for all video UEs.

Connecting the browser player to FikoRE in emulated mode remains pilot work. The proposed path is described in [Real-HTTP Validation Architecture](network-backend-api.md#real-http-validation-architecture).
