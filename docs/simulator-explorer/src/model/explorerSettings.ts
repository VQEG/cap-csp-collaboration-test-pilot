import type { ContentCatalogueId, ContentEncoder, ContentSegmentDurationS } from "@/data/contentCatalogue";
import { CORE6_CONDITION_IDS, resolveParametricCellValues, type ParametricCellValues } from "@/data/parametricCells";
import { PLAYER_BEHAVIORS, type BehaviorMixId, type BehaviorParameterValues, type PlayerBehavior } from "@/data/playerBehaviors";

// Settings chosen in the control panel and the experiment design card. They
// are mirrored in the URL hash, so a link reproduces a view.

export type ImplementationState = "design" | "master";
export type SignalingLevel = "L0" | "L1" | "L2" | "L3" | "L4";
export type NetworkBackendKind = "transport_fikore" | "constant_rate" | "mock";
export type TcpConnectionMode = "persistent" | "fresh" | "multiplexed";
export const TCP_CONNECTION_MODES: TcpConnectionMode[] = ["persistent", "fresh", "multiplexed"];
export type ConfigOutputKind = "run" | "grid";
export type SwipeModelKind = "seeded" | "sequence";
export type GridSweepMode = "conditions" | "load_sweep";
/** `csp_controller` of the run config; "none" writes null. */
export type CspControllerKind = "none" | "dummy" | "buffer_aware_priority";
export const CSP_CONTROLLER_KINDS: CspControllerKind[] = ["none", "dummy", "buffer_aware_priority"];

/** `csp_controller_settings` of the buffer-aware priority controller (capcsp/collaboration/buffer_aware_priority_controller.py). */
export interface BufferAwarePrioritySettings {
  control_interval_s: number;
  low_buffer_threshold_s: number;
  high_buffer_threshold_s: number;
  needs_data_priority_factor: number;
  stationary_priority_factor: number;
  min_hold_s: number;
}

/** The defaults of `BufferAwarePriorityControllerSettings`. */
export const DEFAULT_BUFFER_AWARE_PRIORITY_SETTINGS: BufferAwarePrioritySettings = {
  control_interval_s: 1,
  low_buffer_threshold_s: 5,
  high_buffer_threshold_s: 7.5,
  needs_data_priority_factor: 8,
  stationary_priority_factor: 0.75,
  min_hold_s: 2,
};

/** The checks of `BufferAwarePriorityControllerSettings.from_dict`, so the explorer does not copy a config that `capcsp run` rejects. */
export function bufferAwarePrioritySettingsError(settings: BufferAwarePrioritySettings): string | null {
  if (!Object.values(settings).every(Number.isFinite)) return "Controller settings must be finite numbers.";
  if (settings.control_interval_s <= 0) return "The controller interval must be positive.";
  if (settings.low_buffer_threshold_s < 0 || settings.low_buffer_threshold_s > settings.high_buffer_threshold_s) {
    return "The low buffer threshold must be between 0 and the high buffer threshold.";
  }
  if (settings.needs_data_priority_factor <= 0 || settings.stationary_priority_factor <= 0) return "The priority factors must be positive.";
  if (settings.min_hold_s < 0) return "The minimum hold must not be negative.";
  return null;
}

export const VIDEO_UE_COUNT_CHOICES = [1, 2, 3, 4, 6, 8];

export interface GridAxes {
  conditionIds: string[];
  signalingLevels: SignalingLevel[];
  ueCounts: number[];
  behaviorMixes: BehaviorMixId[];
  /** Encoders of the per-title catalogues on the content_catalogues axis; empty means the run's encoder. */
  contentEncoders: ContentEncoder[];
  /** Segment durations of the per-title catalogues on the content_catalogues axis; empty means the run's duration. */
  contentSegmentDurationsS: ContentSegmentDurationS[];
  replications: number;
}

export interface ExplorerSettings {
  implementationState: ImplementationState;
  signalingLevel: SignalingLevel;
  networkBackend: NetworkBackendKind;
  /** FikoRE condition; only used with the transport_fikore backend. */
  conditionId: string;
  /** Content catalogue used by the sessions. */
  contentId: ContentCatalogueId;
  /** Encoder of the per-title catalogue; only used with contentId aomctc_per_title. */
  contentEncoder: ContentEncoder;
  /** Segment duration of the per-title catalogue; only used with contentId aomctc_per_title. */
  contentSegmentDurationS: ContentSegmentDurationS;
  /** `downlink_rate_mbps` of the constant_rate backend, the same for every UE. */
  constantRateDownlinkMbps: string;
  /** Behaviour pattern over the UEs of the run, and of the cell shown in grid mode. */
  behaviorMix: BehaviorMixId;
  videoUeCount: number;
  behaviorParameters: Record<PlayerBehavior, BehaviorParameterValues>;
  swipeModel: SwipeModelKind;
  /** Range of the seeded model's time between swipes, in seconds. */
  watchDurationRangeS: [number, number];
  /** Session-relative swipe times of the sequence model, comma-separated. */
  swipeTimesS: string;
  /** Changed parametric cell parameters for M01–M11 and CUSTOM. */
  parametricOverrides: Record<string, Partial<ParametricCellValues>>;
  configOutputKind: ConfigOutputKind;
  /** Grid condition source: explicit list of conditions or a load_rho sweep over the current parametric cell. */
  gridSweepMode: GridSweepMode;
  /** Comma-separated load_rho values used when gridSweepMode === "load_sweep". */
  loadSweepValues: string;
  gridAxes: GridAxes;
  acksOverFikoreUplink: boolean;
  tcpConnectionMode: TcpConnectionMode;
  /** Empty string means no plan rate in the config. */
  planDownlinkMbps: string;
  /** Controller at L3 and above. */
  cspController: CspControllerKind;
  /** Settings of the buffer-aware priority controller. */
  cspControllerSettings: BufferAwarePrioritySettings;
}

export const DEFAULT_EXPLORER_SETTINGS: ExplorerSettings = {
  implementationState: "master",
  signalingLevel: "L2",
  networkBackend: "transport_fikore",
  conditionId: "M04",
  contentId: "portrait_hd_90s",
  contentEncoder: "svtav1",
  contentSegmentDurationS: 2,
  constantRateDownlinkMbps: "1",
  behaviorMix: "b1",
  videoUeCount: 1,
  behaviorParameters: { simple: { ...PLAYER_BEHAVIORS.simple.defaults }, preload: { ...PLAYER_BEHAVIORS.preload.defaults } },
  swipeModel: "seeded",
  watchDurationRangeS: [2, 16],
  swipeTimesS: "4, 10",
  parametricOverrides: {},
  configOutputKind: "run",
  gridSweepMode: "conditions",
  loadSweepValues: "0, 0.25, 0.5, 0.75, 1.0",
  gridAxes: { conditionIds: [...CORE6_CONDITION_IDS], signalingLevels: ["L0"], ueCounts: [1], behaviorMixes: ["b1", "b2"], contentEncoders: [], contentSegmentDurationsS: [], replications: 5 },
  acksOverFikoreUplink: true,
  tcpConnectionMode: "persistent",
  planDownlinkMbps: "",
  cspController: "buffer_aware_priority",
  cspControllerSettings: { ...DEFAULT_BUFFER_AWARE_PRIORITY_SETTINGS },
};

export function signalingLevelNumber(level: SignalingLevel): number {
  return Number(level.slice(1));
}

export const NETWORK_BACKEND_KINDS: NetworkBackendKind[] = ["transport_fikore", "constant_rate", "mock"];

export function usesFikoreBackend(settings: ExplorerSettings): boolean {
  return settings.networkBackend === "transport_fikore";
}

export function usesConstantRateBackend(settings: ExplorerSettings): boolean {
  return settings.networkBackend === "constant_rate";
}

/**
 * The plan rate in Mbps that the run provides to the player from L1, or null when there is none.
 * An explicit `plan_downlink_mbps_by_ue` wins. Without it, a `transport_fikore` run whose current
 * parametric condition sets `study_dl_rmax_mbps` uses that static cap as the plan rate
 * (`derive_plan_downlink_mbps` in `capcsp/runner/run.py`).
 */
export function effectivePlanDownlinkMbps(settings: ExplorerSettings): number | null {
  if (settings.planDownlinkMbps !== "") {
    const explicit = Number(settings.planDownlinkMbps);
    return Number.isFinite(explicit) && explicit > 0 ? explicit : null;
  }
  if (!usesFikoreBackend(settings)) return null;
  const cap = resolveParametricCellValues(settings.conditionId, settings.parametricOverrides[settings.conditionId]).study_dl_rmax_mbps;
  return cap !== null && cap > 0 ? cap : null;
}

/** Whether the config states or implies a plan rate (explicit, or derived from a static study-UE cap). */
export function hasPlanRate(settings: ExplorerSettings): boolean {
  return effectivePlanDownlinkMbps(settings) !== null;
}

/** Only transport_fikore has a CSP telemetry source; mock and constant_rate write no telemetry. */
export function backendHasCspTelemetrySource(settings: ExplorerSettings): boolean {
  return usesFikoreBackend(settings);
}

/** The constant_rate per-UE rate in Mbps; falls back to the default when the input is empty or not positive. */
export function constantRateDownlinkMbps(settings: ExplorerSettings): number {
  const rate = Number(settings.constantRateDownlinkMbps);
  return settings.constantRateDownlinkMbps !== "" && Number.isFinite(rate) && rate > 0 ? rate : Number(DEFAULT_EXPLORER_SETTINGS.constantRateDownlinkMbps);
}

/** `synthetic_delay_ms` and `cancellation_tail_bytes` as in configs/experiments/b1-b2-two-ue-constant-rate.json. */
export const CONSTANT_RATE_SYNTHETIC_DELAY_MS = 25;
export const CONSTANT_RATE_CANCELLATION_TAIL_BYTES = 0;

/** Backends that get FikoreControlAdapter, so `set_ue_control` would reach them. mock gets NoOpControlAdapter. */
export function backendAcceptsUeControl(settings: ExplorerSettings): boolean {
  return settings.networkBackend === "transport_fikore" || settings.networkBackend === "constant_rate";
}
