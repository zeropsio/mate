/** Complete Mate snapshots. Detail identities include the environment and the exact requested scope. */
import type {
  CrewFiles,
  CrewSnapshot,
  DesignList,
  StandUpVerdictReading,
  TerminalSummary,
  VoiceState,
  ZeropsAgentAuthSnapshot,
  ZeropsLifecycle,
  ZeropsMateCopies,
} from "@t3tools/contracts";
import { WS_METHODS } from "@t3tools/contracts";
import type { EnvironmentRpcStreamValue } from "../../rpc/client.ts";
import type { ServerConfigProjection } from "../../state/serverConfigProjection.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";
export interface MateFeedValues {
  readonly mateServerConfig: ServerConfigProjection;
  readonly mateWelcome: import("@t3tools/contracts").ServerLifecycleWelcomePayload;
  readonly mateResourceTelemetry: EnvironmentRpcStreamValue<
    typeof WS_METHODS.subscribeResourceTelemetry
  >;
  readonly mateClientSession: import("@t3tools/contracts").AuthSessionState;
  readonly mateLifecycle: ZeropsLifecycle;
  readonly mateCopies: ZeropsMateCopies;
  readonly mateAgentAuth: ZeropsAgentAuthSnapshot;
  /** zcp's stand-up verdict as the Mate reads it (`subscribeZeropsStandUpVerdict`). */
  readonly mateStandUpVerdict: StandUpVerdictReading;
  /** Voice's key as this person may know it (`subscribeVoice`). */
  readonly mateVoice: VoiceState;
  readonly mateCrew: CrewSnapshot;
  readonly mateCrewFiles: CrewFiles;
  readonly mateTerminal: ReadonlyArray<TerminalSummary>;
  /** The designs in the Mate's working copies (`subscribeDesigns`). */
  readonly mateDesigns: DesignList;
}
type MateFeedFacts = {
  readonly [F in keyof MateFeedValues]: {
    readonly snapshot: MateFeedValues[F];
    readonly observedAtMs: number;
  };
};
export type MateFeedFamily = keyof MateFeedValues;
export interface MateFeedKey<F extends MateFeedFamily = MateFeedFamily> {
  readonly family: F;
  readonly environmentId: string;
  readonly input: Readonly<Record<string, unknown>> | null;
}
export const mateFeedId = (key: MateFeedKey): string =>
  encodeURIComponent(JSON.stringify([key.environmentId, key.input]));
export const mateFeedLink = (key: MateFeedKey) => `mate:${key.family}-${mateFeedId(key)}` as const;
export const mateFeedScope = (key: MateFeedKey) =>
  scopeOf(MATE_FEED_FAMILIES[key.family], `${key.family}-${mateFeedId(key)}`);
declare module "../model.ts" {
  interface FamilyValues extends MateFeedFacts {}
}
const spec = <F extends MateFeedFamily>(
  family: F,
  mode: "realtime" | "sampled" | "once",
): FamilySpec<F> => ({
  family,
  authority: "mate",
  // A feed's retained facts outlive its screen: access loss withholds them, a remount reuses them.
  scope: {
    source: "mate",
    suffix: family,
    leaving: "removed",
    demand: "detail",
    mode,
    released: "kept",
  },
});
export const MATE_FEED_FAMILIES = {
  mateServerConfig: spec("mateServerConfig", "realtime"),
  mateWelcome: spec("mateWelcome", "realtime"),
  mateResourceTelemetry: spec("mateResourceTelemetry", "realtime"),
  mateClientSession: spec("mateClientSession", "realtime"),
  mateLifecycle: spec("mateLifecycle", "realtime"),
  mateCopies: spec("mateCopies", "realtime"),
  mateAgentAuth: spec("mateAgentAuth", "realtime"),
  mateStandUpVerdict: spec("mateStandUpVerdict", "realtime"),
  mateVoice: spec("mateVoice", "realtime"),
  mateCrew: spec("mateCrew", "realtime"),
  // Read when an editor mounts, again after its own write or its reload; no timer reads it beside.
  mateCrewFiles: spec("mateCrewFiles", "once"),
  mateTerminal: spec("mateTerminal", "realtime"),
  mateDesigns: spec("mateDesigns", "realtime"),
};
