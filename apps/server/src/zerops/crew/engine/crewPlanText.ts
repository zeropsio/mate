/**
 * The crew's plan as `crew_plan` answers it. A crewmate decides from the pieces that are not
 * finished, so each of those stands in full; a finished one is a count and, for the latest, a title,
 * so the answer does not grow with the crew's days. `crewPieceText` answers one piece whole.
 *
 * @module crew/engine/crewPlanText
 */
import { CREW_FINISHED_TASK_STATES } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import {
  copyWaits,
  isOpenTask,
  membersInOrder,
  openTaskOf,
  tasksInOrder,
  type CrewState,
  type TaskRecord,
} from "./state.ts";

/** How many of the latest finished pieces the plan names. */
const LATEST_FINISHED = 10;

const pieceLine = (state: CrewState, task: TaskRecord): string => {
  const after = task.dependsOn.map((id) => `piece ${state.tasks[id]?.number ?? "?"}`).join(", ");
  return `Piece ${task.number} “${task.title}” — @${task.owner} — ${task.state}${after === "" ? "" : ` — after ${after}`}`;
};

const finishedLines = (finished: ReadonlyArray<TaskRecord>): ReadonlyArray<string> => {
  if (finished.length === 0) return [];
  const latest = finished
    .toSorted((a, b) => b.updatedAt - a.updatedAt || b.number - a.number)
    .slice(0, LATEST_FINISHED);
  return [
    "",
    `Finished: ${finished.length}${finished.length > latest.length ? `, the latest ${latest.length} here` : ""}. crew_plan with piece set to a number answers that piece whole, finished or not.`,
    ...latest.map(
      (task) => `- Piece ${task.number} “${task.title}” — @${task.owner} — ${task.state}`,
    ),
  ];
};

/**
 * What each plan the crewmates work on has left, who shares it and when it renews: who gets the next
 * piece hangs on it. A plan that reports no usage is not named.
 */
const usageLines = (state: CrewState): ReadonlyArray<string> => {
  const sharing = Map.groupBy(membersInOrder(state), (member) => member.login);
  const lines = [...sharing].flatMap(([login, members]) => {
    const fullest = state.usage[login]?.windows[0];
    if (fullest === undefined) return [];
    const renews =
      fullest.resetsAt === null
        ? ""
        : `, renews ${DateTime.formatIso(DateTime.makeUnsafe(fullest.resetsAt))}`;
    return [
      `- ${members.map((member) => `@${member.handle}`).join(", ")}: ${Math.max(0, Math.round(100 - fullest.percent))}% left${renews}`,
    ];
  });
  if (lines.length === 0) return [];
  const stop = state.run?.options.stopAtUsagePercent ?? null;
  return [
    "",
    `Plans they work on${stop === null ? "" : ` (the run holds whoever's has ${100 - stop}% left)`}:`,
    ...lines,
  ];
};

export const crewPlanText = (
  state: CrewState,
  applied: NonNullable<CrewState["applied"]>,
): string => {
  const roster = membersInOrder(state).map((member) => {
    const open = openTaskOf(state, member.handle);
    return (
      `- @${member.handle} (${member.displayName}), ${member.kind}` +
      `${member.host === null ? "" : ` on ${member.host}`}` +
      `${copyWaits(member) ? ` — waits for a free copy of the code on ${member.pool ?? "its pool"}` : ""}` +
      `${member.jobFirstLine === "" ? "" : ` — ${member.jobFirstLine}`}` +
      `${open === undefined ? "" : ` — on piece ${open.number} “${open.title}”`}`
    );
  });
  // A person's message answered is no piece of the plan: the lead never plans it again.
  const planned = tasksInOrder(state).filter(
    (task) => task.state !== "discarded" && (task.source !== "message" || isOpenTask(task.state)),
  );
  const ahead = planned
    .filter((task) => !CREW_FINISHED_TASK_STATES.has(task.state))
    .map((task) => {
      const done = task.card.doneWhen.trim();
      return `- ${pieceLine(state, task)}${done === "" ? "" : ` — done when: ${done}`}`;
    });
  return [
    `Crew ${applied.definition.name} — brief v${applied.briefVersion}: ${applied.definition.brief.title}`,
    "",
    "Crewmates:",
    ...roster,
    ...usageLines(state),
    "",
    "Pieces not finished:",
    ...(ahead.length === 0 ? ["- none"] : ahead),
    ...finishedLines(planned.filter((task) => CREW_FINISHED_TASK_STATES.has(task.state))),
  ].join("\n");
};

const onVersion = (given: { readonly version?: number }): string =>
  given.version === undefined ? "" : `, on version ${given.version}`;

/** Piece `number` whole: its card, its report, what its review said and its landing; none unknown. */
export const crewPieceText = (state: CrewState, number: number): string | undefined => {
  const task = tasksInOrder(state).find((each) => each.number === number);
  if (task === undefined) return undefined;
  const reviewed = task.reviews === undefined ? undefined : state.tasks[task.reviews];
  const part = (title: string, body: string | null | undefined): ReadonlyArray<string> =>
    body == null || body.trim() === "" ? [] : ["", `${title}:`, body.trim()];
  return [
    pieceLine(state, task),
    ...(reviewed === undefined ? [] : [`Reviews piece ${reviewed.number} “${reviewed.title}”`]),
    ...(task.version === undefined || reviewed !== undefined
      ? []
      : [`Version ${task.version.number}`]),
    ...(task.landedCommit === null ? [] : [`Landed as ${task.landedCommit}`]),
    ...part("Brief", task.card.brief),
    ...part("Done when", task.card.doneWhen),
    ...part("Note", task.card.note),
    ...(task.report === null
      ? []
      : [
          ...part(`Report (${task.report.status})`, task.report.summary),
          ...part("Question", task.report.question),
        ]),
    ...(task.answered === undefined
      ? []
      : part("Answered", `${task.answered.question}\n${task.answered.answer}`)),
    ...(task.verdict === undefined
      ? []
      : part(`Its verdict (${task.verdict.verdict}${onVersion(task.verdict)})`, task.verdict.note)),
    ...(task.review === null
      ? []
      : part(
          `Review (${task.review.verdict}, ${task.review.by === null ? "the person" : `@${task.review.by}`}${onVersion(task.review)})`,
          task.review.note,
        )),
  ].join("\n");
};
