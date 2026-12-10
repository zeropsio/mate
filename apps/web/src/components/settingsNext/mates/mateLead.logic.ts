import {
  operationFailureWords,
  type HqOperationStanding,
  type MateProjectChange,
  type MateRestartTarget,
  type MateUpdateState,
} from "@t3tools/client-runtime/data";
import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";

export type MateLeadLink = "ready" | "waiting" | "stopped" | "away";
type UpdatePress = "check" | "update" | "retry-check" | "retry-update";

export interface MateVersionStanding {
  readonly line?: string | undefined;
  readonly tone?: "update" | "failed" | "muted";
  readonly dot?: boolean;
  readonly press?: UpdatePress | undefined;
  readonly busy?: boolean;
}

export interface MateVersionRow extends MateVersionStanding {
  readonly title: string;
  readonly disabled?: boolean;
  readonly compact?: boolean | undefined;
}

/** A start or a restart HQ ran failed, by HQ's own words for why. */
export interface MatePowerFailure {
  readonly verb: "start" | "restart";
  readonly reason: string;
}

export function matePowerFailure(
  change: MateProjectChange | undefined,
  restart: HqOperationStanding | undefined,
): MatePowerFailure | undefined {
  if (change?.kind === "mate_start" && change.standing.kind === "failed") {
    return { verb: "start", reason: operationFailureWords(change.standing.failure) };
  }
  if (restart?.kind === "failed") {
    return { verb: "restart", reason: operationFailureWords(restart.failure) };
  }
  return undefined;
}

export function mateUpdateOffer(answer: ExecutionEnvironmentUpdate | null | undefined) {
  const mate = answer?.available === true ? answer.latest : null;
  const zcp = answer?.zcp?.behind === true && answer.zcp.latest !== "" ? answer.zcp.latest : null;
  if (mate === null && zcp === null && answer?.restart?.needed !== true) return null;
  const name = [mate, zcp === null ? null : `Zerops Control Plane ${zcp}`]
    .filter((version) => version !== null)
    .join(" and ");
  const restart: MateRestartTarget | undefined =
    answer?.restart?.needed === true
      ? { ...(mate === null ? {} : { mate }), ...(zcp === null ? {} : { zcp }) }
      : undefined;
  return { mate, restart, name: name || "Mate", available: name === "" ? "" : `${name} available` };
}

/** The updater phases this row reads (status protocols 1 and 2); any other is shown as named. */
const KNOWN_PHASES: ReadonlySet<string> = new Set([
  "idle",
  "postponed",
  "updating",
  "staging",
  "draining",
  "switching",
  "verifying",
  "updated",
  "failed",
]);

export function mateUpdateRunning(answer: ExecutionEnvironmentUpdate | null | undefined): boolean {
  const phase = answer?.automatic?.phase;
  return (
    phase === "updating" ||
    phase === "staging" ||
    phase === "draining" ||
    phase === "switching" ||
    phase === "verifying"
  );
}

/** The update slot follows the Mate's own availability and the operation receipt. */
export function mateVersionStanding({
  state,
  answer,
  justChecked,
  justUpdated,
}: {
  readonly state: MateUpdateState;
  readonly answer: ExecutionEnvironmentUpdate | null | undefined;
  readonly justChecked: boolean;
  readonly justUpdated: boolean;
}): MateVersionStanding {
  const reportedOffer = mateUpdateOffer(answer);
  // The return of the new boot settles the receipt before the release reading can catch up.
  const tookReportedOffer =
    state.phase === "updated" &&
    reportedOffer !== null &&
    reportedOffer.mate === state.to &&
    reportedOffer.restart?.zcp === state.zcp;
  const offer = tookReportedOffer ? null : reportedOffer;
  if (state.phase === "failed") {
    if (state.action === "check") {
      return {
        line: `Couldn't check: ${state.message}`,
        tone: "failed",
        dot: true,
        press: "retry-check",
      };
    }
    return {
      line: [`Update failed: ${state.message}`, offer?.available].filter(Boolean).join(" · "),
      tone: "failed",
      dot: true,
      press: "retry-update",
    };
  }
  if (state.phase === "updating" || mateUpdateRunning(answer)) {
    const target = state.phase === "updating" ? state.to : offer?.name;
    return {
      line: target === undefined ? "Updating…" : `Updating to ${target}…`,
      press: "update",
      busy: true,
    };
  }
  if (state.phase === "checking" && (justChecked || offer === null)) {
    return { line: "Checking for updates…", press: "check", busy: true };
  }
  const automatic = answer?.automatic;
  // zcp's in-place updater (status protocol 2) rolled a version back, or cannot update at all: zcp
  // never offers a rolled-back version again, and a broken updater needs a person, so neither
  // has a retry; a phase this Mate does not know is shown as zcp names it.
  if (automatic !== undefined && state.phase !== "checking") {
    if (automatic.phase === "rolled-back")
      return {
        line: `Update to ${automatic.failedVersion ?? "a new version"} rolled back`,
        tone: "failed",
        dot: true,
        press: "check",
      };
    if (automatic.phase === "broken")
      return { line: "Updates are broken here: ask Zerops", tone: "failed", dot: true };
    if (!KNOWN_PHASES.has(automatic.phase))
      return { line: `Updater: ${automatic.phase}`, tone: "muted", press: "check" };
  }
  if (automatic?.phase === "failed" && offer !== null && state.phase !== "checking") {
    return {
      line: ["Update failed", offer.available].filter(Boolean).join(" · "),
      tone: "failed",
      dot: true,
      press: "retry-update",
    };
  }
  if (offer !== null) {
    return {
      line: offer.available
        ? `${offer.available}${offer.restart === undefined ? "" : " · needs a restart"}`
        : "An update needs a restart",
      tone: "update",
      press: "update",
      busy: state.phase === "checking",
    };
  }
  return {
    line: justUpdated
      ? "Up to date · just updated"
      : state.phase === "already-current" || (answer != null && answer.latest !== "")
        ? justChecked
          ? "Up to date · just checked"
          : "Up to date"
        : undefined,
    press: "check",
  };
}

export function mateVersionRow({
  version,
  link,
  standing,
  last,
  failure,
  recoveryReason,
  mayUpdate,
  compact,
}: {
  /** The version its page reads (`matePage`). */
  readonly version?: string | undefined;
  readonly link: MateLeadLink;
  readonly standing: MateVersionStanding;
  readonly last?: MateVersionStanding | undefined;
  readonly failure?: MatePowerFailure | undefined;
  readonly recoveryReason?: string | undefined;
  readonly mayUpdate: boolean;
  readonly compact?: boolean | undefined;
}): MateVersionRow {
  const title = version ? `Mate ${version}` : "Mate";
  if (recoveryReason !== undefined) return { title, line: recoveryReason, tone: "failed" };
  if (compact) return { title, compact };
  const working = standing.busy === true && standing.press === "update";
  const disabled = (link !== "ready" && !working) || failure !== undefined;
  const visible = disabled ? { line: last?.line, press: last?.press ?? "check" } : standing;
  return {
    ...visible,
    title,
    ...(mayUpdate ? {} : { press: undefined }),
    ...(disabled && { disabled, tone: "muted" }),
    // The dot stands where the head's word carries none: "● Restart failed" has it, while a
    // failed start leaves the head at "○ Stopped".
    ...(failure &&
      (failure.verb === "start"
        ? { line: `Start failed: ${failure.reason}`, tone: "failed", dot: true }
        : { line: failure.reason, tone: "failed", dot: false })),
  };
}
