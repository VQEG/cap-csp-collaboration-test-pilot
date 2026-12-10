import type { RepositoryId } from "@/data/repositories";

// Hover texts for every term marked with <GlossaryTerm id="…"> in the page.
// Text in `backticks` is rendered as code. Sources: docs/signaling.md,
// docs/network-backend-api.md, docs/collaboration.md and the code.

export type GlossaryKind =
  | "component"
  | "data type"
  | "field"
  | "method"
  | "IPC message"
  | "event"
  | "output file"
  | "config key"
  | "concept";

export interface GlossaryField {
  name: string;
  type: string;
  description: string;
}

export interface GlossaryEntry {
  name: string;
  kind: GlossaryKind;
  repository?: RepositoryId;
  definedIn?: string;
  /** Set when the term only exists in a comparison branch. */
  availability?: string;
  summary: string;
  fields?: GlossaryField[];
}

const CSP_FIELD_LIST: GlossaryField[] = [
  { name: "updated_at_s", type: "float", description: "Simulation time of the write that produced these values." },
  { name: "plan_downlink_mbps", type: "float | None", description: "Provisioned downlink rate from the config or the parametric cell's static cap. Visible from L1." },
  { name: "achieved_throughput_mbps", type: "float | None", description: "Delivered downlink throughput over the last telemetry window. Visible from L2." },
  { name: "rtt_ms", type: "float | None", description: "Round-trip time of the modelled TCP ACK path. Visible from L2." },
  { name: "loss_rate", type: "float | None", description: "Lost bytes divided by delivered plus lost bytes in the telemetry interval. Includes expiry. Visible from L2." },
  { name: "congestion_rate", type: "float | None", description: "ECN CE marking rate. Zero with marking off and received packets; null without received packets. Visible from L2." },
];

const CAP_REPORT_FIELD_LIST: GlossaryField[] = [
  { name: "time_s", type: "float", description: "Simulation time of the report." },
  { name: "is_stalled", type: "bool", description: "Playback waits for data, also before the first frame of each video." },
  { name: "is_starting_up", type: "bool | None", description: "The current video waits for its first frame. Tells a video start from a stall." },
  { name: "playable_buffer_s", type: "float", description: "Seconds of the current video that can play without new data." },
  { name: "current_video_id", type: "str", description: "Video the user is watching." },
  { name: "swipe_rate_per_s", type: "float", description: "Number of swipes in the preceding second." },
  { name: "open_request_count", type: "int | None", description: "Created, queued or active requests waiting for bytes. Cancelling requests are excluded. None if unreported." },
  { name: "outstanding_request_bytes", type: "int | None", description: "Bytes still missing of those requests." },
  { name: "prefetched_next_videos_s", type: "float | None", description: "Cached video seconds for later playlist items. A segment cached at several qualities counts once." },
];

export const GLOSSARY = {
  // Components
  NetworkStepHarness: {
    name: "SFVNetworkStepHarness",
    kind: "component",
    repository: "sfv",
    definedIn: "sfv-reference-implementation/src/cosim/, run by scripts/cosim-network-step-worker.mjs",
    summary:
      "Node.js side of the player bridge, in the SFV repository. Holds one `SFVSimulationController` per UE, applies each `network_step` to them and answers with `player_actions`. It passes changed `collaboration.csp_by_ue` fields to `applyCspUpdate` and answers `cap_reports` with `drainCapReports`.",
  },
  SFVSimulationController: {
    name: "SFVSimulationController",
    kind: "component",
    repository: "sfv",
    definedIn: "sfv-reference-implementation/src/simulation/SFVSimulationController.js",
    summary:
      "Simulated short-form video player for one UE: playback clock, buffer, swipes between videos and the request queue. It calls the configured rule to decide what to download next.",
  },
  SFVCurrentVideoRule: {
    name: "SFVCurrentVideoRule (B1)",
    kind: "component",
    repository: "sfv",
    definedIn: "sfv-reference-implementation/src/rules/SFVCurrentVideoRule.js",
    summary:
      "Player behavior B1. Loads the manifest of the current video and keeps `activeBufferTargetSegments` segments of it buffered. It does not preload other videos. Plan-rate handling is shared with B2; see `plan_downlink_mbps`.",
  },
  SFVMultiVideoPrefetchRule: {
    name: "SFVMultiVideoPrefetchRule (B2)",
    kind: "component",
    repository: "sfv",
    definedIn: "sfv-reference-implementation/src/rules/SFVMultiVideoPrefetchRule.js",
    summary:
      "Player behavior B2. Does what B1 does, then preloads up to `preload_segments_per_video` segments of the next videos in the playlist, capped by `max_preload_segments`. Plan-rate handling is shared with B1; see `plan_downlink_mbps`. Neither rule uses the live L2 fields yet.",
  },
  Runner: {
    name: "Runner",
    kind: "component",
    repository: "harness",
    definedIn: "capcsp/runner/run.py, capcsp/player/bridge.py",
    summary:
      "Python process that advances the backend clock. It loads the experiment config, starts the backend and the Node player, runs the step loop, checks byte conservation and writes all run outputs. It also owns the shared state table and the collaboration tick.",
  },
  TransportBackend: {
    name: "TransportBackend",
    kind: "component",
    repository: "fikore",
    definedIn: "5g-network-emulator/transport/fikore_transport/backend.py",
    summary:
      "Implements the `NetworkBackend` API on top of a modelled TCP transport (CUBIC or Reno). Turns byte requests into TCP segments, sends them over `FikoreLink` and reports delivery and cancellations. Its `NetworkTelemetrySampler` is the backend's CSP telemetry source. Wrapped by `capcsp/network/transport_fikore.py` in the harness.",
  },
  FikoreLink: {
    name: "FikoreLink",
    kind: "component",
    repository: "fikore",
    definedIn: "5g-network-emulator/transport/fikore_transport/fikore_link.py",
    summary:
      "Drives the FikoRE process over its control protocol on a Unix socket. Each TTI it injects packets, advances FikoRE and reads back grants, deliveries and drops.",
  },
  FikoRE: {
    name: "FikoRE",
    kind: "component",
    repository: "fikore",
    definedIn: "5g-network-emulator/",
    summary:
      "5G RAN emulator (Nokia). Models radio channel, HARQ and scheduling at 1 ms TTI. Parametric conditions synthesize an INI and any control timeline. Raw scenario INIs are also supported.",
  },
  MockNetworkBackend: {
    name: "MockNetworkBackend",
    kind: "component",
    repository: "harness",
    definedIn: "capcsp/network/mock.py",
    summary:
      "Deterministic test backend. In the explorer config, shares 80,000 bytes per 10 ms step (64 Mbps) across all active requests. No radio, no TCP, no delay and no telemetry source.",
  },
  ConstantRateBackend: {
    name: "ConstantRateBackend",
    kind: "component",
    repository: "harness",
    definedIn: "capcsp/network/constant_rate.py (backend name constant_rate)",
    summary:
      "Deterministic backend that gives every UE its own constant downlink rate, so UEs never compete. The ready requests of a UE share its rate equally (processor sharing). A request gets no bytes until `synthetic_delay_ms` after submission. Bytes are kept as exact fractions; events report whole bytes at the step time. `set_ue_control` caps the UE rate with `rmax_mbps`; `priority` is recorded only. Not a TCP, HTTP or radio model, and no telemetry source. It is the network model of the analytical results of Wehner et al.",
  },
  SharedStateTable: {
    name: "SharedStateTable",
    kind: "component",
    repository: "harness",
    definedIn: "capcsp/shared_state/table.py",
    summary:
      "Per-UE store of the latest `CspFields` and `CapReport`. Writes always store the full values; reads apply the signaling-level filter. Every change is appended to `shared-state.jsonl`. The Node player never touches it directly.",
  },
  DummyCSPController: {
    name: "DummyCSPController",
    kind: "component",
    repository: "harness",
    definedIn: "capcsp/collaboration/csp_controller.py",
    summary:
      "Placeholder L3 controller, enabled with `csp_controller: \"dummy\"`. Each step it reads the latest `CapReport` of every UE; on a stall it proposes the baseline priority × 2 (baseline resolved by the backend adapter). Changed proposals go to `csp-control.jsonl` with `applied: false`. It never calls `set_ue_control`.",
  },
  BufferAwarePriorityController: {
    name: "BufferAwarePriorityController",
    kind: "component",
    repository: "harness",
    definedIn: "capcsp/collaboration/buffer_aware_priority_controller.py",
    summary:
      "L3 controller enabled with `csp_controller: \"buffer_aware_priority\"`. It evaluates CAP reports every `control_interval_s`. Stalls and low buffers with open requests select needs_data. A high buffer selects stationary. No open requests can return needs_data to neutral. Hysteresis and a minimum hold limit state changes. Startup and stalls bypass the hold at the next evaluation. `is_starting_up` selects the log reason startup rather than stalled. Settings and defaults: `docs/signaling.md#settings`. Changes set priority through the backend adapter and are logged to `csp-control.jsonl`.",
  },
  CSPController: {
    name: "CSP controller",
    kind: "component",
    repository: "harness",
    summary:
      "Network-side controller for L3. Reads CAP reports and sets per-UE scheduler priority or rate caps through `set_ue_control`. The active implementation is the buffer-aware priority controller (docs/signaling.md), which only sets priority.",
  },
  FikoreControlAdapter: {
    name: "FikoreControlAdapter",
    kind: "component",
    repository: "harness",
    definedIn: "capcsp/collaboration/adapters/fikore_control.py",
    summary:
      "Maps a `CspControlIntent` (priority, max_downlink_mbps) to `UeControl` (priority, rmax_mbps) and calls `set_ue_control` on the backend. Used on `transport_fikore` and `constant_rate`; `mock` gets `NoOpControlAdapter`. The baseline priority is `csp_baseline_control_by_ue`, else the UE's priority in the FikoRE scenario, else 1.0. The buffer-aware controller calls it; the dummy controller does not.",
  },
  CapacityOracle: {
    name: "Capacity oracle",
    kind: "component",
    summary:
      "L4 reference: a piecewise-constant trace of future available capacity, from now onward. For one UE it comes from an offline full-buffer FikoRE run with the same seeds. For several adaptive UEs a run must say whether it is an exogenous bound or a demand-coupled trace. Not implemented.",
  },
  RunOutputs: {
    name: "Run outputs",
    kind: "component",
    repository: "harness",
    summary: "Files the runner writes into the output directory of a run. Hover a file name for its content.",
  },

  // Data types
  CspFields: {
    name: "CspFields",
    kind: "data type",
    repository: "harness",
    definedIn: "capcsp/shared_state/types.py (spec: docs/signaling.md)",
    summary:
      "What the network (CSP) may tell the player (CAP). Mapped from backend telemetry; the signaling level decides which fields the player can read. Missing measurements stay null; backends must not invent values.",
    fields: CSP_FIELD_LIST,
  },
  CapReport: {
    name: "CapReport",
    kind: "data type",
    repository: "harness",
    definedIn: "capcsp/shared_state/types.py (spec: docs/signaling.md)",
    summary:
      "What the player (CAP) tells the network. SFV `drainCapReports` returns changed playback and demand state through a per-UE rate gate. The final poll bypasses the time limit but still requires a changed state. Field definitions, triggers and cadence settings: `docs/signaling.md#cap-telemetry-reports`.",
    fields: CAP_REPORT_FIELD_LIST,
  },
  UeControl: {
    name: "UeControl",
    kind: "data type",
    repository: "fikore",
    definedIn: "5g-network-emulator/transport/fikore_transport/backend.py",
    summary:
      "Per-UE network knob set by an L3 controller. FikoRE applies it at a stated TTI and acknowledges the exact instant; the parametric cells use PF (metric_type 6). Priority weights non-round-robin metrics; round robin ignores it. The constant_rate backend applies `rmax_mbps` from the next step and records `priority` without effect.",
    fields: [
      { name: "priority", type: "float | None", description: "Scheduler weight of the UE." },
      { name: "rmax_mbps", type: "float | None", description: "Downlink rate cap of the UE. 0 removes the cap, None leaves it unchanged." },
    ],
  },
  CspControlIntent: {
    name: "CspControlIntent",
    kind: "data type",
    repository: "harness",
    definedIn: "capcsp/collaboration/types.py",
    summary: "Backend-neutral control proposal of a CSP controller. `FikoreControlAdapter` turns it into `UeControl`.",
    fields: [
      { name: "priority", type: "float | None", description: "Proposed scheduler weight." },
      { name: "max_downlink_mbps", type: "float | None", description: "Proposed rate cap; becomes rmax_mbps." },
    ],
  },
  NetworkStep: {
    name: "NetworkStep",
    kind: "data type",
    repository: "fikore",
    definedIn: "fikore_transport/backend.py (API: docs/network-backend-api.md)",
    summary: "Result of one `advance()`: timestamp and download events. The default step is 10 ms. The initial step is at time 0 and the final step may be shorter.",
    fields: [
      { name: "time_s", type: "float", description: "Simulation time at the end of the step." },
      { name: "events", type: "list[NetworkEvent]", description: "DownloadProgress, DownloadCompleted and DownloadCancelled. Telemetry is not part of the step." },
      { name: "is_final", type: "bool", description: "The run ends after this step." },
    ],
  },
  NetworkTelemetrySampler: {
    name: "NetworkTelemetrySampler",
    kind: "component",
    repository: "fikore",
    definedIn: "5g-network-emulator/transport/fikore_transport/telemetry.py",
    summary:
      "CSP telemetry source of `TransportBackend`, exposed as `csp_telemetry`. The runner polls it after every step. Every `csp_telemetry_interval_s` (1 s), and once more on the final step, it returns one `NetworkTelemetry` sample per UE with rates over that interval. Each sample is mapped to `CspFields` and logged to `telemetry.jsonl`. The mock and constant_rate backends have no source.",
    fields: [
      { name: "throughput_mbps", type: "float | None", description: "→ achieved_throughput_mbps" },
      { name: "rtt_ms", type: "float | None", description: "→ rtt_ms (TCP ACK timing)" },
      { name: "drop_rate", type: "float | None", description: "→ loss_rate" },
      { name: "ce_rate", type: "float | None", description: "→ congestion_rate" },
      { name: "ip_latency_ms, pdcp_latency_ms", type: "float | None", description: "Extensions, audit only" },
      { name: "sinr_db, queue_bytes, retransmitted_bytes", type: "…", description: "Extensions, audit only" },
    ],
  },
  DownloadEvents: {
    name: "Download events",
    kind: "event",
    repository: "fikore",
    definedIn: "docs/network-backend-api.md",
    summary:
      "`DownloadProgress` (cumulative bytes delivered), `DownloadCompleted` and `DownloadCancelled`, each with `ue_id`, `request_id` and `time_s`. The runner rejects events for unknown requests or byte counts that go backwards or exceed the request size.",
  },

  // Fields
  plan_downlink_mbps: {
    name: "plan_downlink_mbps",
    kind: "field",
    summary:
      "Provisioned subscriber downlink rate (tariff). Comes from `plan_downlink_mbps_by_ue` in the config, not from the network. On a capped `parametric_cell` (`study_dl_rmax_mbps`) it defaults to the cap, so L0 and L1 runs differ only in whether the player sees it. It is written to the table at run start from L1, so it also works on backends without telemetry (mock, constant_rate). From L1, B1 and B2 limit their throughput estimate with `plan_downlink_mbps * planSafetyFactor`. If no representation fits, they use the lowest one. Cold-start handling and map precedence: `docs/signaling.md#signaling-levels`.",
  },
  achieved_throughput_mbps: {
    name: "achieved_throughput_mbps",
    kind: "field",
    summary:
      "Delivered downlink throughput over the last telemetry interval (1 s). It is measured delivery, not spare capacity or the maximum channel rate. From the sample's `throughput_mbps`.",
  },
  rtt_ms: {
    name: "rtt_ms",
    kind: "field",
    summary:
      "Round-trip time measured on the modelled TCP acknowledgement path. With ACKs over the FikoRE uplink it includes uplink scheduling; otherwise ACKs return after a fixed 1 ms. FikoRE's one-way PDCP latency is not doubled to fake an RTT.",
  },
  loss_rate: {
    name: "loss_rate",
    kind: "field",
    summary: "Lost bytes divided by delivered plus lost bytes in the last telemetry interval, from `drop_rate`. Lost bytes include drops and expiry.",
  },
  congestion_rate: {
    name: "congestion_rate",
    kind: "field",
    summary: "ECN Congestion Experienced marking rate, from the sample's `ce_rate`. With marking disabled it is 0 when packets were received, and null when none were received.",
  },
  updated_at_s: {
    name: "updated_at_s",
    kind: "field",
    summary: "Simulation time of the write that produced the current `CspFields`. 0.0 for the plan rate seeded at run start.",
  },

  // Methods
  advance: {
    name: "advance()",
    kind: "method",
    repository: "fikore",
    definedIn: "NetworkBackend protocol (capcsp/network/api.py)",
    summary: "Returns the next `NetworkStep`. The first is at time 0; later calls advance the backend clock by the configured step duration.",
  },
  submit_request: {
    name: "submit_request / cancel_request",
    kind: "method",
    definedIn: "NetworkBackend protocol (capcsp/network/api.py)",
    summary:
      "`submit_request(ue_id, request_id, bytes_total)` starts an opaque byte download; `cancel_request(ue_id, request_id)` stops one. The backend never sees what the bytes are (manifest, segment, quality).",
  },
  set_ue_control: {
    name: "set_ue_control(ue_id, UeControl)",
    kind: "method",
    repository: "fikore",
    definedIn: "ControllableNetworkBackend (capcsp/network/api.py), TransportBackend, ConstantRateBackend",
    summary:
      "Changes the scheduler priority and rate cap of one UE at runtime. On `transport_fikore` it goes through the FikoRE control protocol. On `constant_rate`, `rmax_mbps` caps the UE's configured rate from the next step and `priority` is recorded without effect. Configured baselines call it before the first step. The buffer-aware priority controller calls it on demand-state changes at L3 and above.",
  },
  write_csp_fields: {
    name: "write_csp_fields(ue_id, CspFields, extensions)",
    kind: "method",
    repository: "harness",
    definedIn: "capcsp/shared_state/table.py",
    summary:
      "Stores the latest network values for a UE. Called for every telemetry sample at every level (audit), and once at start for the plan rate (L1+). Extra telemetry goes to `extensions` and appears only in `shared-state.jsonl`.",
  },
  read_csp_fields: {
    name: "read_csp_fields(ue_id)",
    kind: "method",
    repository: "harness",
    definedIn: "capcsp/shared_state/table.py",
    summary:
      "Returns `CspFields` filtered by signaling level: nothing at L0, only the plan rate at L1, everything from L2. The runner uses it to build `collaboration.csp_by_ue`.",
  },
  write_cap_report: {
    name: "write_cap_report(ue_id, CapReport)",
    kind: "method",
    repository: "harness",
    definedIn: "capcsp/shared_state/table.py",
    summary: "Stores the latest `CapReport` of a UE. Happens at every level for audit.",
  },
  read_cap_report: {
    name: "read_cap_report(ue_id)",
    kind: "method",
    repository: "harness",
    definedIn: "capcsp/shared_state/table.py",
    summary: "Returns the latest `CapReport` from L3 on, nothing below. Used by the CSP controller.",
  },
  applyCspUpdate: {
    name: "applyCspUpdate(fields, time)",
    kind: "method",
    repository: "sfv",
    definedIn: "SFVSimulationController",
    summary:
      "Stores the CSP fields of one UE in the SFV engine, without triggering a new decision. Rules can read them with `getCspFields()`; B1 and B2 read only `plan_downlink_mbps` (as an ABR bitrate cap), not the live L2 fields.",
  },
  drainCapReports: {
    name: "drainCapReports(time, { final })",
    kind: "method",
    repository: "sfv",
    definedIn: "SFVSimulationController",
    summary:
      "Returns a changed `CapReport` when the report gate allows it. Triggers include startup/stall transitions, a video switch, buffer or prefetch changes, and starting or ending request demand. With `final`, only the time limit is bypassed. See `docs/signaling.md#cap-telemetry-reports` for settings.",
  },

  // IPC messages between Python and Node
  network_step: {
    name: "network_step",
    kind: "IPC message",
    repository: "harness",
    definedIn: "capcsp/player/bridge.py → cosim-network-step-worker.mjs",
    summary:
      "JSON line from the runner to the Node player, once per step: `time_s`, `events`, `is_final` and the `collaboration` snapshot.",
  },
  collaboration: {
    name: "collaboration",
    kind: "IPC message",
    repository: "harness",
    definedIn: "capcsp/collaboration/snapshot.py",
    summary:
      "Object added to `network_step`: `{ signaling_level, csp_by_ue: { \"0\": CspFields, … } }`, built with `read_csp_fields`. Empty `csp_by_ue` at L0.",
  },
  player_actions: {
    name: "player_actions",
    kind: "IPC message",
    repository: "harness",
    summary:
      "Node's answer to `network_step`: a list of `{ op: submit_request | cancel_request, ue_id, request_id, bytes_total }`. The runner forwards them to the backend before the next `advance()`.",
  },
  cap_reports: {
    name: "cap_reports",
    kind: "IPC message",
    repository: "harness",
    definedIn: "capcsp/collaboration/cap_reporter.py",
    summary:
      "Second exchange after each step: the runner sends `{ type: \"cap_reports\" }`, Node answers `{ reports: { \"0\": CapReport, … } }`. A UE appears only when `drainCapReports` has a report due, so the reply is often empty. Each report goes to `write_cap_report`.",
  },
  request_id: {
    name: "request_id",
    kind: "concept",
    summary:
      "ID the player chooses for a request. The backend treats it as an opaque string and only checks that it is unique per UE.",
  },

  // Concepts
  signalingLevelFilter: {
    name: "Signaling-level filter",
    kind: "concept",
    summary:
      "Applied on read, not on write: L0 hides all CSP fields, L1 shows only the plan rate, L2+ shows all of them. CAP reports are readable by a controller only from L3.",
  },
  TTI: {
    name: "TTI",
    kind: "concept",
    summary: "Transmission time interval: FikoRE's scheduling tick of 1 ms. A default `NetworkStep` covers 10 TTIs after the initial step at time 0.",
  },
  PFScheduler: {
    name: "PF scheduler",
    kind: "concept",
    summary:
      "Proportional fair scheduler (FikoRE metric_type 6). Balances throughput and fairness between UEs; the parametric presets use it. Other non-round-robin metrics also use priority in the pinned FikoRE code.",
  },
  byteConservation: {
    name: "Byte conservation check",
    kind: "concept",
    summary:
      "The runner checks every download event against the submitted requests: known request, not finished, cumulative bytes only grow and never exceed the request size. A violation stops the run.",
  },
  acksOverUplink: {
    name: "ack_over_link",
    kind: "config key",
    summary:
      "When true, TCP ACKs travel over the FikoRE uplink, so RTT includes uplink scheduling. When false, ACKs return after a fixed 1 ms and the measured RTT is lower than the condition's target.",
  },
  tcpConnectionMode: {
    name: "tcp_connection_mode",
    kind: "config key",
    summary:
      "`persistent` reuses HTTP/1.1-style connections and retains up to `max_idle_tcp_connections_per_ue` idle connections. `multiplexed` shares one TCP connection per UE using RFC 9218 priorities (HTTP/2-style sharing). `fresh` opens a new connection per object, with slow start each time.",
  },
  plan_downlink_mbps_by_ue: {
    name: "plan_downlink_mbps_by_ue",
    kind: "config key",
    summary: "Map from UE id to plan rate in Mbps. Source of `plan_downlink_mbps`. Without it, a `transport_fikore` run whose `parametric_cell` sets `study_dl_rmax_mbps` uses that cap as the plan of every UE.",
  },
  csp_controller: {
    name: "csp_controller",
    kind: "config key",
    summary:
      "Controller at L3 and above: `\"buffer_aware_priority\"` (`BufferAwarePriorityController`, settings in `csp_controller_settings`) or `\"dummy\"` (`DummyCSPController`, logs only). `null` runs without controller.",
  },
  downlink_rate_mbps: {
    name: "downlink_rate_mbps",
    kind: "config key",
    summary:
      "Rate of every UE on the constant_rate backend, in Mbps of application payload (10^6 bit/s). `downlink_rate_mbps_by_ue` overrides it per UE ID; it may be left out if every UE has an entry there. The example uses 1.0.",
  },
  synthetic_delay_ms: {
    name: "synthetic_delay_ms",
    kind: "config key",
    summary:
      "constant_rate setting: time from submitting a request to its first byte, standing in for application, origin and core-network delay. 0 by default; the example uses 25.",
  },
  cancellation_tail_bytes: {
    name: "cancellation_tail_bytes",
    kind: "config key",
    summary:
      "Bytes a request may still receive after its cancellation, beyond those reported so far, before it ends with `DownloadCancelled`. 0 by default on constant_rate; the mock example uses 512.",
  },
  fallback_frame_rate_fps: {
    name: "scoring.fallback_frame_rate_fps",
    kind: "config key",
    definedIn: "capcsp/scoring/session_scoring.py",
    summary:
      "Frame rate for representations without `frameRateFps` in the content file, 30 by default. Replaces `frame_rate_fps`. Each scored segment records the `frame_rate_fps` used and `frame_rate_from_content`.",
  },
  csp_telemetry_interval_s: {
    name: "csp_telemetry_interval_s",
    kind: "config key",
    summary: "Interval of the CSP telemetry samples in the `transport_fikore` network settings. Default 1 s.",
  },
  parametric_cell: {
    name: "parametric_cell",
    kind: "config key",
    repository: "harness",
    definedIn: "capcsp/network/parametric_cell.py",
    summary:
      "Declarative 5G single-cell model in `network`. Synthesizes `fikore-effective.ini`, `fikore-timeline.ndjson` (Poisson or MMPP session arrivals, spatial coordinates, and trajectories) and application-paced TCP background flows from `Global.seed`, so each grid replication draws an independent arrival realization. `study_mobility` is `static`, `urban_bus` (25 km/h stop-and-go: 15 s driving, 10 s standing at a stop) or `vehicular_traverse`; `study_dl_rmax_mbps` optionally installs a static downlink cap on the study UE.",
  },

  // Output files
  "run-manifest.json": { name: "run-manifest.json", kind: "output file", summary: "Configuration, code revisions, timing and byte accounting of the run." },
  "sessions/": { name: "sessions/ue-<id>.json", kind: "output file", summary: "Full player result per UE: events, requests, rule state, cache and the scored session record." },
  "network-steps.jsonl": { name: "network-steps.jsonl", kind: "output file", summary: "Every step as sent to the player, with the `collaboration` snapshot and the player's response." },
  "telemetry.jsonl": { name: "telemetry.jsonl", kind: "output file", summary: "One row per UE and CSP telemetry sample, every `csp_telemetry_interval_s` (1 s). Empty on the mock and constant_rate backends." },
  "kpis.csv": { name: "kpis.csv", kind: "output file", summary: "One row of KPIs per UE, including P.1203 and swipe-delay scores." },
  "report.md": { name: "report.md", kind: "output file", summary: "Readable run report: KPIs per UE, scores per video, model versions and scoring settings, including where the frame rate came from. It also shows cell fairness, background UE metrics and controller activity." },
  "player.log": { name: "player.log", kind: "output file", summary: "Log output (stderr) of the Node player process." },
  "fikore-effective.ini": { name: "fikore-effective.ini", kind: "output file", summary: "The FikoRE INI actually used, after config overrides." },
  "fikore-timeline.ndjson": {
    name: "fikore-timeline.ndjson",
    kind: "output file",
    summary: "Synthesized FikoRE control timeline (session arrivals, departures, spatial coordinates and trajectories) written when `parametric_cell` is active.",
  },
  "fikore.log": { name: "fikore.log", kind: "output file", summary: "Output of the FikoRE process." },
  "shared-state.jsonl": {
    name: "shared-state.jsonl",
    kind: "output file",
    summary: "Audit log of the shared state table: one row per changed write (`direction` csp_to_cap or cap_to_csp, `ue_id`, `time_s`, `payload`). Written at every level.",
  },
  "csp-control.jsonl": {
    name: "csp-control.jsonl",
    kind: "output file",
    summary:
      "Controller decisions at L3+: `baseline`, `proposed`, `applied` and `reason`. The buffer-aware controller adds `demand_state`, `previous_demand_state` and its `cap_report`. Its reasons separate startup from stalled playback. It logs `applied: true` after calling the adapter, including on mock where the adapter does nothing. The dummy logs `applied: false`.",
  },
  "background-telemetry.jsonl": {
    name: "background-telemetry.jsonl",
    kind: "output file",
    summary: "Goodput of each background UE per telemetry interval (delivered bytes, active seconds, target rate), from FikoRE's TCP sessions. Only on transport_fikore.",
  },
  "cell-kpis.csv": {
    name: "cell-kpis.csv",
    kind: "output file",
    summary:
      "One row per run for the whole cell: background UE goodput and target attainment, fairness among the video UEs (Hoßfeld, Jain), Jain's index over all UEs, and the L3 controller's changes and time per demand state.",
  },
} satisfies Record<string, GlossaryEntry>;

export type GlossaryTermId = keyof typeof GLOSSARY;
