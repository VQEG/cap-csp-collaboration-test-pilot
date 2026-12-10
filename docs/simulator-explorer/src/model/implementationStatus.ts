import { SIGNALING_LEVELS } from "@/data/signalingLevels";
import { backendHasCspTelemetrySource, hasPlanRate, signalingLevelNumber, usesConstantRateBackend, usesFikoreBackend, type ExplorerSettings } from "@/model/explorerSettings";

// Banner text: what the chosen level does in the chosen state, in plain words.

export type ImplementationStatusKind = "ok" | "partial" | "none";

export interface ImplementationStatus {
  kind: ImplementationStatusKind;
  title: string;
  /** Text in `backticks` is rendered as code. */
  explanation: string;
}

const BUFFER_AWARE_CONTROLLER = "The buffer-aware priority controller (`docs/signaling.md`) sets priority from CAP demand every `control_interval_s`. It uses hysteresis and a minimum hold. Startup and stalls bypass the hold at the next evaluation. It leaves rate caps unchanged.";

export function describeImplementationStatus(settings: ExplorerSettings): ImplementationStatus {
  const level = signalingLevelNumber(settings.signalingLevel);
  const hasTelemetrySource = backendHasCspTelemetrySource(settings);
  const constantRate = usesConstantRateBackend(settings);
  // An explicit plan rate, or the static `study_dl_rmax_mbps` cap of the current condition on FikoRE.
  const planRateConfigured = hasPlanRate(settings);
  const planFromStaticCap = planRateConfigured && settings.planDownlinkMbps === "" && usesFikoreBackend(settings);

  if (settings.implementationState === "design") {
    if (level === 3 && constantRate)
      return {
        kind: "partial",
        title: "Specified in parts",
        explanation: `A controller can change how the network serves a UE with \`set_ue_control\`. On \`ConstantRateBackend\`, \`rmax_mbps\` caps the UE's rate from the next step, and \`priority\` is recorded. ${BUFFER_AWARE_CONTROLLER}`,
      };
    if (level === 3)
      return {
        kind: "partial",
        title: "Specified in parts",
        explanation: `A controller can change how the network serves a UE with \`set_ue_control\`. FikoRE takes a scheduling priority and a rate cap (\`rmax_mbps\`). ${BUFFER_AWARE_CONTROLLER}`,
      };
    if (level === 4)
      return {
        kind: "partial",
        title: "Specified in parts",
        explanation:
          "The proposed single-UE oracle trace comes from an offline full-buffer FikoRE run with the same seeds. With several UEs, each run states whether the trace is fixed in advance or depends on the players' demand.",
      };
    return { kind: "ok", title: "Specified", explanation: SIGNALING_LEVELS[settings.signalingLevel].description };
  }

  // master
  if (level === 0)
    return {
      kind: "ok",
      title: "Implemented",
      explanation:
        "The player gets no network information and estimates throughput from its own downloads. The harness still logs network telemetry and player reports to `shared-state.jsonl`.",
    };
  if (level === 1) {
    if (!planRateConfigured)
      return {
        kind: "partial",
        title: "Implemented, needs a plan rate",
        explanation:
          "The player gets the plan rate from `plan_downlink_mbps_by_ue` in the config, or, on FikoRE, from the static cap `parametric_cell.study_dl_rmax_mbps` of the condition. Neither is set yet, so B1 and B2 behave as at L0.",
      };
    return {
      kind: "ok",
      title: "Implemented",
      explanation: `At the start of the run, the player gets its plan rate (\`plan_downlink_mbps\`)${
        planFromStaticCap ? " from the static cap `study_dl_rmax_mbps` of the condition, as no explicit plan rate is set" : " from the config"
      }. This works with every backend. B1 and B2 limit their throughput estimate with \`plan_downlink_mbps * planSafetyFactor\`. They fall back to the lowest representation when none fits.`,
    };
  }
  if (level === 2) {
    if (!hasTelemetrySource)
      return {
        kind: "partial",
        title: `Live fields empty on ${settings.networkBackend}`,
        explanation:
          "The player gets the plan rate, if one is set; B1 and B2 cap their selected ABR bitrate with it, as at L1. Live network measurements come only from the FikoRE backend.",
      };
    return {
      kind: "ok",
      title: "Implemented",
      explanation:
        "Every second (`csp_telemetry_interval_s`), the player gets live measurements from FikoRE: achieved throughput, RTT and loss, plus the plan rate. B1 and B2 cap their selected ABR bitrate with the plan rate, if one is set, as at L1. The live measurements are recorded and delivered, but they do not change the rule selection yet.",
    };
  }
  if (level === 3) {
    const reports =
      "The player reports startup and stall state, buffer level, open requests, outstanding bytes, prefetched seconds of later videos, current video and swipe rate.";
    if (settings.cspController === "none")
      return {
        kind: "partial",
        title: "Player reports only",
        explanation: `${reports} To have a controller read these reports, set \`csp_controller\` to \`"buffer_aware_priority"\` or \`"dummy"\`.`,
      };
    if (settings.cspController === "dummy")
      return {
        kind: "partial",
        title: "Implemented as a dry run",
        explanation: `${reports} \`DummyCSPController\` reads these reports. When a player stalls, it proposes to double that UE's priority and logs the proposal to \`csp-control.jsonl\` without applying it.`,
      };
    if (settings.networkBackend === "mock")
      return {
        kind: "partial",
        title: "Implemented, no effect on mock",
        explanation: `${reports} ${BUFFER_AWARE_CONTROLLER} The mock backend gets \`NoOpControlAdapter\`, so the decisions are only logged to \`csp-control.jsonl\`.`,
      };
    if (constantRate)
      return {
        kind: "partial",
        title: "Implemented, no effect on constant rate",
        explanation: `${reports} ${BUFFER_AWARE_CONTROLLER} The constant_rate backend records \`priority\` without effect, since every UE has its own rate.`,
      };
    return {
      kind: "ok",
      title: "Implemented",
      explanation: `${reports} ${BUFFER_AWARE_CONTROLLER} FikoRE applies priority in its PF scheduler. This can reduce the background UEs' share; \`background-telemetry.jsonl\` and \`cell-kpis.csv\` show what they lose.`,
    };
  }
  return {
    kind: "none",
    title: "Not implemented",
    explanation: "L4 runs like L3. The trace of future capacity is not built yet.",
  };
}
