# CAP–CSP simulator explorer

**Live version: <https://vqeg.github.io/cap-csp-collaboration-test-pilot/>** (rebuilt on every push to master)

An interactive page that shows which harness components take part in a run, what flows between them in one 10 ms `NetworkStep`, and what the player and the network can see, for a chosen signaling level (L0–L4), backend (FikoRE, constant rate or mock), FikoRE condition or constant rate per UE, player behaviour and transport.

The experiment design card lets you change the parameters of the parametric single-cell 5G presets (`M01`–`M11` / `CUSTOM` via `network.parametric_cell`), the behaviours (B1 and B2 rule and scheduling settings, and the mix over the UEs of a cell), the swipes (SFV user model) and the content catalogue (per-title ladders from real encodes of the AOM CTC a2_2k long clips with a choice of encoder and segment duration, the provisional 18-video Full HD ladder `sfv-portrait-hd-90s.json` or the 3-video fixture). In Grid mode, several encoders and segment durations become a `content_catalogues` axis. In Grid mode, parametric conditions also support one-click `load_rho` sweeps while keeping spatial distribution, per-UE background bitrate, session arrival/hold dynamics and mobility fixed. From L3 it lets you pick the CSP controller (the buffer-aware priority controller with its `csp_controller_settings`, the dummy or none). It shows the swipe times SFV resolves for each UE. The page renders the matching run config, or a grid config with an inline base experiment, and copies it to the clipboard when all inputs pass validation. Both run unchanged with `capcsp run` and `capcsp grid`. It compares two implementation states: the design in `docs/signaling.md` and `docs/architecture.md`, and the code on master.

Diagram boxes are colored by the repository that holds the code. Every dotted-underlined term, and every arrow label, shows an explanation on hover.

The page is hand-maintained. Nothing is generated from the code, so it goes stale when the code changes. Update it together with the changes listed below.

## Running it

Requires Node.js 20 or later.

```bash
npm install
npm run dev      # development server with hot reload
npm run build    # type-check and write dist/index.html
```

The build inlines all scripts, styles and fonts into `dist/index.html`, which opens directly from disk without a server. The selected settings are stored in the URL hash, so a link reproduces a view. `dist/` is not versioned.

The stack is Vite, React, TypeScript, Tailwind CSS and shadcn/ui components (in `src/components/ui/`, added with `npx shadcn@latest add <component>`).

## Code layout

Data, in `src/data/`:

- `signalingLevels.ts`: name and one-line description of L0–L4, from `docs/signaling.md`
- `networkConditions.ts`: `M01`–`M11` and `CUSTOM` calibration bands, dominant cause, active background UEs, synthesized timeline and duration, from `configs/experiments/layered/README.md`; `defaultPlanDownlinkMbps` presets the plan rate
- `parametricCells.ts`: `M01`–`M11` presets (`Core-6` marked), `CUSTOM` defaults, `load_rho` sweep parsing/slugs and analytical active-neighbor UE estimates for `network.parametric_cell`
- `playerBehaviors.ts`: B1 and B2 parameters with the values of the condition configs and the SFV defaults, and the behaviour mixes
- `contentCatalogue.ts`: the videos and representations of `configs/content/sfv-portrait-hd-90s.json` (provisional) and `sfv-reference-implementation/fixtures/content/content.json`, and a summary of the per-title catalogues in `configs/content/aomctc-a2-2k-long/` (videos, and per encoder and segment duration the median bitrate, clip count and typical resolution per VMAF target); recompute the summary when the catalogues are regenerated
- `implementationStates.ts`: the states in the Implementation selector
- `repositories.ts`: the three repositories and their names in the legend
- `glossary.ts`: every hover text, keyed by term id

Logic, in `src/model/` (each function takes the `ExplorerSettings`):

- `explorerSettings.ts`: settings type and defaults (including `csp_controller` and the defaults of `BufferAwarePriorityControllerSettings`, to keep in sync with `capcsp/collaboration/buffer_aware_priority_controller.py`), which backend has a telemetry source or accepts `set_ue_control`, and the effective plan rate (`effectivePlanDownlinkMbps`: an explicit `plan_downlink_mbps_by_ue` value, or on FikoRE the static `study_dl_rmax_mbps` cap of the current condition, as `derive_plan_downlink_mbps` in `capcsp/runner/run.py` does)
- `componentTopology.ts`: which diagram arrows and boxes are active
- `implementationStatus.ts`: banner text, is this level implemented in this state; at L1 and above it states that B1 and B2 cap their ABR bitrate at `plan_downlink_mbps * planSafetyFactor`, while L2 live measurements do not change the rule selection yet
- `networkStepWalkthrough.tsx`: ordered steps of one `NetworkStep`, with the arrows and boxes to highlight
- `playerVisibleFields.ts`: `CspFields` rows, their source and whether they are visible, filtered or null; values are midpoints of the calibration bands, not run data
- `contentSelection.ts`: the content path of a run and the `content_catalogues` axis of a grid
- `experimentConfig.ts`: the run and grid JSON, including the `network` settings per backend and the condition overrides; keep its keys in sync with `configs/experiments/`, `capcsp/runner/run.py` and `capcsp/runner/grid_specification.py`
- `swipeSchedule.ts`: the swipe times SFV resolves per session (a copy of `resolveUserInteractions` and its seeded generator)
- `runOutputFiles.ts`: files written to the output directory

View, in `src/components/`:

- `diagram/diagramLayout.ts`: positions of boxes, group frames and arrows in a 1480 × 900 SVG viewBox; arrow and box ids must match `componentTopology.ts`
- `diagram/ArchitectureDiagram.tsx`: the content of every box, including which repository colors it
- `GlossaryTerm.tsx`: `<GlossaryTerm id="…">` for hoverable terms; `InlineCodeText` turns `` `backtick` `` spans into code and links them to glossary entries with the same id
- the remaining files are the cards and panels of the page

Colors are CSS variables in `src/index.css`: `--flow-*` for arrow colors (direction of information) and `--repo-*` for box colors (repository), each with a dark variant under `.dark`.

## Updating it

To show an open PR next to master, add a state to `implementationStates.ts`, branch on it in the files under `src/model/` and the diagram boxes, and set `availability` on the glossary terms that only exist on that branch.

When a real L3 controller lands:

- Set `controllerSetsUeControl` in `componentTopology.ts` for that state, change the controller box in `ArchitectureDiagram.tsx`, and the controller step in `networkStepWalkthrough.tsx` and the `UeControl` row in `VisibilityTablesCard.tsx` from "proposed, not applied" to "applied".

When L4 is implemented:

- Enable `capacityTrace` for that state in `componentTopology.ts` and describe the trace source (exogenous or demand-coupled) in `implementationStatus.ts`.

When B1/B2 or a new policy reads the live L2 CSP fields (today only `plan_downlink_mbps` is read, as an ABR bitrate cap):

- Remove the "live measurements do not change the rule selection yet" texts in `implementationStatus.ts`, the rule box, `SetupNotesCard.tsx` and the glossary, and add the policy to the Player behavior control.

When a backend is added or its settings change:

- Add it to `NetworkBackendKind` and `NETWORK_BACKEND_KINDS` in `explorerSettings.ts`, set whether it has a telemetry source or accepts `set_ue_control`, give it a box in `diagramLayout.ts` and `ArchitectureDiagram.tsx`, a node in `componentTopology.ts`, a step in `networkStepWalkthrough.tsx` and its `network` keys in `experimentConfig.ts`. The constant-rate settings mirror `configs/experiments/b1-b2-two-ue-constant-rate.json`.

When conditions are recalibrated or added:

- Update `parametricCells.ts` and `networkConditions.ts` from `capcsp/network/parametric_cell.py` and `configs/experiments/layered/README.md`. New conditions appear in the selectors automatically.

When an SFV rule gets a parameter, its defaults change or the content changes:

- Update `playerBehaviors.ts` and `contentCatalogue.ts`.

When the config schema, output files, `CspFields`, `CapReport`, the telemetry mapping or the telemetry interval change:

- Update `experimentConfig.ts`, `runOutputFiles.ts`, `playerVisibleFields.ts` and the matching entries in `glossary.ts`.

When a component moves to another repository:

- Change the `repository` prop of its box in `ArchitectureDiagram.tsx` and its glossary entry.

After any change, run `npm run build`, open the page and click through each implementation state at L0–L4 on each backend to check that the banner, diagram and step list agree.
