import type { MateInterruption } from "@t3tools/contracts";
import { openCodeKeyRefused } from "@t3tools/shared/openCodeKeyProviders";
import { admissionRefusalWords } from "../agentAdmission.ts";
import { projectLimitError } from "../mateLimit.ts";
import type { MateStopStanding } from "./index.ts";
import type { MateStanding } from "./mateStands.ts";

/** What a Mate's row, card, page and projects-screen line say of its computer's stop and start. */
export const MATE_STOP_WORDS: Readonly<Record<MateStopStanding, string>> = {
  stopping: "Stopping…",
  stopped: "Stopped",
  starting: "Starting…",
};

/** A Mate's run that broke off. */
const WORK_STOPPED = "Work stopped";

/** A named window as a person says it: "7-day" is "weekly"; a stand-in that names none is null. */
function windowWords(window: string | null | undefined): string | null {
  if (window == null) return null;
  if (/^7-day\b/i.test(window)) return window.replace(/^7-day/i, "weekly");
  return /^\d+-(?:hour|day)\b/i.test(window) ? window : null;
}

/** Whose limit, and which: "the Claude limit", "Claude's weekly limit", "the coding agent's limit". */
export function limitName(provider: string, window: string | null | undefined): string {
  const named = windowWords(window);
  if (provider === "coding agent")
    return named === null ? "the coding agent's limit" : `the coding agent's ${named} limit`;
  return named === null ? `the ${provider} limit` : `${provider}'s ${named} limit`;
}

/** A Mate at its coding agent's limit, and when it can go on where that is known. */
export function usageLimitWords(
  provider: string,
  reset?: string,
  mateName = "The Mate",
  window?: string | null,
): string {
  const name = limitName(provider, window);
  return reset === undefined
    ? `${mateName} hit ${name}.`
    : `${mateName} hit ${name} — can continue at ${reset}.`;
}

/** Expected refusals have one voice in conversation and failure detail. */
export function mateFailureWords(
  error: string,
  driver?: string | null,
  mateName = "The Mate",
): string {
  const limit = projectLimitError(error);
  if (limit !== null) return usageLimitWords(limit.provider, undefined, mateName);
  const refusal = admissionRefusalWords(error, driver);
  return refusal === null ? error : `${refusal}.`;
}

/** A provider refusing a run because the organization's budget with it is spent. */
export function mateOutOfCredit(error: string | undefined): boolean {
  return error !== undefined && /^Payment Required: You have exhausted your budget\b/i.test(error);
}

/**
 * Whether a run ended because its agent takes no turn at all: signed out, its API key
 * refused, its budget spent. The Mate did nothing wrong and could do nothing about it, so no surface
 * asks it to fix it: the ask would be a turn refused the same way.
 */
export function mateTurnRefused(error: string | undefined): boolean {
  return (
    error !== undefined &&
    (mateOutOfCredit(error) ||
      openCodeKeyRefused(error) !== undefined ||
      admissionRefusalWords(error) !== null)
  );
}

/** A run that broke off: its error's first line where one was told, the restart that cut it where one did. */
export interface MateStoppedRun {
  readonly errorLine?: string | undefined;
  readonly interruption?: MateInterruption | null | undefined;
}

/**
 * Why a Mate's run broke off, as its menu row and its card both say it: the restart that cut it, a
 * refusal in its own words, never a provider's raw error, which only its conversation and its page
 * show.
 */
export function mateStoppedReason(
  { errorLine: error, interruption }: MateStoppedRun,
  mateName: string,
): {
  readonly kind: "work-stopped" | "out-of-credit" | "key-refused" | "own-key-refused";
  readonly words: string;
} {
  if (interruption != null) {
    return { kind: "work-stopped", words: mateRestartWords(mateName, interruption) };
  }
  if (error === undefined) return { kind: "work-stopped", words: "No reason reported" };
  if (mateOutOfCredit(error)) return { kind: "out-of-credit", words: "out of credit" };
  const refused = openCodeKeyRefused(error);
  if (refused !== undefined)
    return {
      kind: refused.whose === "mate" ? "own-key-refused" : "key-refused",
      words: "API key refused",
    };
  const signedOut = admissionRefusalWords(error);
  if (signedOut !== null) return { kind: "work-stopped", words: signedOut };
  const words = mateFailureWords(error, undefined, mateName);
  return {
    kind: "work-stopped",
    words: words === error ? "its conversation holds the error" : words,
  };
}

/** What brings a Mate whose run broke off back to work. */
export function mateStoppedPress(
  run: MateStoppedRun,
  mateName: string,
): "agent-settings" | "continue" | "try-again" {
  if (mateStoppedReason(run, mateName).kind !== "work-stopped") return "agent-settings";
  const { interruption } = run;
  return interruption == null ? "try-again" : "continue";
}

/** A Mate whose run broke off, in the one line its menu row and its card share. */
export function mateStoppedLine(run: MateStoppedRun, mateName: string): string {
  return `${WORK_STOPPED} · ${mateStoppedReason(run, mateName).words}`;
}

/** The same where nothing beside it names the Mate (a Needs you row): "<Mate> stopped · why". */
export function mateStoppedNamed(run: MateStoppedRun, mateName: string): string {
  return `${mateName} stopped · ${mateStoppedReason(run, mateName).words}`;
}

/**
 * A Mate whose computer stopped or restarted under its turn, and when, where that is known and the
 * surface hands in its clock.
 */
export function mateRestartWords(
  name: string,
  interruption: MateInterruption,
  past?: (iso: string) => string,
): string {
  const verb = interruption.restart.cause === "stopped" ? "stopped" : "restarted";
  return interruption.restart.at === null || past === undefined
    ? `${name} ${verb}`
    : `${name} ${verb} at ${past(interruption.restart.at)}`;
}

export interface MateChip {
  readonly label: string;
  readonly tone: "neutral" | "info" | "success" | "warning" | "danger";
  readonly kind?:
    | ReturnType<typeof mateStoppedReason>["kind"]
    | "stopped"
    | "not-answering"
    | "no-container"
    | "moved-away"
    | "zerops-key-refused"
    | "sign-in"
    | "restart"
    | undefined;
  readonly detail?: string | undefined;
  readonly reportedError?: string | undefined;
  readonly cannotWork?: boolean;
}

export function mateComingChip(stopped: boolean, line: string | undefined): MateChip {
  return stopped
    ? { label: "Setup stopped", tone: "danger", cannotWork: true, detail: line }
    : { label: "Being made…", tone: "info" };
}

/** A repair can still be needed while the Mate works or waits for an answer. */
export function mateStateChip(
  standing:
    | Pick<MateStanding, "word" | "turn" | "label" | "line" | "tone" | "failedRun" | "beside">
    | undefined,
  name: string,
  operation?: { readonly kind: string; readonly text?: string },
): MateChip {
  if (!standing) return { label: "Reading", tone: "neutral" };
  const { word, label, tone, line, failedRun, beside } = standing;
  const stopped =
    word === "work_stopped" && failedRun ? mateStoppedReason(failedRun, name) : undefined;
  // An automated Mate has no hand-over: stopped, its Start tries the key again.
  const key =
    (word === "key_refused" || word === "stopped") &&
    beside.keyRefused &&
    !(word === "stopped" && beside.automated);
  const update = beside.failedUpdate;
  const repair = (): MateChip["kind"] => {
    if (key) return "zerops-key-refused";
    switch (word) {
      case "moved_away":
        return "moved-away";
      case "stopped":
        return "stopped";
      case "no_computer":
        return "no-container";
      case "computer_failed":
      case "not_answering":
        return "not-answering";
      case "signed_out":
        return "sign-in";
      case "work_stopped":
        return stopped?.kind;
      case "free":
      case "working":
      case "needs_you":
      case "waits_on":
        if (beside.noAgent) return "sign-in";
        if (update || operation?.kind === "restart-failed") return "restart";
    }
    return undefined;
  };
  const kind = repair();
  const cannotWork =
    !!stopped ||
    word === "paused" ||
    word === "key_refused" ||
    word === "signed_out" ||
    word === "making_stopped" ||
    (kind !== undefined && kind !== "restart");
  const detail =
    [
      stopped?.words ??
        (kind === "sign-in" && word !== "signed_out"
          ? "No agent is signed in."
          : cannotWork || word === "needs_update"
            ? line
            : undefined),
      operation?.text && beside.actor
        ? `${operation.text} (Requested by ${beside.actor})`
        : operation?.text,
      update === true ? "Update failed." : update ? `Update to ${update} failed.` : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  return { label, tone, kind, cannotWork, detail, reportedError: failedRun?.errorLine };
}
