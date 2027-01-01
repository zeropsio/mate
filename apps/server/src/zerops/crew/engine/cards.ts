/**
 * The cards the crew sends as turns: the words the agent reads and the typed {@link CrewCard} the
 * record draws in their place, so no client re-parses a card's text.
 *
 * @module crew/engine/cards
 */
import { formatCrewDuration } from "@t3tools/client-runtime/zerops/crew/phrases";
import { CREW_NOTE_OPENS, crewLandedLine } from "@t3tools/shared/crewPieces";
import { CREW_CARD_OPENER } from "@t3tools/shared/userAsk";
import type { ConversationId, CrewCard, CrewTaskSource } from "@t3tools/contracts";

import type { CrewSeat } from "../crewLanes.ts";
import { backToTreeCommand, type DevServerShape, showOnDevCommand } from "../crewShowOnDev.ts";
import {
  copyWaits,
  noVerdictKey,
  appAddressOf,
  opensApp,
  personStopped,
  reviewerElsewhere,
  reviewsOf,
  verdictOn,
  type CrewState,
  type LandedMeanwhile,
  type TaskRecord,
} from "./state.ts";

export interface SentCard {
  readonly text: string;
  readonly card: CrewCard;
}

const SOURCE_LABELS: Readonly<Record<CrewTaskSource, string>> = {
  you: "from you",
  message: "from your message",
  lead: "from the lead",
};

const short = (sha: string): string => sha.slice(0, 7);

const taskCardOf = (
  task: Pick<TaskRecord, "id" | "number" | "title">,
  kind: CrewCard["kind"],
  why: string,
  extra: Partial<Pick<CrewCard, "doneWhen" | "links">> = {},
): CrewCard => ({
  kind,
  taskId: task.id,
  number: task.number,
  title: task.title,
  why,
  doneWhen: extra.doneWhen ?? null,
  links: extra.links ?? [],
});

/** A card's words as the agent reads them: the crew's opener, its heading, its body. */
const lines = (head: string, body: ReadonlyArray<string>): string =>
  [CREW_CARD_OPENER, head, ...body].join("\n");

/** A task's first turn: the whole brief, never a summary. */
/** What a reader's task reviews: the writer's task, and how that writer's own app opens. */
export interface ReviewedWork {
  readonly number: number;
  readonly title: string;
  readonly owner: string;
  /** That writer's copy, by the path a reader opens it at; `null` for a crewmate with none. */
  readonly copy: string | null;
  /** Its version this turn asks about, and this reader's verdict on an earlier one; `null` for none. */
  readonly version: number;
  readonly judged: {
    readonly version: number;
    readonly verdict: "accept" | "reject";
    readonly note: string;
  } | null;
  /** The writer runs its app on a crew port (`opensApp`). */
  readonly opens: boolean;
  /** That app answered as the review started; the crew tried to get it going if it did not. */
  readonly answers: boolean;
  /** Where a browser reaches that app inside the project (`appAddressOf`). */
  readonly app: string | null;
  /** The writer's last answered question: what its Mate told it serves its reviewer too. */
  readonly answered: TaskRecord["answered"];
}

/** How work whose app does not open is reviewed. */
const judgeUnseen = (piece: number): string =>
  `judge piece ${piece} from its changes and its report, and name in your verdict what you could not see.`;

/** What a reader is asked of work it judged at an earlier version: the one change since, never the whole. */
const lookAgainLines = (
  work: ReviewedWork,
  judged: NonNullable<ReviewedWork["judged"]>,
): ReadonlyArray<string> => [
  `You review piece ${work.number} “${work.title}”, @${work.owner}'s work, again: it is at version ${work.version} now. ` +
    (judged.verdict === "accept"
      ? `You accepted version ${judged.version}.`
      : `You sent version ${judged.version} back for: ${judged.note.trim()}`),
  `Judge ${judged.verdict === "accept" ? "only" : "only whether that is put right and"} whether what changed since breaks anything: crew_diff ` +
    `(handle ${work.owner}, since_your_verdict true) shows just that. What you saw then and did not name ` +
    "stands, so do not look at it again, whatever your piece asks for below: that was the first look. " +
    `What else you notice and can wait goes into later. Give your verdict on piece ${work.number}, version ${work.version}, with crew_review.`,
];

const reviewLines = (work: ReviewedWork): ReadonlyArray<string> => [
  ...(work.judged !== null && work.judged.version !== work.version
    ? lookAgainLines(work, work.judged)
    : [
        `You review piece ${work.number} “${work.title}”, @${work.owner}'s work, at version ${work.version}: read its ` +
          `changes with crew_diff (handle ${work.owner}), then give your verdict on piece ${work.number} with ` +
          "crew_review, naming the version crew_diff showed.",
      ]),
  ...(work.copy === null
    ? []
    : [`Its files are in ${work.copy}/: read, search and list them there.`]),
  ...(!work.opens
    ? [`@${work.owner}'s copy has no address to open: ${judgeUnseen(work.number)}`]
    : work.answers
      ? [
          work.app === null
            ? `@${work.owner} runs its own app from its copy while it works, at an address the ` +
              `crew does not know, so no browser reaches it: read its pages with crew_open_app ` +
              `(handle ${work.owner}), and name in your verdict what you could not look at.`
            : `@${work.owner} runs its own app from its copy while it works, at ${work.app}; ` +
              `crew_open_app (handle ${work.owner}) reads its pages.`,
        ]
      : [`@${work.owner}'s app did not start on its crew port: ${judgeUnseen(work.number)}`]),
  ...(work.answered === undefined
    ? []
    : [
        `@${work.owner} asked: ${work.answered.question.trim()}`,
        `It was answered: ${work.answered.answer.trim()}`,
      ]),
];

/** The files a piece stopped on as conflicts: its merge is still open in its copy. */
const conflictLines = (task: TaskRecord): ReadonlyArray<string> =>
  (task.wait?.paths ?? []).map((path) => `- ${path}`);

/** What a stopped piece's check printed; none where the stop is a conflict's. */
const checkPrinted = (task: TaskRecord): string =>
  task.check?.state === "failed" && conflictLines(task).length === 0
    ? task.check.output.trimEnd()
    : "";

/** Why a piece tried again had stopped: its builder was told of no failure past the last round. */
const stoppedBefore = (task: TaskRecord): ReadonlyArray<string> => {
  if (task.wait?.on !== "triage") return [];
  const conflicts = conflictLines(task);
  const printed = checkPrinted(task);
  return [
    `It stopped before: ${task.wait.reason ?? "no reason given"}.`,
    ...(conflicts.length === 0
      ? []
      : [
          "Merging what landed into your copy left conflicts, still open there. Resolve them, " +
            "keeping what both sides meant:",
          ...conflicts,
        ]),
    ...(printed === "" ? [] : ["Its check printed last:", "```", printed, "```"]),
    ...(conflicts.length === 0 && printed === ""
      ? []
      : ["Your copy still holds your work: put this right in it, then report with crew_report."]),
  ];
};

export const taskCard = (
  task: TaskRecord,
  resetTo: string | null,
  reviews?: ReviewedWork,
): SentCard => {
  const doneWhen = task.card.doneWhen.trim();
  return {
    text: lines(`Piece ${task.number} “${task.title}” · ${SOURCE_LABELS[task.source]}`, [
      ...(doneWhen === "" ? [] : [`Done when: ${doneWhen}`]),
      ...(task.card.note === null ? [] : [task.card.note]),
      ...(resetTo === null
        ? []
        : [`Your copy starts again from your tree's head (${short(resetTo)}).`]),
      ...stoppedBefore(task),
      ...(reviews === undefined ? [] : reviewLines(reviews)),
      "",
      task.card.brief.trim(),
    ]),
    card: taskCardOf(task, "task", task.card.brief.trim(), {
      doneWhen: doneWhen === "" ? null : doneWhen,
      ...(reviews === undefined ? {} : { links: [{ kind: "crewmate", handle: reviews.owner }] }),
    }),
  };
};

export const appForReviewCard = (task: TaskRecord, reader: string): SentCard => {
  const why =
    `@${reader} reviews piece ${task.number} ${CREW_NOTE_OPENS.app}. ` +
    "If your copy has an app, start it in the background on 0.0.0.0:$CREW_PORT and leave it running. " +
    "If the app needs a change to start, make it and report done again. " +
    "If there is no app, say that only a code review is possible and end your turn. " +
    "The review starts when this turn ends.";
  return {
    text: lines(`Piece ${task.number} “${task.title}” · prepare for @${reader}'s review`, [why]),
    card: taskCardOf(task, "message", why, { links: [{ kind: "crewmate", handle: reader }] }),
  };
};

/** A task carried on: a run going on after a pause, a new session, a restart. */
export const continueCard = (task: TaskRecord, why: string): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · continues`, [
    why,
    "",
    "Carry on with your piece from your copy and its history.",
  ]),
  card: taskCardOf(task, "continue", why),
});

/**
 * A new session's first turn on a task already open: the task and why the session is new, then
 * the words the turn was sent with, which the record holds apart (`said`).
 */
export const carriedCard = (
  task: TaskRecord,
  why: string,
  text: string,
  said: NonNullable<CrewCard["said"]>,
): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · continues`, [why, "", text.trim()]),
  card: { ...taskCardOf(task, "continue", why), said },
});

export const resolveCard = (task: TaskRecord, paths: ReadonlyArray<string>): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · resolve the conflicts`, [
    "Merging your tree's head into your copy stopped on conflicts in:",
    ...paths.map((path) => `- ${path}`),
    "Resolve them in your copy, keeping what both sides meant. The merge is committed once no " +
      "conflict marker is left; then go on with your piece, and report done with crew_report once " +
      "it is finished.",
  ]),
  card: taskCardOf(task, "resolve", paths.join("\n"), {
    links: paths.map((path) => ({ kind: "path" as const, path })),
  }),
});

export const fixCard = (task: TaskRecord, command: string, output: string): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · fix the check`, [
    `The check (${command}) failed on the tree that would land:`,
    "```",
    output.trimEnd(),
    "```",
    "Fix it in your copy, then report with crew_report.",
  ]),
  card: taskCardOf(task, "fix", output.trimEnd()),
});

export const reworkCard = (task: TaskRecord, note: string): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · rework after review`, [
    "The review sent it back:",
    note.trim(),
    "Change it in your copy, then report with crew_report.",
  ]),
  card: taskCardOf(task, "rework", note.trim(), {
    links: task.review?.by == null ? [] : [{ kind: "crewmate", handle: task.review.by }],
  }),
});

export const nudgeCard = (task: TaskRecord): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · no report yet`, [
    "Your turn ended without crew_report. If your piece is done, report done. If only the " +
      "lead, the person or your Mate can unblock you, report blocked with your question, with " +
      'needs "mate" when it is your Mate. If you only wait for another piece, report progress with ' +
      "its number in after and end your turn: its landing starts your next one. Otherwise carry on.",
  ]),
  card: taskCardOf(task, "nudge", ""),
});

/** A reader's verdict on `on`, only one that judged the version now in review. */
const verdictLine = (reader: TaskRecord, on: TaskRecord): string => {
  const given = verdictOn(reader, on);
  return given === undefined
    ? `@${reader.owner} gave no verdict on piece ${on.number}.`
    : `@${reader.owner}'s verdict on piece ${on.number}: ${given.verdict}` +
        (given.note.trim() === "" ? "." : ` — ${given.note.trim()}`) +
        (given.later === undefined ? "" : ` Kept for later: ${given.later.join("; ")}`);
};

/** How full the crew's fullest plan is, and the run's stop: what the run has left. */
interface RunRoom {
  readonly used: number | null;
  readonly stop: number | null;
}

const roomLines = ({ used, stop }: RunRoom): ReadonlyArray<string> =>
  used === null
    ? []
    : [
        `The crew has used ${used}% of its logins' usage; ` +
          (stop === null ? "the run has no usage stop." : `the run stops at ${stop}%.`),
      ];

/**
 * A piece at its review again: what it has cost so far, and the one question that ends the rounds.
 * A lead told only of the version at hand sends it back for each small thing it finds.
 */
const roundLines = (task: TaskRecord, room: RunRoom): ReadonlyArray<string> => {
  const { took } = task;
  if (took === undefined || took.rounds < 2) return [];
  const all = took.building + took.again + took.waiting;
  return [
    `This is round ${took.rounds} on it: ${formatCrewDuration(all)} so far, ${formatCrewDuration(took.again)} of it on what reviews sent back.`,
    ...roomLines(room),
    "Is this version better than the code it goes into, and does it break nothing? Then accept it " +
      "now and name what is still off in later. Send it back only for what makes that code worse, " +
      "breaks something or leaves its Done when undone, and then for that alone.",
  ];
};

/**
 * The lead's wake for a task in review, with what the readers said of it. A reader's own task
 * carries its verdict on the task it reviews: only the lead's verdict on that task lands it.
 */
export const reviewCard = (state: CrewState, task: TaskRecord, room: RunRoom): SentCard => {
  const report = task.report?.summary ?? null;
  const reviewed = task.reviews === undefined ? undefined : state.tasks[task.reviews];
  // The report goes with the verdict: a reader's piece may ask for more than the verdict (a play of
  // the whole app), and the lead hears of it nowhere else.
  const verdicts = reviewsOf(state, task).flatMap((reader) => {
    if (verdictOn(reader, task) === undefined) return [];
    const found = reader.report?.summary.trim() ?? "";
    return [
      verdictLine(reader, task),
      ...(found === "" ? [] : [`@${reader.owner} reports on piece ${reader.number}: ${found}`]),
    ];
  });
  const elsewhere = reviewerElsewhere(state, task);
  const version = task.version?.number ?? 1;
  const owner = state.members[task.owner];
  const address = owner === undefined ? null : appAddressOf(owner);
  const read =
    owner?.kind === "writer"
      ? `Read its changes with crew_diff (handle ${task.owner})` +
        (opensApp(owner)
          ? `, open its app with crew_open_app (handle ${task.owner})${address === null ? "" : `, which a browser reaches at ${address}`}, and give your verdict on piece ${task.number}, now at version ${version}, with crew_review.`
          : `. Its copy has no address to open: ${judgeUnseen(task.number)} Give it on version ${version} with crew_review.`)
      : `It changed no files: give your verdict on piece ${task.number}, version ${version}, with crew_review.`;
  return {
    text: lines(`Piece ${task.number} “${task.title}” · review @${task.owner}'s work`, [
      ...(report === null ? [] : [`@${task.owner} reports: ${report}`]),
      ...(reviewed === undefined
        ? []
        : [
            verdictLine(task, reviewed),
            `Only your verdict on piece ${reviewed.number} lands it: give it with crew_review.`,
          ]),
      ...verdicts,
      "Its check passed on the tree that would land.",
      read,
      ...roundLines(task, room),
      ...(elsewhere === undefined
        ? []
        : [
            `@${elsewhere} is still at work on another piece and has not begun to review this one. ` +
              "If its builder's proof and your reading are enough, accept it now and it goes in. If " +
              `not, end your turn: you are asked again with @${elsewhere}'s verdict.`,
          ]),
      ...(state.lead.woken[noVerdictKey(task)] === undefined
        ? []
        : [
            "Your last turn on it ended with no verdict. Give it now: accept a piece that is good, " +
              "also while others are still at work, since pieces land in any order, or send it back " +
              "with what is missing.",
          ]),
    ]),
    card: taskCardOf(task, "review", report ?? "", {
      links: [{ kind: "crewmate", handle: task.owner }],
    }),
  };
};

/** The lead's wake for a crewmate's question. */
export const questionCard = (task: TaskRecord, question: string): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · @${task.owner} asks`, [
    question.trim(),
    "",
    `Your reply goes to @${task.owner} as the answer. If only the person or your Mate can answer it, ` +
      'call crew_report with status blocked and the question instead, with needs "mate" for your Mate.',
  ]),
  card: taskCardOf(task, "question", question.trim(), {
    links: [{ kind: "crewmate", handle: task.owner }],
  }),
});

/** The last lines of a stopped check's output the lead reads: what it printed, then how it ended. */
const CHECK_LINES_TO_LEAD = 12;

/**
 * The lead's wake for a piece that stopped: why, the last lines its check printed where the stop
 * came from its check, and the lead's ways on. The person hears of it only if the lead's turn ends
 * with the piece still stopped.
 */
export const stoppedCard = (task: TaskRecord): SentCard => {
  const why = task.wait?.reason ?? "";
  const conflicts = conflictLines(task);
  const printed = checkPrinted(task).split("\n").slice(-CHECK_LINES_TO_LEAD).join("\n");
  return {
    text: lines(`Piece ${task.number} “${task.title}” · @${task.owner}'s piece stopped`, [
      why === "" ? "It stopped with no reason given." : `It stopped: ${why}.`,
      ...(conflicts.length === 0 ? [] : ["Conflicts still open in its copy:", ...conflicts]),
      ...(printed.trim() === "" ? [] : ["Its check printed last:", printed]),
      "",
      "Decide how it goes on:",
      `- Try it again, its work kept: crew_retry with piece ${task.number}.`,
      `- Start it afresh, its copy's work put aside: crew_retry with piece ${task.number} and afresh true.`,
      "- Change the plan instead: crew_edit the pieces that wait on it, or crew_withdraw it.",
      "If none of these moves it on, end your turn saying why in one or two sentences: the person " +
        "reads them and decides.",
    ]),
    card: taskCardOf(task, "message", why, {
      links: [{ kind: "crewmate", handle: task.owner }],
    }),
  };
};

/** What was left for later on a piece that is in. */
export interface PieceLeftovers {
  readonly id: string;
  readonly number: number;
  readonly title: string;
  readonly faults: ReadonlyArray<string>;
}

/**
 * What could wait on the way, as its lead gets it: together, once, for one last piece (`last`); what
 * that piece's own reviews leave goes to the person with the finish.
 */
const leftoverLines = (left: ReadonlyArray<PieceLeftovers>, last: boolean): ReadonlyArray<string> =>
  left.length === 0
    ? []
    : [
        "What was kept for later on the way:",
        ...left.flatMap(({ number, title, faults }) => [
          `Piece ${number} “${title}”:`,
          ...faults.map((fault) => `- ${fault}`),
        ]),
        last
          ? "Plan one last piece with crew_propose for what of it is worth doing and still holds in " +
            "the result as it stands now: later pieces may have cured some. Where none is, plan none. " +
            "Name what you leave out in your finish."
          : "The run had its last piece for such things: name these in your finish, for the person to " +
            "choose from.",
      ];

/**
 * The lead's wake once every piece of its run has landed and nothing waits: only its finish ends
 * the run, and with it the Mate's step after the crew.
 */
export const finishCard = (
  landed: ReadonlyArray<string>,
  room: RunRoom,
  left: { readonly pieces: ReadonlyArray<PieceLeftovers>; readonly last: boolean },
): SentCard => {
  const title = "Everything planned has landed";
  const why =
    landed.length === 0
      ? "Every piece of the run is done."
      : `Landed: ${landed.map((name) => `“${name}”`).join(", ")}.`;
  return {
    text: lines(title, [
      why,
      ...leftoverLines(left.pieces, left.last),
      "Hold the result against every quality the brief names, one by one, by what the running " +
        "result shows (a reader's look, your reviews, its pages), never by the pieces' reports. A " +
        "quality the pieces only touched, or that nobody saw or measured, is not met.",
      ...roomLines(room),
      "While one falls short and the run has room, plan the next round for it with crew_propose. " +
        "Once every one is met, finish with crew_finish now: what you or a reader would still " +
        "improve beyond the brief goes into your finish as a list for the person to choose from, " +
        "never into another round. Finish too once the room is spent: then your finish names each " +
        "that still falls short. The Mate that started the run gets the landed work together.",
    ]),
    card: {
      kind: "message",
      taskId: null,
      number: null,
      // For whoever reads the lead's conversation.
      title: "Every planned piece is in",
      why,
      doneWhen: null,
      links: [],
    },
  };
};

/**
 * The lead's wake while its run has no piece, nobody at work and nothing waiting on the person:
 * the run goes on only by its plan or its finish, so the lead makes one of them.
 */
export const nothingPlannedCard = (): SentCard => {
  const title = "Nothing is planned or under way";
  const why =
    "The run is on, but it has no piece, nobody is at work and nothing waits on the person.";
  return {
    text: lines(title, [
      why,
      "Plan the brief's work as pieces for your crewmates with crew_propose. If the brief needs " +
        "no piece, finish the run with crew_finish. If you cannot do either, end your turn saying " +
        "why in one or two sentences: the person reads them and tells you how to go on.",
    ]),
    card: { kind: "message", taskId: null, number: null, title, why, doneWhen: null, links: [] },
  };
};

/**
 * What the lead hears of a builder that waits for a free copy of the code: it starts by itself
 * once one is given back, so the lead gives the piece to another builder or says so. Its plan
 * (`crew_plan`) names the builder as waiting too.
 */
const copyWaitsWords = (detail: string | null): string =>
  "not started: its builder waits for a free copy of the code and starts it once one is given " +
  `back${detail === null || detail.trim() === "" ? "" : ` (${detail.trim()})`}. If it should not ` +
  "wait, withdraw it with crew_withdraw and plan it for another builder with crew_propose";

/** Where a piece nothing moves stands, in the words the lead's other cards use. */
const standsAt = (state: CrewState, task: TaskRecord): string => {
  const reason = task.wait?.reason?.trim() ?? "";
  const waitsFor = task.dependsOn.flatMap((id) => {
    const before = state.tasks[id];
    return before === undefined || before.state === "landed" ? [] : [`piece ${before.number}`];
  });
  const owner = state.members[task.owner];
  switch (task.state) {
    case "queued":
      // Its builder's pool had no free copy: it starts by itself once one is given back.
      if (owner !== undefined && copyWaits(owner))
        return copyWaitsWords(owner.lane?.detail ?? null);
      return waitsFor.length === 0 ? "not started" : `not started, after ${waitsFor.join(", ")}`;
    case "working":
      return personStopped(task)
        ? "a person stopped it: only a person takes it up again, leave it as it is"
        : task.midway === null
          ? "its turn ended without a report"
          : `its turn ended without a report (${task.midway.why})`;
    case "blocked":
      return task.report?.question == null ? "blocked" : `asks: ${task.report.question.trim()}`;
    case "rework":
      return task.wait?.on === "conflict"
        ? "conflicts to resolve in its copy"
        : task.wait?.on === "check-failed"
          ? "its check failed"
          : reason === ""
            ? "sent back"
            : `sent back: ${reason}`;
    case "review":
      return "waits for your review";
    case "ready":
      return "built and checked, not landed";
    case "parked":
      return reason === "" ? "stopped" : `stopped: ${reason}`;
    default:
      return task.state;
  }
};

/**
 * The lead's wake while its run has pieces not finished and nothing moves any of them: nobody has
 * a turn, nothing is under way, and nothing waits on the person or the Mate. Each piece and where
 * it stands, and the lead's ways on.
 */
export const standsStillCard = (state: CrewState, pieces: ReadonlyArray<TaskRecord>): SentCard => {
  const title = "Nobody is working and nothing starts by itself";
  const why =
    "The run is on and has pieces not finished, but no crewmate has a turn, nothing is under " +
    "way and nothing waits on the person or the Mate.";
  return {
    text: lines(title, [
      why,
      "Not finished:",
      ...pieces.map(
        (task) =>
          `- Piece ${task.number} “${task.title}” (@${task.owner}): ${standsAt(state, task)}`,
      ),
      "",
      "Move it on:",
      "- Tell a crewmate how to go on with its open piece: crew_message.",
      "- Try a stopped piece again: crew_retry with its number.",
      "- Change the plan: crew_edit, crew_withdraw or crew_propose.",
      "- Finish the run with crew_finish if the brief is met.",
      "If none of these moves it on, end your turn saying why in one or two sentences: the person " +
        "reads them and tells you how to go on.",
    ]),
    card: { kind: "message", taskId: null, number: null, title, why, doneWhen: null, links: [] },
  };
};

/** The lead's wake for what a crewmate told it ahead of its report (`TaskRecord.tells`). */
export const toldCard = (task: TaskRecord, told: ReadonlyArray<string>): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · @${task.owner} tells you`, [
    ...told,
    "",
    `@${task.owner} goes on with the piece and waits for no answer. Do what it asks for: a piece ` +
      "of its own with crew_propose, a word to a crewmate with crew_message, or nothing.",
  ]),
  card: taskCardOf(task, "message", told.join("\n\n"), {
    links: [{ kind: "crewmate", handle: task.owner }],
  }),
});

/** The lead's wake for a piece its builder has worked on for `hours` (`longPiece`): cut it, or let it go on. */
export const longPieceCard = (task: TaskRecord, hours: number): SentCard => {
  const why =
    `@${task.owner} has been at work on it for ${hours} hours and nothing of it is in the landed ` +
    "code yet.";
  return {
    text: lines(`Piece ${task.number} “${task.title}” · at work for ${hours} hours`, [
      why,
      `Read what it has with crew_diff (handle ${task.owner}). If that is already better than the ` +
        `landed code and breaks nothing, tell @${task.owner} with crew_message to report it done ` +
        "now, and give what is left a piece of its own with crew_propose.",
      "If it is truly one thing that cannot go in by halves, let it go on: end your turn.",
    ]),
    card: taskCardOf(task, "message", why, {
      links: [{ kind: "crewmate", handle: task.owner }],
    }),
  };
};

/** Who answers a crewmate: the lead by its handle, its Mate in the conversation named, or the person. */
type Answerer = { readonly lead: string } | { readonly mate: ConversationId } | "person";

/** An answer to a crewmate's question. */
export const answerCard = (task: TaskRecord, from: Answerer, answer: string): SentCard => {
  const heading = (whose: string) => `Piece ${task.number} “${task.title}” · ${whose}`;
  if (from !== "person" && "lead" in from) {
    return {
      text: lines(heading(`answer from @${from.lead}`), [
        answer.trim(),
        "",
        "If you now only wait for another piece, report progress with its number in after and end " +
          "your turn: its landing starts your next one. " +
          "If the question is still open, report blocked again: it then goes to the person. Stop " +
          "there; their answer arrives as a message.",
      ]),
      card: taskCardOf(task, "answer", answer.trim(), {
        links: [{ kind: "crewmate", handle: from.lead }],
      }),
    };
  }
  return {
    text: lines(heading(from === "person" ? "answer" : "answer from your Mate"), [answer.trim()]),
    card: taskCardOf(task, "answer", answer.trim(), {
      links: from === "person" ? [] : [{ kind: "conversation", conversationId: from.mate }],
    }),
  };
};

/** The lead's message to a crewmate about its open piece. */
/** Into the running turn of a builder whose piece the lead accepted meanwhile: an edit would stop its landing. */
export const acceptedCard = (task: TaskRecord, by: string): SentCard => {
  const words =
    `Piece ${task.number} ${CREW_NOTE_OPENS.accepted} and goes in once this turn ends, so end it ` +
    "now, with no new report. An edit made after its check stops the landing: if you changed " +
    "anything since your report, keep that as a patch outside the tracked files for a later piece " +
    "and put the files back as you reported them.";
  return {
    text: lines(`Piece ${task.number} “${task.title}” · accepted by @${by}`, [words]),
    card: taskCardOf(task, "message", words, { links: [{ kind: "crewmate", handle: by }] }),
  };
};

export const messageCard = (task: TaskRecord, from: string, message: string): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · message from @${from}`, [message.trim()]),
  card: taskCardOf(task, "message", message.trim(), {
    links: [{ kind: "crewmate", handle: from }],
  }),
});

/** The Mate's own words to a crewmate on its piece, which it did not ask for. */
export const mateWordsCard = (
  task: TaskRecord,
  mate: ConversationId | undefined,
  words: string,
): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · from your Mate`, [
    words.trim(),
    "",
    "Your piece stands as it is: use this where it helps and go on.",
  ]),
  card: taskCardOf(task, "message", words.trim(), {
    links: mate === undefined ? [] : [{ kind: "conversation", conversationId: mate }],
  }),
});

/**
 * Others' pieces that landed in the code a piece under way goes into: the piece takes them in when
 * it reports done, before its check, or sooner when its builder asks (`crew_take_landed`), so it
 * builds on them rather than on what it started from.
 */
export const landedWords = (landed: ReadonlyArray<Omit<LandedMeanwhile, "taskId">>): string =>
  [
    ...landed.map(crewLandedLine),
    "Landed code comes into your copy when you report done, before its check. If your piece needs it sooner, or your last checks should cover it, take it in with crew_take_landed before you run them and stop your turn.",
  ].join("\n");

/**
 * What a builder's next turn says its copy took in, once the code landed meanwhile that it asked
 * for (`crew_take_landed`) is merged: there, or nothing new, and the setup to run again when a
 * lockfile came with it (a check would have run it).
 */
export const takenLandedWords = (
  merged: { readonly _tag: "merged" | "current"; readonly lockfileChanged?: boolean },
  setup: string | null,
): string =>
  merged._tag === "current"
    ? `${CREW_NOTE_OPENS.tookNothing} that your copy lacks, so it already holds all the code your piece goes into.`
    : `${CREW_NOTE_OPENS.took}, so build on it.` +
      (merged.lockfileChanged === true && setup !== null
        ? ` A lockfile changed with it: run ${setup} in your copy first.`
        : "");

/** Landings told at once into the turn a piece under way is running. */
export const landedCard = (
  task: TaskRecord,
  landed: ReadonlyArray<Omit<LandedMeanwhile, "taskId">>,
): SentCard => ({
  text: lines(`Piece ${task.number} “${task.title}” · landed meanwhile`, [landedWords(landed)]),
  card: taskCardOf(task, "message", landedWords(landed), {
    links: landed.map((piece) => ({ kind: "crewmate" as const, handle: piece.handle })),
  }),
});

/**
 * The crew's new task, told to its lead as the run for it begins: drawn as the crew's card in the
 * lead's conversation, never as the person's own words.
 */
export const goalCard = (goal: string): SentCard => ({
  text: `Plan and run the crew's new task: ${goal}`,
  card: {
    kind: "goal",
    taskId: null,
    number: null,
    title: goal,
    why: "The crew's new task: plan it and run it.",
    doneWhen: null,
    links: [],
  },
});

const noticeCard = (
  kind: CrewCard["kind"],
  title: string,
  text: string,
  host: string,
): SentCard => ({
  text: lines(title, [text]),
  card: {
    kind,
    taskId: null,
    number: null,
    title,
    why: text,
    doneWhen: null,
    links: [{ kind: "host", host }],
  },
});

/** The claim turn after a grant: the dev server runs from the crewmate's copy. */
export const claimStartCard = (
  host: string,
  seat: CrewSeat,
  devServer: DevServerShape,
  workDir: string,
) =>
  noticeCard(
    "claim-start",
    `Show your work on ${host}`,
    `The person lets ${host}'s dev server run from your copy. Run exactly this one command: ` +
      `${showOnDevCommand(host, seat, devServer, workDir)}. Nothing else.`,
    host,
  );

/** How a crewmate's request to show its copy on dev ended without showing it. */
export type ClaimEnding = "no-server" | "unreadable" | "declined" | "timed-out";

const OTHER_WAY =
  "Read your change through and go on with your piece: its check runs as it lands, and the repository's CI runs the tests on the Draft's pull request.";

const CLAIM_ENDINGS: Readonly<Record<ClaimEnding, (host: string) => string>> = {
  "no-server": (host) =>
    `${host} has no dev server to show your copy on. ${OTHER_WAY} ` +
    `Don't ask to show it on ${host} again.`,
  unreadable: (host) =>
    `${host}'s dev server couldn't be read, so your copy isn't shown there. ${OTHER_WAY}`,
  declined: (host) => `The person declined to show your copy on ${host}. ${OTHER_WAY}`,
  "timed-out": (host) => `Your request to show your copy on ${host} timed out. ${OTHER_WAY}`,
};

/** The answer `crew_show_on_dev` promised, when its request ends without a claim turn. */
export const claimAnswerCard = (host: string, ending: ClaimEnding) =>
  noticeCard("answer", `Not shown on ${host}`, CLAIM_ENDINGS[ending](host), host);

/**
 * The release turn: *Back to my tree*, a report, or a timeout; after a start that failed, it says
 * why first (`failed`), so the copy is never taken for served.
 */
export const claimReleaseCard = (
  host: string,
  seat: CrewSeat,
  devServer: DevServerShape,
  failed?: string,
) =>
  noticeCard(
    "claim-release",
    `Give ${host} back`,
    (failed === undefined
      ? ""
      : `Your copy did not start on ${host}: ${failed}. Nothing of it was served there. `) +
      `${host}'s dev server goes back to the person's tree. Run exactly this one command: ` +
      `${backToTreeCommand(host, seat, devServer)}. Nothing else.`,
    host,
  );
