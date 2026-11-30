/**
 * crewCards — the text the engine writes into a crewmate's conversation.
 *
 * A card is a user message the server sends, never the person: it opens with
 * `CREW_CARD_OPENER`, its first line after the opener titles it (`#12 Camera
 * rig · from you`) and the rest is its text; the client renders it as an
 * event (`readCrewCard`). Every card the engine sends is built here:
 *
 * - the **task card** a task starts with — the whole brief, never a summary
 *   (fan-out without a lead is deliberately dumb, PRD §5.3);
 * - the one turn a press sends as the person: **continue** after *Save and
 *   apply now*, **resolve** a merge-in's conflicts, **fix** a failed check,
 *   **restart the dev server** after a landing, **show** the copy on dev and
 *   **give dev back**;
 * - a run's own turns: the **nudge** after a turn that ended without a
 *   report, and the lead's wakes — a task to **review**, a crewmate's
 *   **question** — and the lead's **answer** to its crewmate;
 * - the **carried** card a new conversation's first turn on an open task
 *   starts from, so every stint begins with a card for its seam line.
 *
 * The **run report** is the one card a run sends the conversation that started it, with the
 * run's typed receipt for the client and the words the Mate reads under `CREW_REPORT_OPENER`.
 *
 * A stint's seam line — why its conversation is new — is `stintReasonWords`;
 * the chat shows it verbatim above the stint's first card. The seam lines no
 * card carries — a landing, a save that reaches the conversation later, a
 * conversation opened between turns — are thread activities; their words
 * are here too.
 *
 * @module crewCards
 */
import type {
  CrewApplyChoice,
  CrewCard,
  CrewRunEnd,
  CrewRunEndReceipt,
  CrewTaskSource,
} from "@t3tools/contracts";
import { CREW_CARD_OPENER, CREW_REPORT_OPENER } from "@t3tools/shared/userAsk";

import type { TaskCard } from "./crewTaskData.ts";
import type { PromptVersions } from "./crewVersions.ts";
import type { RotationReason } from "./rotationDecision.ts";

interface CardTask {
  readonly number: number;
  readonly title: string;
}

const card = (task: CardTask, label: string, lines: ReadonlyArray<string>): string =>
  [CREW_CARD_OPENER, `#${task.number} ${task.title} · ${label}`, ...lines].join("\n");

const short = (sha: string): string => sha.slice(0, 7);

const SOURCE_LABELS: Readonly<Record<CrewTaskSource, string>> = {
  you: "from you",
  message: "from your message",
  lead: "from the lead",
};

export const taskCard = (
  task: CardTask & {
    readonly source: CrewTaskSource;
    readonly card: TaskCard;
    /** The integration head the copy was reset to before this task, if it was. */
    readonly resetTo: string | null;
  },
): string =>
  card(task, SOURCE_LABELS[task.source], [
    ...(task.card.doneWhen.trim() === "" ? [] : [`Done when: ${task.card.doneWhen.trim()}`]),
    ...(task.card.note === null ? [] : [task.card.note]),
    ...(task.resetTo === null
      ? []
      : [`Your copy starts again from your tree's head (${short(task.resetTo)}).`]),
    "",
    task.card.brief.trim(),
  ]);

/** What changed under a crewmate: its prompt's brief or job, at the new version. */
export interface PromptChange {
  readonly kind: "brief" | "job";
  readonly version: number;
}

export const continueCard = (task: CardTask & { readonly change: PromptChange }): string =>
  card(task, "continue", [
    `${task.change.kind === "job" ? "Your job" : "The brief"} changed (v${task.change.version}), ` +
      "so this is a new conversation. Continue your task from your copy and its history.",
  ]);

export const resolveCard = (task: CardTask & { readonly paths: ReadonlyArray<string> }): string =>
  card(task, "resolve the conflicts", [
    "Merging your tree's head into your copy stopped on conflicts in:",
    ...task.paths.map((path) => `- ${path}`),
    "Resolve them in your copy, keeping what both sides meant. The merge is committed once no " +
      "conflict marker is left; then report with crew_report.",
  ]);

export const fixCard = (
  task: CardTask & { readonly command: string; readonly output: string },
): string =>
  card(task, "fix the check", [
    `The check (${task.command}) failed on the tree that would land:`,
    "```",
    task.output.trimEnd(),
    "```",
    "Fix it in your copy, then report with crew_report.",
  ]);

/** The lead's wake for a task in review (PRD §5.4 step 6). */
export const reviewCard = (
  task: CardTask & { readonly owner: string; readonly report: string | null },
): string =>
  card(task, `review @${task.owner}'s work`, [
    ...(task.report === null ? [] : [`@${task.owner} reports: ${task.report}`]),
    "Its check passed on the tree that would land.",
    `Read its changes with crew_diff (handle ${task.owner}) and give your verdict on #${task.number} ` +
      "with crew_review.",
  ]);

/** The lead's wake for a crewmate's question (PRD §5.4 step 8). */
export const questionCard = (
  task: CardTask & { readonly owner: string; readonly question: string },
): string =>
  card(task, `@${task.owner} asks`, [
    task.question.trim(),
    "",
    `Your reply goes to @${task.owner} as the answer. If only the person can answer it, call ` +
      "crew_report with status blocked and the question instead.",
  ]);

/** The lead's answer, as its crewmate's next turn. */
export const answerCard = (task: CardTask & { readonly lead: string; readonly answer: string }) =>
  card(task, `answer from @${task.lead}`, [task.answer.trim()]);

/** The one nudge a run sends when a turn ended without a report (CONCEPT §5 *Endings*). */
export const nudgeCard = (task: CardTask): string =>
  card(task, "no report yet", [
    "Your turn ended without crew_report. If the task is done, report done. If only the person " +
      "or the lead can unblock you, report blocked with your question. Otherwise carry on.",
  ]);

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

/** The seam line a landing leaves in its crewmate's chat (PRD §5.2 step 5). */
export const landedSeamWords = (number: number, commit: string): string =>
  `Task #${number} landed as ${commit.slice(0, 7)}`;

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

/** The seam line of a task closed with nothing of its own to land. */
export const closedSeamWords = (number: number): string =>
  `Task #${number} closed — nothing to land`;

/**
 * A new conversation's first turn on a task already open: the task and why
 * the conversation is new, then the words the turn was sent with — so the
 * stint starts from a card, which its seam line stands above.
 */
export const carriedCard = (
  task: CardTask & { readonly reason: string; readonly text: string },
): string => card(task, "continues", [task.reason, "", task.text.trim()]);

const quoted = (titles: ReadonlyArray<string>): string =>
  titles.map((title) => `“${title}”`).join(", ");

/** The Mate's agent describes the revision the crew finished in each integration tree. */
const pieceDescription = (end: CrewRunEnd): string => {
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
      return "The piece is unfinished.";
    case "unknown":
      return "The run ended in a way this server cannot describe.";
  }
};

export const crewRunReport = (
  run: CrewRunEndReceipt & {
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
    pieceDescription(end),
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
      runEnd: { end, landed },
    },
  };
};

/** Why a run's report never reached its conversation, for the person's *Waiting on you* row. */
export const crewRunReportFailed = (reason: string): string =>
  `The crew couldn't tell the conversation that started its run what it finished: ${reason}`;
