/**
 * crewCards — the words of a crewmate's seam lines and the run report.
 *
 * The cards the engine sends a crewmate are built in `engine/cards.ts`. Here:
 *
 * - the **run report**, the one card a run sends the conversation that started it, with the run's
 *   typed receipt for the client and the words the Mate reads under `CREW_REPORT_OPENER`;
 * - a stint's seam line, why its conversation is new (`stintReasonWords`), which the chat shows
 *   verbatim above the stint's first card;
 * - the seam lines no card carries (a landing, a save that reaches the conversation later, a boot
 *   sweep, a piece closed with nothing to land), which are thread activities.
 *
 * @module crewCards
 */
import type { CrewApplyChoice, CrewCard, CrewRunEnd, CrewRunEndReceipt } from "@t3tools/contracts";
import { CREW_REPORT_OPENER } from "@t3tools/shared/userAsk";

import type { PromptVersions } from "./crewVersions.ts";
import type { RotationReason } from "./rotationDecision.ts";

/** What changed under a crewmate: its prompt's brief or job, at the new version. */
export interface PromptChange {
  readonly kind: "brief" | "job";
  readonly version: number;
}

/**
 * The seam line a new stint opens with (PRD §4.5 *Seam lines*): the client
 * shows a stint's reason verbatim above its first card, in the person's
 * words — what changed, never a version. `running` is what the retired
 * stint's session started with, `current` what the crew home holds now.
 */
export const stintReasonWords = (
  reason: RotationReason,
  running: PromptVersions,
  current: PromptVersions,
): string => {
  switch (reason) {
    case "start-fresh":
      return "You cleared its conversation";
    case "prompt-changed": {
      const goal = current.brief > running.brief;
      const job = current.job > running.job;
      return goal && job
        ? "The crew's goal and its job changed"
        : goal
          ? "The crew's goal changed"
          : "Its job changed";
    }
    case "login-changed":
      return "It runs on a different login now";
    case "fresh-task":
      return "A fresh conversation for unrelated work";
    case "principal-changed":
      return "A fresh conversation for someone else's work";
    case "second-rework":
      return "A fresh conversation: its work came back a second time";
    case "compactions":
      return "A fresh conversation, carried on from memory";
    case "context-overflow":
      return "A fresh conversation: the last one grew too long";
    case "transcript-missing":
    case "resume-failed":
      return "A fresh conversation: the last one couldn't be resumed";
  }
};

/**
 * The seam line a save leaves in the conversation it reaches later (PRD
 * §5.6): from its next message, from now on (the running turn is
 * interrupted), or with a fresh conversation once the running turn ends.
 */
export const savedSeamWords = (
  change: PromptChange,
  reason: RotationReason,
  apply: CrewApplyChoice,
): string => {
  const what =
    reason === "login-changed"
      ? "It runs on a different login now"
      : change.kind === "brief"
        ? "The crew's goal changed"
        : "Its job changed";
  switch (apply) {
    case "nextTurn":
      return `${what} — from its next message`;
    case "now":
      return `${what} — from now on`;
    case "fresh":
      return `${what} — its next message starts a fresh conversation`;
  }
};

/** The seam line a landing leaves in its crewmate's chat (PRD §5.2 step 5), under its piece's card. */
export const landedSeamWords = (commit: string): string =>
  `Its piece landed as ${commit.slice(0, 7)}`;

/** The files a seam line names before it counts the rest. */
const SWEPT_PATHS_NAMED = 3;

/**
 * The seam line the boot sweep leaves where it saved work a restart left uncommitted: the branch
 * it saved it on, its commit, and the files.
 */
export const sweptSeamWords = (
  branch: string,
  commit: string,
  paths: ReadonlyArray<string>,
): string => {
  const named = paths.slice(0, SWEPT_PATHS_NAMED).join(", ");
  const rest = paths.length - SWEPT_PATHS_NAMED;
  return `Saved what the restart left uncommitted on ${branch} as ${commit.slice(0, 7)}: ${named}${rest > 0 ? ` and ${rest} more` : ""}`;
};

/** The seam line of a piece closed with nothing of its own to land, under its card. */
export const CLOSED_SEAM_WORDS = "Its piece closed — nothing to land";

const quoted = (titles: ReadonlyArray<string>): string =>
  titles.map((title) => `“${title}”`).join(", ");

/** The Mate's agent describes the run's work, as the crew finished it in each integration tree. */
const workDescription = (end: CrewRunEnd): string => {
  switch (end.kind) {
    case "draft":
      return end.drafts
        .map(({ host, branch, head, number }) =>
          number !== undefined
            ? `The crew's work is in Draft #${number} (branch ${branch}) at ${head}. Bring your copy of ${branch} up to it, then describe the Draft again.`
            : `The integrated head on ${JSON.stringify(host)} is ${head} on branch ${JSON.stringify(branch)}.`,
        )
        .join(" ");
    case "no-draft":
      return "The run has no changes to describe.";
    case "not-finished":
      return "The run's work is unfinished.";
    case "unknown":
      return "The run ended in a way this server cannot describe.";
  }
};

export const crewRunReport = (
  run: CrewRunEndReceipt & {
    readonly run: string;
    readonly ended: "finished" | "stopped";
  },
): { readonly text: string; readonly card: CrewCard } => {
  const { end, landed } = run;
  const holding = end.kind === "draft" || end.kind === "not-finished" ? end.holding : [];
  const summary = [
    run.ended === "finished" ? "The crew's run finished." : "The crew's run was stopped.",
    run.landed.length === 0 ? "Nothing landed." : `Landed: ${quoted(run.landed)}.`,
    ...(holding.length === 0
      ? []
      : [`Did not land: ${quoted(holding.map((entry) => entry.task))}.`]),
    workDescription(end),
  ].join(" ");
  // A Draft the run worked in holds the crew's work already: its own sentence says what is next.
  const ownTrees =
    end.kind === "draft" ? end.drafts.filter(({ number }) => number === undefined) : [];
  const instruction =
    ownTrees.length > 0
      ? ` Verify each named branch is still at its integrated head before describing its Draft. If a head moved, report the mismatch and skip that Draft. ${ownTrees
          .map(
            ({ host, branch }) =>
              `Use zerops_workflow action="describe-change" service=${JSON.stringify(host)} branch=${JSON.stringify(branch)}.`,
          )
          .join(" ")}`
      : "";
  return {
    text: `${CREW_REPORT_OPENER}\n${summary}${instruction}`,
    card: {
      kind: "run-end",
      taskId: null,
      number: null,
      title: "Crew run",
      why: summary,
      doneWhen: null,
      links: [],
      runEnd: { run: run.run, ...(run.ask === undefined ? {} : { ask: run.ask }), end, landed },
    },
  };
};

/** Why a run's report never reached its conversation, for the person's *Waiting on you* row. */
export const crewRunReportFailed = (reason: string): string =>
  `The crew couldn't tell the conversation that started its run what it finished: ${reason}`;
