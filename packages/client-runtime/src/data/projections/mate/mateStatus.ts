/**
 * A Mate's status and its words: the one place that says what state a Mate is in and in which
 * words. The left menu's row and dot, the projects screen's next step, the Mates list, the Mate's
 * page and its chat's run line read these answers; none of them words a Mate's state again.
 *
 * Times stay in the reader's own format: a surface hands in its clock (`MateStatusClock`), and
 * these words place what it says.
 */
import type { MateInterruption } from "@t3tools/contracts";
import type { HqCurrentWork } from "@t3tools/shared/hqStream";
import { asksPerson } from "@t3tools/shared/threadStatus";

import type { ZeropsAgentActivity } from "./agentActivity.ts";
import { admissionRefusalWords } from "../agentAdmission.ts";
import { projectLimitError } from "../mateLimit.ts";
import type { AgentAdmissionAttention } from "../../../zerops/agentAdmissionAttention.ts";
import type { currentWorkLine } from "../../../zerops/mateLine.ts";
import { mateStartQuestion } from "../../../zerops/mateNextStep.ts";
import { mateNoAgentSignedIn, type MateSignInStanding } from "../../../zerops/mateSignIn.ts";
import type { MateStopStanding } from "./index.ts";
import {
  DROPPED_WORD,
  NEEDS_YOU_WORD,
  showsWorkNumber,
  type WorkStop,
} from "../../../zerops/phaseWords.ts";
import { statusLabel } from "../../../zerops/statusWords.ts";

/** How the reader's settings say a time; the surface that knows its format hands it in. */
export interface MateStatusClock {
  /** A time still to come: when a limit lifts. */
  readonly upcoming: (iso: string) => string;
  /** A time gone, with its day where that is not today: when the Mate restarted. */
  readonly past: (iso: string) => string;
}

/** What a Mate's row, card, page and projects-screen line say of its computer's stop and start. */
export const MATE_STOP_WORDS: Readonly<Record<MateStopStanding, string>> = {
  stopping: "Stopping…",
  stopped: "Stopped",
  starting: "Starting…",
};

/** A Mate's run that broke off, or its Work that HQ reports failed. */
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
  return admissionRefusalWords(error, driver, mateName) ?? error;
}

/** A provider refusing a run because the organization's budget with it is spent. */
export function mateOutOfCredit(error: string | undefined): boolean {
  return error !== undefined && /^Payment Required: You have exhausted your budget\b/i.test(error);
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
function mateStoppedReason({ errorLine: error, interruption }: MateStoppedRun, mateName: string) {
  if (interruption != null) return mateRestartWords(mateName, interruption);
  if (error === undefined) return "No reason reported";
  if (mateOutOfCredit(error)) return "out of credit";
  const words = mateFailureWords(error, undefined, mateName);
  return words === error ? "its conversation holds the error" : words;
}

/** A Mate whose run broke off, in the one line its menu row and its card share. */
export function mateStoppedLine(run: MateStoppedRun, mateName: string): string {
  return `${WORK_STOPPED} · ${mateStoppedReason(run, mateName)}`;
}

/**
 * A Mate whose computer stopped or restarted under its turn, and when, where that is known and the
 * surface hands in its clock.
 */
export function mateRestartWords(
  name: string,
  interruption: MateInterruption,
  past?: MateStatusClock["past"],
): string {
  const verb = interruption.restart.cause === "stopped" ? "stopped" : "restarted";
  return interruption.restart.at === null || past === undefined
    ? `${name} ${verb}`
    : `${name} ${verb} at ${past(interruption.restart.at)}`;
}

type SignInStatus = Pick<
  AgentAdmissionAttention,
  "key" | "severity" | "text" | "summary" | "actionLabel"
>;

export type MateStatus = {
  readonly admission?: SignInStatus;
  readonly severity: "attention" | "danger";
  readonly until?: string | undefined;
  readonly provider?: string | undefined;
} & (
  | { readonly kind: "limit" | "sign-in" | "broken" }
  /** It waits on the person's answer: a question or an approval, or a key it asked for. */
  | { readonly kind: "answer"; readonly key?: true; readonly start?: true }
  | { readonly kind: "interrupted"; readonly interruption: MateInterruption }
);

/**
 * What of a Mate's activity asks for someone: the menu's dot and the projects screen's next step
 * read it. A reset never proves a resume.
 */
export function mateStatusOf(
  activity: ZeropsAgentActivity | undefined,
  admission?: SignInStatus | null,
): MateStatus | null {
  if (activity?.remembered === true) return null;
  if (activity?.limit?.kind === "limited") {
    return {
      kind: "limit",
      severity: "attention",
      until: activity.limit.resetsAt ?? undefined,
      provider: activity.limit.provider,
    };
  }
  if (
    admission !== undefined &&
    admission !== null &&
    (activity === undefined || activity.kind === "idle" || activity.kind === "failed")
  ) {
    return { kind: "sign-in", severity: admission.severity, admission };
  }

  if (activity !== undefined && asksPerson(activity.kind)) {
    return {
      kind: "answer",
      severity: "attention",
      ...(activity.kind === "input" && activity.asksFor === "key" ? { key: true as const } : {}),
      ...(activity.kind === "input" && activity.asksFor === "start"
        ? { start: true as const }
        : {}),
    };
  }
  const interruption = activity?.interruption;
  if (interruption?.continuation === "manual") {
    return { kind: "interrupted", severity: "attention", interruption };
  }
  if (activity?.kind === "failed") return { kind: "broken", severity: "danger" };
  return null;
}

/** The same cause and next action wherever a Mate's status is drawn. */
export function mateStatusWords(status: MateStatus, mateName: string, clock: MateStatusClock) {
  const start = mateStartQuestion(
    status.kind === "answer" && status.start === true ? "start" : undefined,
    false,
    mateName,
  );
  if (start !== undefined) return { label: start.words, cause: start.title, action: "Open" };
  const label =
    status.kind === "interrupted"
      ? mateRestartWords(mateName, status.interruption, clock.past)
      : status.kind === "limit"
        ? "Limit"
        : status.kind === "sign-in"
          ? (status.admission?.summary ?? "Sign in")
          : status.kind === "answer"
            ? status.key === true
              ? "Needs a value"
              : "Needs an answer"
            : WORK_STOPPED;
  const cause =
    status.kind === "limit"
      ? usageLimitWords(
          status.provider ?? "coding agent",
          status.until === undefined ? undefined : clock.upcoming(status.until),
          mateName,
        )
      : status.kind === "interrupted"
        ? `${label}. Continue on the interrupted turn.`
        : status.kind === "sign-in" && status.admission !== undefined
          ? status.admission.text
          : `${mateName}: ${label}`;
  return { label, cause, action: status.admission?.actionLabel ?? "Open" };
}

export type MateChip = {
  readonly label: string;
  readonly tone: "neutral" | "info" | "success" | "warning" | "danger";
  readonly kind?: "needs-you" | "waits-on" | "stopped" | "not-answering" | "restart-failed";
  readonly powerDisabled?: true;
  readonly detail?: string;
  readonly needsAttention?: true;
  readonly stoppedReason?: string;
  readonly reportedError?: string;
  /**
   * It cannot work until someone acts on it: stopped, failed, not answering, signed out, paused or
   * its work broke off. A Mate that waits for an answer, or whose change waits, still can.
   */
  readonly cannotWork?: true;
  /** The Mates list's one ranked line; absent while the Mate is calm with no Work. */
  readonly row?: MateListLine;
};

type MateListMark =
  | { readonly kind: "dot"; readonly tone: "warning" | "danger" | "neutral" }
  | {
      readonly kind: "change";
      readonly stop: WorkStop | null;
      readonly tone: "own" | "failed";
      readonly dropped: boolean;
      /** HQ asks the reader for its next step: its glyph wears their mark (`WaitsOnYou`). */
      readonly waits: boolean;
    };

export interface MateListLine {
  readonly text: string;
  /** The same standing without its change's number, for a row whose title already shows the `#N` chip (the menu's Mate row). Absent where `text` names no change number. */
  readonly unnumbered?: string;
  readonly mark?: MateListMark;
}

export type MateConnection = "connecting" | "not-answering" | "online" | "updating";

/**
 * The Mate's page reads its link as this tab sees it: "Updating…" while this tab's link says so,
 * "Connecting…" until linked and within an absence's grace. A list row says only an absence past its
 * grace, from HQ's presence (the caller passes that `offlineSince` for a row): a tab-only fact on a
 * list would show on some rows and not others, so a row never trades its Work for either word.
 */
export function mateConnection({
  page,
  open,
  connected,
  updating,
  offlineSince,
  settling,
}: {
  readonly page: boolean;
  readonly open: boolean;
  readonly connected: boolean;
  readonly updating: boolean;
  readonly offlineSince: string | undefined;
  readonly settling: boolean;
}): MateConnection | undefined {
  if (page && updating) return "updating";
  if (!open) return undefined;
  if (offlineSince !== undefined && !settling) return "not-answering";
  if (!page) return undefined;
  return offlineSince === undefined && connected ? "online" : "connecting";
}

/** The attention mark of a Mate's state: its page's head, and the dot `mateNotice` puts on its row's line. */
export function mateStateMark({ kind, tone }: MateChip) {
  return kind === "stopped"
    ? "neutral"
    : tone === "warning" || tone === "danger"
      ? tone
      : undefined;
}

/** What HQ is doing to a Mate, or what stopped it doing so: its words and, where it says one, why. */
export interface MateOperationLine {
  readonly kind: string;
  readonly text?: string;
}

const OPERATION_LABELS: Readonly<Partial<Record<string, string>>> = {
  deleting: "Deleting…",
  "deletion-failed": "Delete failed",
  moving: "Moving…",
  moved: "Moved",
  "move-failed": "Move failed",
  restarting: "Restarting…",
  "restart-failed": "Restart failed",
  "mate-changing": "Updating settings…",
  "mate-change-failed": "Settings change failed",
  "handing-over": "Handing over…",
  "handover-failed": "Hand over failed",
};

const WORK_FAILURE_WORDS: Record<HqCurrentWork["failed"][number], string> = {
  preview: "Preview check failed",
  stage: "Stage failed",
  release: "Release failed",
  task: "Task failed",
};

/** A state that is not calm: the list's line is its word, its reason, and its page's mark. */
function mateNotice(chip: MateChip, line?: string): MateChip {
  const reason = chip.stoppedReason ?? chip.detail;
  const mark = mateStateMark(chip);
  return {
    ...chip,
    row: {
      text: line ?? (reason === undefined ? chip.label : `${chip.label} · ${reason}`),
      ...(mark !== undefined && { mark: { kind: "dot", tone: mark } }),
    },
  };
}

/** A Mate HQ is still making, or whose making stopped, with the line its making says. */
export function mateComingChip(stopped: boolean, line: string | undefined): MateChip {
  return stopped
    ? mateNotice(
        { label: "Setup stopped", tone: "danger", needsAttention: true, cannotWork: true },
        line,
      )
    : { label: "Being made", tone: "info", row: { text: "Being made" } };
}

/**
 * The Work HQ selected for a Mate, as its row's line: a change by its number and mark, a task by
 * its title, which is all HQ's Work says of it.
 */
function mateWorkChip(
  work: NonNullable<ReturnType<typeof currentWorkLine>>,
  waitsOnViewer: boolean,
): MateChip {
  const failed = work.tone === "failed";
  const busy = work.tone === "busy";
  const waits = work.asks && !busy;
  const { stop, number } = work;
  const phase = work.phase.charAt(0).toUpperCase() + work.phase.slice(1);
  const workingOn = stop === 1 && work.tone === "quiet" && !work.readyDraft && !waits;
  const text = workingOn
    ? `Working on ${number === undefined ? work.title : `#${number}`}`
    : number === undefined
      ? `${phase} · ${work.title}`
      : showsWorkNumber(stop)
        ? `#${number} ${work.phase}`
        : phase;
  // Where the row's title says `#N` (`showsWorkNumber`), its line says the rest: what it works on
  // by title, else its phase.
  const unnumbered =
    number === undefined || !showsWorkNumber(stop)
      ? undefined
      : workingOn
        ? `Working on ${work.title}`
        : phase;
  const mark: MateListMark | undefined =
    number !== undefined
      ? {
          kind: "change",
          stop,
          tone: failed ? "failed" : "own",
          dropped: work.phase === DROPPED_WORD,
          waits: work.asks,
        }
      : failed
        ? { kind: "dot", tone: "danger" }
        : waits && waitsOnViewer
          ? { kind: "dot", tone: "warning" }
          : undefined;
  return {
    label: work.phase,
    tone: failed ? "danger" : busy ? "info" : waits || work.readyDraft ? "warning" : "neutral",
    row: {
      text,
      ...(unnumbered !== undefined && { unnumbered }),
      ...(mark !== undefined && { mark }),
    },
    ...((failed || waits) && { needsAttention: true }),
  };
}

/**
 * A placed Mate's state on its rows and its page: one word, its tone and its row's line, and
 * `canWork`, whether it can work as its Mates row says it: its state with no Work, ask or run of
 * its own (Running, Stopped, Not answering, Work stopped · out of credit), and No agent signed in
 * where a calm Mate has none.
 */
export function mateStateChip(
  facts: Parameters<typeof placedStateChip>[0],
): MateChip & { readonly canWork: MateChip } {
  const calm = placedStateChip({
    ...facts,
    work: undefined,
    working: false,
    needsInput: false,
    workFailures: undefined,
  });
  return {
    ...placedStateChip(facts),
    canWork:
      calm.row === undefined && mateNoAgentSignedIn(facts.signIn)
        ? mateNotice({
            label: "No agent signed in",
            tone: "warning",
            needsAttention: true,
            cannotWork: true,
          })
        : calm,
  };
}

function placedStateChip({
  name,
  operation,
  stop,
  updateFailed,
  connection,
  running,
  signIn,
  work,
  working,
  needsInput,
  waitsOnViewer,
  owner,
  paused,
  pauseTime,
  failedRun,
  workFailures,
}: {
  readonly name: string;
  readonly operation: MateOperationLine | undefined;
  readonly stop: MateStopStanding | undefined;
  /** HQ's state says its last automatic update failed (`mateRow.updateFailed`). */
  readonly updateFailed?: boolean | undefined;
  readonly connection?: MateConnection | undefined;
  readonly running: boolean;
  readonly signIn: MateSignInStanding;
  readonly work?: ReturnType<typeof currentWorkLine>;
  readonly working: boolean;
  readonly needsInput: boolean;
  readonly waitsOnViewer?: boolean | undefined;
  readonly owner?: string | undefined;
  readonly paused?: boolean | undefined;
  readonly pauseTime?: string | undefined;
  readonly failedRun?: MateStoppedRun | undefined;
  readonly workFailures?: HqCurrentWork["failed"] | undefined;
}): MateChip {
  const operationText = operation?.text;
  if (operation !== undefined && operationText !== undefined) {
    if (operation.kind === "move-stopped") {
      return mateNotice(
        {
          label: "Move stopped",
          tone: "warning",
          powerDisabled: true,
          needsAttention: true,
          cannotWork: true,
          stoppedReason: operationText,
        },
        operationText,
      );
    }
    const label = OPERATION_LABELS[operation.kind];
    if (label !== undefined) {
      const failed = operation.kind.endsWith("-failed");
      return mateNotice(
        {
          label,
          tone: failed ? "danger" : "info",
          ...(operation.kind === "restart-failed" && { kind: "restart-failed" }),
          ...(!failed && operation.kind !== "moved" && { powerDisabled: true }),
          ...(failed && { needsAttention: true, cannotWork: true }),
          ...(operationText !== label && { detail: operationText }),
        },
        operationText,
      );
    }
  }
  if (stop !== undefined) {
    return mateNotice({
      label: MATE_STOP_WORDS[stop],
      tone: "neutral",
      ...(stop === "stopped"
        ? { kind: "stopped", needsAttention: true, cannotWork: true }
        : { powerDisabled: true }),
    });
  }
  if (updateFailed === true) {
    return mateNotice({
      label: "Update failed",
      tone: "danger",
      needsAttention: true,
      cannotWork: true,
    });
  }
  if (connection === "updating") return { label: "Updating…", tone: "info", powerDisabled: true };
  if (connection === "connecting") return { label: "Connecting…", tone: "info" };
  if (connection === "not-answering") {
    return mateNotice({
      label: "Not answering",
      kind: "not-answering",
      tone: "warning",
      needsAttention: true,
      cannotWork: true,
    });
  }
  if (signIn.kind === "signing-in") return mateNotice({ label: "Signing in", tone: "info" });
  if (signIn.kind === "needs-sign-in") {
    return mateNotice({ label: "Needs sign-in", tone: "warning", cannotWork: true });
  }
  if (needsInput) {
    return waitsOnViewer
      ? mateNotice({
          label: NEEDS_YOU_WORD,
          kind: "needs-you",
          tone: "warning",
          needsAttention: true,
        })
      : mateNotice({
          label: owner === undefined ? "Waiting for an answer" : `Waits on ${owner}`,
          kind: "waits-on",
          tone: "neutral",
          needsAttention: true,
        });
  }
  if (paused) {
    return mateNotice({
      label: pauseTime === undefined ? "Paused" : `Paused until ${pauseTime}`,
      tone: "warning",
      needsAttention: true,
      cannotWork: true,
    });
  }
  if (work !== undefined && work.phase !== "" && (failedRun === undefined || work.readyDraft)) {
    return mateWorkChip(work, waitsOnViewer === true);
  }
  if (failedRun !== undefined) {
    const reportedError = failedRun.errorLine;
    return mateNotice(
      {
        label: WORK_STOPPED,
        tone: "danger",
        needsAttention: true,
        cannotWork: true,
        stoppedReason: mateStoppedReason(failedRun, name),
        ...(reportedError && { reportedError }),
      },
      // The menu row says a broken-off run in these same words.
      mateStoppedLine(failedRun, name),
    );
  }
  if (workFailures !== undefined && workFailures.length > 0) {
    return mateNotice({
      label: WORK_STOPPED,
      tone: "danger",
      needsAttention: true,
      cannotWork: true,
      stoppedReason: workFailures.map((failure) => WORK_FAILURE_WORDS[failure]).join(" · "),
    });
  }
  if (working) return { label: statusLabel("working"), tone: "info" };
  return running ? { label: "Running", tone: "success" } : { label: "Reading", tone: "neutral" };
}
