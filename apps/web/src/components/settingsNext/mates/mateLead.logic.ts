import {
  operationFailureWords,
  type HqOperationStanding,
  type MateProjectChange,
  type MateRestartTarget,
  type MateUpdateState,
} from "@t3tools/client-runtime/data";
import type { ZeropsServiceUsage } from "@t3tools/client-runtime/zerops/topology";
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

export function mateUpdateRunning(answer: ExecutionEnvironmentUpdate | null | undefined): boolean {
  const phase = answer?.automatic?.phase;
  return (
    phase === "staging" || phase === "draining" || phase === "switching" || phase === "verifying"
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
  if (answer?.automatic?.phase === "failed" && offer !== null && state.phase !== "checking") {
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
  serverVersion,
  hqVersion,
  link,
  standing,
  last,
  failure,
  recoveryReason,
  mayUpdate,
  compact,
}: {
  readonly serverVersion?: string | undefined;
  readonly hqVersion?: string | undefined;
  readonly link: MateLeadLink;
  readonly standing: MateVersionStanding;
  readonly last?: MateVersionStanding | undefined;
  readonly failure?: MatePowerFailure | undefined;
  readonly recoveryReason?: string | undefined;
  readonly mayUpdate: boolean;
  readonly compact?: boolean | undefined;
}): MateVersionRow {
  const version = serverVersion || hqVersion;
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

export type MateComputerReading =
  | { readonly kind: "live" | "last"; readonly usage: ZeropsServiceUsage }
  | { readonly kind: "waiting" | "off" | "unread" | "failed" };

export function mateComputerReading({
  link,
  usage,
  last,
  failed,
}: {
  readonly link: MateLeadLink;
  readonly usage?: ZeropsServiceUsage | undefined;
  readonly last?: ZeropsServiceUsage | undefined;
  readonly failed: boolean;
}): MateComputerReading {
  if (link === "ready") {
    if (usage !== undefined) return { kind: "live", usage };
    return failed ? { kind: "failed" } : { kind: "waiting" };
  }
  if (last !== undefined) return { kind: "last", usage: last };
  if (link === "stopped") return { kind: "off" };
  if (link === "away") return { kind: "unread" };
  return { kind: "waiting" };
}

export function computerMeter(pair: ZeropsServiceUsage["cores"]) {
  const fraction = pair.limit > 0 ? pair.used / pair.limit : 0;
  const tone = fraction >= 1 ? "danger" : fraction >= 0.85 ? "warning" : "neutral";
  return {
    used: String(Number(pair.used.toFixed(2))),
    limit: String(pair.limit),
    fraction,
    tone,
  } as const;
}
