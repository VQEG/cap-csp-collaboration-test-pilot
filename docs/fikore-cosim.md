# FikoRE Offline Co-Simulation

Offline co-simulation connects an object-oriented `NetworkBackend` to FikoRE without transferring video payloads or running HTTP. A modelled transport turns application objects into segments; FikoRE supplies the radio, queues, scheduler, loss, delay and ECN outcomes.

The implementation is shipped in the [`5g-network-emulator/transport/`](../5g-network-emulator/transport/) submodule. The detailed wire format is in the [Message Reference](fikore-cosim-messages.md).

## Implemented Boundary

```text
JavaScript player
  │ submit_request / cancel_request / NetworkStep
  ▼
Python bridge or common harness
  ▼
TransportBackend
  │ persistent pool, multiplexed connection, or fresh flow per object
  ▼
TCP (Reno/CUBIC/Prague) or ideal diagnostic transport
  ▼
FikoreLink
  │ inject / events / forget / grant
  ▼
FikoRE
```

The player and common harness never exchange FikoRE wire messages. They retain video metadata and opaque request IDs. `FikoreLink` assigns integer tags to transport segments and maps terminal network outcomes back to their flows.

## Responsibilities

The player and common harness own:

- video, representation and segment metadata;
- request IDs, swipes, playback, cache and wastage;
- policy decisions and session records;
- CAP/CSP information exchange.

The transport package owns:

- object lifecycle and cancellation tails;
- TCP sender/receiver state, congestion control, ACK/SACK and RTO;
- transport pacing and receive-window limits;
- request-to-flow and flow-to-UE mapping;
- conversion to generic `NetworkStep` events.

FikoRE owns:

- radio state and channel models;
- PDCP/MAC queues and scheduling;
- delay-budget expiry, queue/radio drops and ECN marking;
- mobility and runtime UE controls;
- simulated time and the credit barrier;
- retained per-tag network accounting.

FikoRE does not know application request IDs, video metadata or object size.

## Lockstep and Time

The emulator binds one Unix stream socket and starts in `sync_mode: barrier`. Initial credit is `-1`, so it blocks before TTI 0 until the client connects and grants time.

The implemented transport advances one 1 ms TTI at a time:

```mermaid
sequenceDiagram
    participant T as TransportBackend
    participant L as FikoreLink
    participant F as FikoRE
    T->>L: Transmit segments
    L->>F: inject, events and grant
    F->>F: Run one TTI
    F->>L: One ack per command and retained deltas
    L->>T: Segment arrivals
    T->>T: ACK, CC, RTO and retransmission
```

An outcome produced in TTI `n` becomes observable at the next quiescent point. The default backend returns one player-facing `NetworkStep` after ten internal TTIs. This 10 ms cadence does not weaken 1 ms transport causality.

## Feedback and Conservation

`events` returns retained per-tag counter deltas after a cursor. The client advances the cursor only after validating and consuming the complete response. A repeated cursor replays the same deltas. An asynchronous gap requires an explicit atomic `resync`; barrier overflow terminates the run before feedback is lost.

Every injected byte reaches exactly one terminal network fate:

```text
injected = delivered + queue_dropped + radio_dropped + expired
```

CE is a property of delivered bytes, not another terminal fate.

`get` remains available for diagnostics. The transport path uses `events` with optional compact state because serializing every live object on every TTI does not scale.

## Transport Recovery

TCP senders do not read FikoRE's loss counters as an oracle. They infer loss from ACK/SACK or retransmission timeout and retransmit the missing sequence range. Reno, CUBIC and Prague therefore react through transport observations, not through pilot-specific reinjection.

The `ideal` diagnostic mode is the deliberate exception: it uses a fixed shared window and can recover immediately from terminal link outcomes. It is useful for comparing a transport controller with an optimistic injection rule, but is not TCP.

## Object Completion and Cancellation

In the default `persistent` mode, `TransportBackend` keeps an HTTP/1.1-style pool of TCP connections per UE: a new object reuses an idle connection and its cwnd and RTT state, and concurrent objects open further connections. In `fresh` mode, and always for the `ideal` transport, each object gets its own flow. In `multiplexed` mode, objects share one TCP connection per UE. A request completes when its receiver has delivered `bytes_total` of that object.

Cancellation stops new application data immediately. Segments already admitted to the transport or network retain request attribution and drain as a cancellation tail. The backend emits one terminal cancellation event after the data tail drains, and retires the connection after any reverse-path ACK tail drains. This retirement rule applies to `persistent` and `fresh` connections. A multiplexed cancellation retains the connection and drains only the cancelled stream's accounting tail.

`forget` releases segment-tag counters only after their terminal feedback is acknowledged.

## Telemetry

The compact state accompanying `events` exposes delivered throughput, queue and loss counters, one-way PDCP/IP latency, SINR and mobility. The transport measures RTT from its own acknowledgement path. `rtt_ms` and one-way `pdcp_latency_ms` remain separate measurements.

## Default FikoRE Configuration

Without `network.fikore_base_ini`, the harness uses [`config/control_demo.ini`](../5g-network-emulator/config/control_demo.ini) as a template. `EmulatorConfig` writes a temporary effective configuration:

- `duration`: SFV duration + 1 s process margin
- `period`: `-1` fast mode
- `n_ues`: number of sessions in the SFV JSON
- `dl_target`, `ul_target`: `0.0`; all bytes come from the client
- `pkt_size`: 12000 bits = 1500-byte MSS
- `pkt_delay_budget`: 30 s (`delay_budget_s`)
- `random_v`: `false`
- `sync_mode`: `barrier`
- `on_timeout`: `abort`
- `max_object_events`: 65536
- monitoring output: disabled

The template keeps the 20 MHz, 3.5 GHz scenario, proportional-fair scheduler, static UEs at 300 m and equal DL/UL TDD ratio. The backend uses CUBIC, a 128 KiB receive window, downlink, Not-ECT and a 10 ms player-facing window.

### Scenario Templates and Socket Timeline Replay

The harness can select a complete FikoRE scenario with `network.fikore_base_ini`. Relative scenario paths are resolved from the pilot repository root. `network.study_ues` must select exactly one UE group. If omitted, all groups are selected, so omission works only for a single-group scenario. Other groups keep their scenario traffic unless configured in `network.background_iperf_ues` for application-paced TCP. Parametric cells configure those background TCP groups automatically.

For calibrated scenarios, setting `delay_budget_s` or `random_v` to `null` preserves the value in the selected UE block. Structured section and UE overrides are applied before the renderer's co-simulation safety settings. The effective INI is copied into the run output.

Co-simulation uses the Unix control socket, so a template's `transport: file` cannot remain active. When the source INI names a timeline, the harness reads its NDJSON before the run and schedules each `set` through `FikoreLink` at the same integer TTI. `at_tti` is authoritative; `at_t` is rounded to the nearest millisecond using FikoRE's non-negative `llround` convention. Commands for a study group are expanded to every concrete study UE, while explicit background targets remain unchanged. Malformed, late or rejected commands abort the run.

### Seeds

FikoRE accepts a run seed and derives independent streams for fading, mobility and traffic. Experiment grids must record the seed and use the same value for paired signaling-level comparisons. By default, `random_v` is `false`, so the short test runs are deterministic.

## Failure Semantics

Malformed replies, cursor gaps, over-accounting or lost control connectivity fail the Python run. FikoRE returns a non-zero Unix-style status for aborts; barrier event overflow is status 76. Partial output from an aborted run is not valid experiment evidence.

## Validation

The repository includes:

- deterministic transport tests over `LoopbackLink`;
- emulator-backed `FikoreLink` tests for replay, loss and conservation;
- 300 s scale campaigns for objects, expiry recovery and Prague/ECN;
- controller comparison with RFC vectors and ns.py.

`tests/test_runs.py` runs the SFV player on the mock and on FikoRE and checks that both make the same requests in the short fixture. Current model limitations are documented in [`transport/docs/LIMITATIONS.md`](../5g-network-emulator/transport/docs/LIMITATIONS.md).

Open pilot work is tracked in [Decision Status and Action Items](decision-status-and-todos.md).
