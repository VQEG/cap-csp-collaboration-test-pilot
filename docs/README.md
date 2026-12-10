# CAP–CSP Pilot Specification

This specification defines a test harness for short-form video experiments with CAP–CSP information sharing. The design decouples the player, the experiment runner, and the network backend. A player requests media objects of known sizes, and a network backend reports when bytes arrive.

The runner supports three network backends:

- `mock`: a deterministic shared byte budget for tests
- `constant_rate`: a dedicated constant rate per UE
- `transport_fikore`: offline co-simulation with modelled transport and FikoRE

Trace replay and real HTTP through FikoRE are planned. See [Backend Implementations](network-backend-api.md#backend-implementations).

The design is based on the [research plan](https://docs.google.com/document/d/1JH8LQ5bbNjfzoaymn4FptL_odv6txNAn-5TOC6kdAFE/edit?tab=t.0) and subsequent meetings. Meeting notes live in [this Google Doc tab](https://docs.google.com/document/d/1JH8LQ5bbNjfzoaymn4FptL_odv6txNAn-5TOC6kdAFE/edit?tab=t.a7zfcry4xais).

## System Architecture

```mermaid
flowchart TB
    C[Experiment configuration] --> R[Runner]
    R --> S[One player session per UE]
    P[Player policy] <-->|Observation / Action| S
    S <-->|Requests / byte events| N[Network backend]
    N --> CR[Constant rate]
    N -.-> T[Recorded trace: planned]
    N --> TB[TransportBackend]
    N -.-> H[Real HTTP: planned]
    TB --> FL[FikoreLink]
    FL <-->|fikore-control-1 protocol| F[FikoRE offline]
    H --> FE[FikoRE emulated mode]
    FE --> HS[HTTP origin]
    S <-->|CAP / CSP fields| X[Shared state table]
    S --> O[Session records and scores]
```

The Python harness manages experiments, network backends, shared state and scoring. A Node.js process runs the SFV player sessions. FikoRE manages radio models, queues and virtual time in offline co-simulation. The SFV submodule also has a browser player, but the pilot does not yet connect it to FikoRE for real-HTTP validation.

Offline FikoRE does not receive video payloads. The harness requests delivery of an opaque object of a given byte size, retaining the mapping from request ID to video metadata, segment, quality, and score metrics.

## Key Design Principles

- One runner orchestrates multiple player sessions, typically one per video UE.
- An SFV rule reads player state and returns actions to fetch, append or cancel resources.
- Segments from multiple videos can transfer concurrently.
- A common **network-backend interface** keeps player logic independent of byte delivery.
- FikoRE drives virtual time in offline mode; the player makes playback and swipe decisions against this clock.
- Offline runs do not simulate HTTP. A configurable transport model (for example TCP) carries bytes over the selected link.
- The FikoRE submodule owns the control client, transport models and Links. The pilot harness connects them to SFV without exposing video metadata to the emulator.
- The planned real-HTTP validation path reuses the SFV browser rules and routes traffic through FikoRE to an origin server.

## Document Map

Start here:

- [Architecture](architecture.md): components, state ownership, time models, and execution modes.
- [Decision Status and Action Items](decision-status-and-todos.md): unresolved decisions and implementation work.

Runtime and reference pages:

- [Player API](player-api.md): player state, policy observations, actions, swipe models, preloading, and concurrency.
- [Network Backend API](network-backend-api.md): common request and event interface across network backends.
- [FikoRE Co-simulation](fikore-cosim.md): transport and Link boundary, lockstep and delivery guarantees.
- [Co-simulation Messages](fikore-cosim-messages.md): JSON wire protocol schema and examples.
- [Signaling and Shared State](signaling.md): signaling levels L0–L4, shared table fields, and read filters.
- [Collaboration Runtime](collaboration.md): harness wiring, step tick, artifacts, and extension points.
- [Experiments and Configuration](experiments.md): experiment matrices, reproducibility, network conditions, and media sets.
- [Results and Scoring](results-and-scoring.md): event logging, byte attribution, KPIs, and composite scores.

## Specification Terms

- **Required**: essential behavior that the harness or backend abstraction requires.
- **Proposed**: recommended default implementation that can be modified without altering the core architecture.
- **Open**: pending decision or design needing empirical validation.
