# CAP–CSP simulator explorer

**Live version: <https://vqeg.github.io/cap-csp-collaboration-test-pilot/>**

GitHub Pages rebuilds the explorer on every push to master. The page shows the components, data flows and player-visible fields for a selected signaling level, backend and configuration. It illustrates the runtime; it does not run the simulation.

The experiment design card configures:

- Parametric FikoRE conditions, constant rates or the mock backend
- B1/B2 rule settings and behaviour mixes
- SFV user models and resolved swipe schedules
- Content catalogues, encoders and segment durations
- The optional L3 controller and its settings
- Run configurations or grids, including content and load sweeps

The page copies JSON when its inputs pass the explorer's validation. Run files are inputs to `capcsp run`, and grid files are inputs to `capcsp grid`. The runner and SFV perform their own validation. Save the JSON at the location shown by the page so its relative content paths resolve.

The Implementation selector compares the documented design with master. Planned features, including the L4 oracle, appear in the design view. The master view describes the implemented paths. Reference behavior is defined in [Signaling and Shared State](../signaling.md), [Architecture](../architecture.md) and [Experiments and Configuration](../experiments.md).

Box colors identify the repository that owns each component. Dotted-underlined terms and arrow labels show explanations on hover. Field values in the visibility table are illustrative calibration values, not measurements from a run.

## Running It

Use Node.js 24, as the deployment workflow does. From the repository root:

```bash
cd docs/simulator-explorer
npm ci
npm run dev
```

Open the URL Vite prints. The development server listens on all interfaces and allows the current machine's hostname.

Check TypeScript and build the standalone page:

```bash
npx tsc -b
npm run build
```

The build inlines scripts, styles and fonts into `dist/index.html`. That file opens directly from disk. Selected settings are stored in the URL hash. `dist/` is not versioned.

## Code Layout

Static data lives in `src/data/`:

- `signalingLevels.ts` and `implementationStates.ts` define selector descriptions.
- `parametricCells.ts` and `networkConditions.ts` define presets, load sweeps and illustrative calibration bands.
- `playerBehaviors.ts` defines rule parameters, pilot defaults and SFV defaults.
- `contentCatalogue.ts` summarizes the checked-in catalogues.
- `repositories.ts` defines the ownership legend.
- `glossary.ts` holds hover text.

Models live in `src/model/`:

- `explorerSettings.ts` defines settings, defaults and backend capabilities.
- `componentTopology.ts` selects active boxes and arrows.
- `implementationStatus.ts` and `networkStepWalkthrough.tsx` describe runtime status and step order.
- `playerVisibleFields.ts` describes CSP field sources and visibility.
- `contentSelection.ts` and `experimentConfig.ts` generate content selections and run or grid JSON.
- `swipeSchedule.ts` mirrors SFV's seeded swipe resolver.
- `runOutputFiles.ts` lists output files.

Views live in `src/components/`. The diagram layout, box content and arrows live in its `diagram/` folder. `GlossaryTerm` adds hover explanations. Shared UI components live in `src/components/ui/`. Colors are CSS variables in `src/index.css`.

## Updating It

The explorer is maintained by hand. Update its text and data when the implementation changes:

- Signaling fields or reporting cadence: update the glossary, visibility model and walkthrough from [Signaling and Shared State](../signaling.md).
- Controller settings: update `explorerSettings.ts` defaults from `BufferAwarePriorityControllerSettings` and check `experimentConfig.ts` validation. The merged controller already appears in the master view.
- Controller behavior: update the status text, topology, walkthrough and matching diagram or visibility descriptions.
- L4 implementation: enable the master oracle path and describe its trace source after the runner and player support it.
- Backend settings or output files: update `experimentConfig.ts`, backend capabilities, topology and `runOutputFiles.ts` from the runner. The [output inventory](../results-and-scoring.md#run-output) is the reference.
- Conditions: update preset values from `capcsp/network/parametric_cell.py`. Keep calibration bands separate from configuration defaults.
- Player rules or content: update `playerBehaviors.ts` and `contentCatalogue.ts` from the pinned SFV code and checked-in catalogues.
- Component ownership: update the diagram's `repository` values and glossary entries.

After text changes, run `npx tsc -b`. After changes to views or configuration generation, also build the page and check the affected settings.
