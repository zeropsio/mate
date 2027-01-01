/**
 * crewCards — the words of a crewmate's seam lines and the run report.
 *
 * The cards the engine sends a crewmate are built in `engine/cards.ts`. Here:
 *
 * - the **run report**, the one card a run sends the conversation that started it, with the run's
 *   typed receipt for the client and the words the Mate reads under `CREW_REPORT_OPENER`;
 * - the turns that ask the Mate for its own part: a builder's own piece's Draft
 *   (`builderDraftAsk`), what is closed to a crewmate or its copy lacks (`crewMateAsk`), and
 *   work on a copy no Draft has that holds the crew's start (`crewStartHeldAsk`);
 * - a stint's seam line, why its conversation is new (`stintReasonWords`), which the chat shows
 *   verbatim above the stint's first card;
 * - the seam lines no card carries (a landing, a save that reaches the conversation later, a boot
 *   sweep, a piece closed with nothing to land), which are thread activities;
 * - the row of a delivery that never reached its conversation (`crewDeliveryFailed`).
 *
 * @module crewCards
 */
import type { CrewApplyChoice, CrewCard, CrewRunEnd, CrewRunEndReceipt } from "@t3tools/contracts";
import { CREW_CARD_OPENER, CREW_REPORT_OPENER, crewLandedGroups } from "@t3tools/shared/userAsk";

import type { PromptVersions } from "./crewVersions.ts";
import type { CrewAskInto, CrewEffectValues, DeliverCommand } from "./engine/command.ts";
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
const workDescription = (
  end: CrewRunEnd,
  ended: "finished" | "stopped",
  shippedTo: string | undefined,
  pools: Readonly<Record<string, string>>,
  /** Its lead said how it finished (`leadWords`). */
  said: boolean,
): string => {
  switch (end.kind) {
    case "draft":
      return end.drafts
        .map(({ host, branch, head, number }) =>
          number !== undefined
            ? `The crew's work is in Draft #${number} (branch ${branch}) at ${head}. The crew brings your copy of ${branch} there itself, and tells you here if it can't: take nothing in yourself. ${ended === "finished" ? `Hand the Draft over with zerops_workflow action="describe-change" handover=true expectedHead="${head}"` : `Rewrite its working note with zerops_workflow action="describe-change" expectedHead="${head}", without handover: the run did not finish`}. If your copy is not there yet, wait a few seconds and call it again.`
            : branch === shippedTo
              ? `The crew's work on ${JSON.stringify(host)} is pushed as branch ${JSON.stringify(branch)} at ${head}${pools[host] === undefined ? `; ${host} stays on main` : ""}.`
              : `The integrated head on ${JSON.stringify(host)} is ${head} on branch ${JSON.stringify(branch)}.`,
        )
        .join(" ");
    case "no-draft":
      return said
        ? "The run has no changes to describe: tell the person why, from its lead's words below."
        : "The run has no changes to describe.";
    case "not-finished":
      return "The run's work is unfinished.";
    case "unknown":
      return "The run ended in a way this server cannot describe.";
  }
};

/** A run that did not finish says where each landing is, grouped by place in the order met. */
const landedWhere = (places: NonNullable<CrewRunEndReceipt["places"]>): ReadonlyArray<string> =>
  crewLandedGroups(places).map(
    ({ heading, next, tasks }) =>
      `${heading}${next === null ? "" : ` (${next})`}: ${quoted(tasks)}.`,
  );

/**
 * The Board task a finished run was for, as its report tells the Mate: only the Mate opens the
 * Draft that holds the run's work, so only it can link that Draft to the task. Its id is zcp's
 * argument; the person knows the task by its title.
 */
const boardTaskLine = (task: string, goal: string | undefined): string =>
  ` This run was for the Board task${goal === undefined ? "" : ` “${goal}”`}: pass task=${task} to zerops_workflow action="open-change" for the Draft that holds its work; on a Draft already open, open-change again with task=${task} links it. ` +
  "The id is for zcp alone: to the person, name the task by its title.";

/**
 * The crew's brief, whole, as its lead was given it: a run for a Board task works from the task's
 * own words, which the Mate never received as a turn of its own (the crew held the task) and its
 * board read does not tell. The Mate describes the run's work against them.
 */
const briefBlock = (brief: string): string =>
  `\n\nThe crew's brief, the words its lead worked from. Take the work's facts and what its Done when asks from here when you describe the Draft:\n${brief}`;

/** Its lead's own words as it finished the run, whole, which the Mate passes on to the person. */
const leadWords = (summary: string): string =>
  `\n\nIts lead's words as it finished the run:\n${summary}`;

/** What a reader found: its verdict on a piece and its report, or the report of a piece of its own. */
export interface CrewFoundReview {
  readonly number: number;
  readonly title: string;
  readonly reader: string;
  readonly verdict: "accept" | "reject" | null;
  readonly found: string;
  /** The piece changed after this verdict. */
  readonly earlier: boolean;
}

/** What the readers found, whole: what a reader could not see is in it too. */
/** How much of one review the run's report carries: its verdict's opening, never the whole. */
const REVIEW_OPENING = 400;
const openingOf = (found: string): string =>
  found.length <= REVIEW_OPENING ? found : `${found.slice(0, REVIEW_OPENING - 1).trimEnd()}…`;

const reviewWords = (reviews: ReadonlyArray<CrewFoundReview>): string =>
  reviews.length === 0
    ? ""
    : `\n\nWhat its readers found, each by its opening (the whole stands on its piece in the crew's plan); tell the person what is still open:\n${reviews
        .map(
          (each) =>
            `- ${each.reader} ${each.verdict === null ? "reported on" : each.verdict === "accept" ? "accepted" : "sent back"} piece ${each.number} “${each.title}”${each.earlier ? ", before it last changed" : ""}: ${openingOf(each.found)}`,
        )
        .join("\n")}`;

/** What a run's pieces took, added up, for its report. */
export interface CrewRunTook {
  readonly pieces: number;
  readonly rounds: number;
  /** In words: with their builders, again for what a review sent back, and waiting for a verdict. */
  readonly building: string;
  readonly again: string;
  readonly waiting: string;
}

/** Where a run's time went: what shows whether its crew built, or repaired and waited. */
const tookWords = ({ pieces, rounds, building, again, waiting }: CrewRunTook): string =>
  `\n\nWhere the time of its pieces went, added up: ${building} building, ${again} on what reviews sent back, ${waiting} waiting for a check or a verdict, over ${pieces === 1 ? "one piece" : `${pieces} pieces`} in ${rounds === 1 ? "one round" : `${rounds} rounds`} of review. Say it to the person in one short sentence.`;

/** What its reviews left for later and no piece took up, where the run stopped before its end. */
const leftWords = (left: ReadonlyArray<string>): string =>
  left.length === 0
    ? ""
    : `\n\nWhat its reviews kept for later, and nobody took up before it stopped:\n${left.map((each) => `- ${each}`).join("\n")}`;

/** The calls of its crewmates the crew refused, by the tool and the reason, never the call itself. */
export const crewRefusedLines = (
  refusals: ReadonlyArray<{ readonly who: string; readonly tool: string; readonly said: string }>,
): ReadonlyArray<string> => refusals.map(({ who, tool, said }) => `- ${who}, ${tool}: ${said}`);

/**
 * A run the person stopped is theirs to take up again: the Mate offers no restart and no pick-up of
 * its task, which the person stopped on purpose.
 */
const PERSON_STOPPED =
  " The person stopped this run themselves: do what this report asks and nothing more, and never offer to pick its task up again or start it over.";

/**
 * Crews take turns, and a card nobody pressed starts nothing: said where the Mate tells the person
 * what comes next, long after it drew the other crew's card.
 */
const NEXT_CREW =
  " Another crew starts after this one only if the person has pressed its card (crew_read_plan says it is up next): never say that one starts by itself.";

export const returnWords = (
  name: string,
  handle: string,
  answer: CrewEffectValues["crew.copy.release"],
) => {
  if (answer._tag === "lease-ended" || answer._tag === "removed") return "";
  const work =
    answer._tag === "lease-kept"
      ? answer.unsaved
      : answer._tag === "unlanded-commits"
        ? { files: answer.files?.length ?? 0, names: answer.files, commits: answer.commits ?? 0 }
        : undefined;
  if (!work) return `The crew could not give ${name}'s copy back. What it holds is unknown.`;
  const { files, commits } = work;
  const kept = `${name} (@${handle}) kept its copy. It holds`;
  if (!files && !commits)
    return `${kept} work saved nowhere else. Check what it contains before doing anything with it.`;
  const count = commits === 1 ? "one commit" : `${commits} commits`;
  if (!files)
    return `${kept} ${count} saved nowhere else. Check what ${commits === 1 ? "it contains" : "they contain"} and put finished work into the run's Draft.`;
  const names =
    work.names
      ?.slice(0, 3)
      .map((file) => "`" + JSON.stringify(file).slice(1, -1).replaceAll("`", "\\u0060") + "`") ??
    [];
  const more = files - names.length;
  const list =
    names.length === 0 ? "" : `, ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
  const held = `${kept} ${files === 1 ? "one file" : `${files} files`} saved nowhere else${list}`;
  if (commits)
    return `${held}, and ${count}. Put finished work into the run's Draft. Leave any file whose owner you cannot identify and ask the person.`;
  return `${held}. If you cannot tell whose file it is, leave it there and ask the person.`;
};

/** Why a run stopped without the person's Stop, as its report says it. */
const STOP_WHY = {
  "plan-dropped": "the person dropped its plan",
} as const;

/**
 * A run's report: what it was for, what landed and what did not, where its work is, and, for a
 * run for a Board task (`task`), the crew's brief, and for a finished one that task, which the
 * Draft holding its work names.
 */
export const crewRunReport = (
  run: CrewRunEndReceipt & {
    readonly run: string;
    readonly crew: string;
    readonly ended: "finished" | "stopped";
    /** The Board task the run was for, and the crew's brief its lead worked from (`briefBlock`). */
    readonly task?: { readonly id: string; readonly brief?: string } | undefined;
    /** What the run was for: the crew's brief title. */
    readonly goal?: string | undefined;
    /** Why a run stopped that no Stop of the person's stopped. */
    readonly why?: "plan-dropped" | undefined;
    /**
     * The branch of its own a finished run's work in no Draft was pushed to from each tree it landed
     * in, a dev service staying on main: the Mate opens the Draft from it.
     */
    readonly shippedTo?: string | undefined;
    /**
     * The pool of each reported host that is a lease of one, by host; a dev service is absent. A
     * lease keeps its builder's branch, so a branch pushed from it is described from a lease of its
     * own.
     */
    readonly pools?: Readonly<Record<string, string>> | undefined;
    readonly reviews?: ReadonlyArray<CrewFoundReview> | undefined;
    readonly took?: CrewRunTook | undefined;
    readonly left?: ReadonlyArray<string> | undefined;
    /** `crewRefusedLines`'s. */
    readonly refused?: Parameters<typeof crewRefusedLines>[0] | undefined;
  },
): { readonly text: string; readonly card: CrewCard } => {
  const { end, landed } = run;
  const pools = run.pools ?? {};
  // Where each landing stands is the report's word for a run that did not finish alone: a
  // finished run's landings are in the Drafts it names.
  const places =
    end.kind === "not-finished" && run.places !== undefined && run.places.length > 0
      ? run.places
      : undefined;
  const holding = end.kind === "draft" || end.kind === "not-finished" ? end.holding : [];
  const forGoal = run.goal === undefined ? "" : ` for “${run.goal}”`;
  const summary = [
    run.ended === "finished"
      ? `The crew's run${forGoal} finished.`
      : `The crew's run${forGoal} was stopped${run.why === undefined ? "" : `: ${STOP_WHY[run.why]}`}.`,
    ...(run.landed.length === 0
      ? ["Nothing landed."]
      : places !== undefined
        ? landedWhere(places)
        : [`Landed: ${quoted(run.landed)}.`]),
    ...(holding.length === 0
      ? []
      : [`Did not land: ${quoted(holding.map((entry) => entry.task))}.`]),
    workDescription(end, run.ended, run.shippedTo, pools, run.summary !== undefined),
  ].join(" ");
  const refused = crewRefusedLines(run.refused ?? []);
  const said =
    (run.summary === undefined ? "" : leadWords(run.summary)) +
    reviewWords(run.reviews ?? []) +
    leftWords(run.left ?? []) +
    (run.took === undefined ? "" : tookWords(run.took)) +
    (refused.length === 0
      ? ""
      : `\n\nCalls of its crewmates that were refused; tell the person of one the work still lacks:\n${refused.join("\n")}`);
  // A Draft the run worked in holds the crew's work already: its own sentence says what is next.
  const ownTrees =
    end.kind === "draft" ? end.drafts.filter(({ number }) => number === undefined) : [];
  const pushed = ownTrees.filter(({ branch }) => branch === run.shippedTo);
  const integrated = ownTrees.filter(({ branch }) => branch !== run.shippedTo);
  // Only a finished run's work is complete: a stopped run's Draft gets a working note.
  const describe =
    run.ended === "finished"
      ? 'action="describe-change" handover=true'
      : 'action="describe-change" (a working note, without handover: the run did not finish)';
  const shoot =
    'naming the pages that show the landed work in shoot=[{"path":"/…","caption":"what it shows"}]: ';
  const instruction =
    (pushed.length > 0
      ? ` Open its Draft from that branch, which holds the work already: ${pushed
          .map(({ host, branch }) => {
            const pool = pools[host];
            // A lease holds its builder's branch, never the pushed one: a lease of that branch,
            // which stands at its head, opens and pictures the Draft.
            return pool === undefined
              ? `zerops_workflow action="open-change" service=${JSON.stringify(host)} branch=${JSON.stringify(branch)}, then ${describe} for the same service and branch ` +
                  shoot +
                  `zcp pictures them on ${host}, which stands at that branch's head.`
              : `zerops_lease action="acquire" pool=${JSON.stringify(pool)} branch=${JSON.stringify(branch)}, then zerops_workflow action="open-change" service="<the lease alias it returns>", then ${describe} for the same service ` +
                  shoot +
                  `zcp pictures them on that lease. ${host} holds its builder's own branch: never name it for this Draft.`;
          })
          .join(" ")} If zcp answers that no copy serves the Draft, describe it without shoot.${
          pushed.some(({ host }) => pools[host] === undefined)
            ? " Never check the branch out or move a dev service to ship it: crews build on it as it stands."
            : ""
        }`
      : "") +
    (integrated.length > 0
      ? ` Verify each named branch is still at its integrated head before describing its Draft. If a head moved, report the mismatch and skip that Draft. ${integrated
          .map(
            ({ host, branch }) =>
              `Use zerops_workflow ${describe} service=${JSON.stringify(host)} branch=${JSON.stringify(branch)}.`,
          )
          .join(" ")}`
      : "");
  return {
    text: `${CREW_REPORT_OPENER}\n${summary}${
      run.ended === "stopped" && run.why === undefined ? PERSON_STOPPED : ""
    }${instruction}${run.ended === "finished" ? NEXT_CREW : ""}${said}${
      run.ended === "finished" && run.task !== undefined && end.kind === "draft"
        ? boardTaskLine(run.task.id, run.goal)
        : ""
    }${run.task?.brief === undefined ? "" : briefBlock(run.task.brief)}`,
    card: {
      kind: "run-end",
      taskId: null,
      number: null,
      title: "Crew run",
      why: `${summary}${said}`,
      doneWhen: null,
      links: [],
      runEnd: {
        run: run.run,
        ...(run.ask === undefined ? {} : { ask: run.ask }),
        crew: run.crew,
        ...(run.crewName === undefined ? {} : { crewName: run.crewName }),
        end,
        landed,
        ...(run.summary === undefined ? {} : { summary: run.summary }),
        ...(places === undefined ? {} : { places }),
      },
    },
  };
};

/**
 * The turn that has the Mate open the Draft of a run on main at its first landing: the person opens
 * the crew's work there from then on, and the crew brings the Mate's copy to each landing. It stays
 * a working note until the run's report.
 */
export const crewRunDraftAsk = (run: {
  readonly crewName?: string;
  readonly goal?: string | undefined;
  readonly branch: string;
  readonly head: string;
  /** The pool the crew's builders have their copies from. */
  readonly pool: string;
  /** The Board task the run is for. */
  readonly task?: string | undefined;
}): { readonly text: string; readonly card: CrewCard } => {
  const why = `The first work of ${run.crewName ?? "the crew"} is in${run.goal === undefined ? "" : ` for “${run.goal}”`}, and the crew goes on. Open its Draft now, so the person can open the work at any time of the run.`;
  return {
    text:
      `${CREW_REPORT_OPENER}\n${why} ` +
      `It is pushed as branch ${JSON.stringify(run.branch)} at ${run.head}: zerops_lease action="acquire" pool=${JSON.stringify(run.pool)} branch=${JSON.stringify(run.branch)}, run its app on that lease as for any Draft of yours, then zerops_workflow action="open-change" service="<the lease alias it returns>" branch=${JSON.stringify(run.branch)}${run.task === undefined ? "" : ` task=${run.task}`}, then action="describe-change" as its working note, without handover: the crew is not done. ` +
      `The crew brings that copy to each landing itself: change nothing on the branch, take nothing in, and hand the Draft over only when the crew's report on this run asks for it. ` +
      `Then tell the person in one sentence that they can follow the work there.`,
    card: {
      kind: "draft",
      taskId: null,
      number: null,
      title: "The crew's Draft",
      why,
      doneWhen: null,
      links: [],
    },
  };
};

/**
 * The turn that hands a builder's own piece to its Mate once it landed: the Draft is the Mate's to
 * open, at the landing, on a branch of its own, with a working note; the Mate hands it over once,
 * when the person's ask is done. A crewmate opens no Draft.
 */
export const builderDraftAsk = (piece: {
  readonly taskId: string;
  readonly number: number;
  readonly title: string;
  readonly builder: string;
  readonly place: string;
  readonly commit: string;
}): { readonly text: string; readonly card: CrewCard } => {
  const why = `${piece.builder} built “${piece.title}” on ${piece.place}, and it landed as ${piece.commit.slice(0, 7)}. Open a Draft of its own for it.`;
  return {
    text:
      `${CREW_REPORT_OPENER}\n${why} ` +
      `Create a new branch at ${piece.commit} on ${JSON.stringify(piece.place)} and push it; that branch holds this work alone. ` +
      `Then use zerops_workflow action="open-change" for that branch and service, and action="describe-change" for it as a working note, without handover: it hands nothing over. ` +
      `Once the person's ask is done, describe it again with handover=true: that one handover has HQ check that it builds. ` +
      `${piece.builder} opens no Draft: the Draft is yours. Report the Draft link or the reason you could not open it.`,
    card: {
      kind: "draft",
      taskId: piece.taskId,
      number: piece.number,
      title: piece.title,
      why,
      doneWhen: null,
      links: [],
    },
  };
};

/** The crew as the Mate's tools take it, in the words that name a tool: a Mate may have several. */
const crewArg = (of: { readonly crewName?: string }): string =>
  of.crewName === undefined ? "" : ` crew=${JSON.stringify(of.crewName)}`;

/** How the Mate gives a crewmate what is closed to it: with its answer, since git could take a copied file. */
const MATE_GIVES =
  "Give what it asks: with your platform tools (a variable, a service, a lease, a deploy or a dev server's setup), by reading what it cannot open, or with a tool the person connected for you. " +
  "A picture it has to see goes with your answer, named in its pictures: it then sees it itself, and no words of yours stand in for it. Any other file it only has to read never copy for it: it opens one in a plain folder of your home (a name with no dot before it) itself, so name its path; of one in a hidden folder say in your answer all its question needs. " +
  "Put nothing for the crew into a copy you hold: a changed file there is offered to the person as their own work without a Draft. What must run for the crew goes into a folder outside every checkout. ";

/** Whose the turn's closing words are: the person sees the errand as one closed line (`crewErrands`). */
const closingWords = (asker: string): string =>
  ` What you write here when you are done is for ${asker}, not for the person, who sees one closed line that ${asker} asked: a sentence is enough. ` +
  `What only the person can decide or do, put to them as a question or a card of its own.`;

/** A question of the crew's to its Mate: a turn's words and its card, and how it joins one going. */
interface CrewMateAsk {
  readonly text: string;
  readonly card: CrewCard;
  readonly into: CrewAskInto;
}

/**
 * The turn that asks the Mate for what is closed to a crewmate or its copy lacks: the Mate's duty,
 * never the person's. The Mate gives it, then answers with `crew_answer`, which lets its piece go
 * on. What the Mate may do in a copy is said here, before it reaches for git.
 */
export const crewMateAsk = (piece: {
  /** The crew's name, which the Mate's tools take; absent, it has none. */
  readonly crewName?: string;
  readonly taskId: string;
  readonly number: number;
  readonly title: string;
  readonly handle: string;
  readonly builder: string;
  /** The service its copy is on (a lease's alias, or a dev service); `null` while it has none. */
  readonly host: string | null;
  readonly question: string;
}): CrewMateAsk => {
  const why = piece.question.trim();
  const itsCopy =
    piece.host === null
      ? ""
      : `Its copy on ${piece.host} moves only by the crew's engine: never commit, merge, reset, check out or rebase in it, also when asked, since a copy that loses work the crew saved in it stops its piece. ` +
        `Code the run landed after its piece started ${piece.builder} takes into its copy itself with crew_take_landed, a tool of its own that you don't have: tell it that. ` +
        `A file its app needs you may write into its copy and leave uncommitted, since the crew saves it with its work, except a .env or key file the repository does not ignore, which stops the piece. `;
  const duty =
    MATE_GIVES +
    itsCopy +
    `Then tell ${piece.builder} what you did with crew_answer${crewArg(piece)} piece=${piece.number}; if you cannot give it, say why there. ` +
    `Never ask the person for it: it is your duty, and ${piece.builder} waits for your answer.`;
  return {
    text: `${CREW_REPORT_OPENER}\n${piece.builder} waits on you, at work on “${piece.title}” (piece ${piece.number}): ${why}\n${duty}${closingWords(piece.builder)}`,
    into: {
      text: `${CREW_CARD_OPENER}\n${piece.builder} asks you, at work on “${piece.title}” (piece ${piece.number})\n${why}`,
      context: `${duty} Do this before you go on: ${piece.builder} stands still until then.`,
    },
    card: {
      kind: "question",
      taskId: piece.taskId,
      number: piece.number,
      title: piece.title,
      why,
      doneWhen: null,
      links: [{ kind: "crewmate", handle: piece.handle }],
    },
  };
};

/**
 * The turn that puts the lead's own question to the Mate: what is closed to it, or the crew needs of
 * the platform. The Mate answers with `crew_tell_lead`; the crew works on meanwhile.
 */
export const crewLeadMateAsk = (ask: {
  readonly crewName?: string;
  readonly handle: string;
  readonly lead: string;
  readonly question: string;
}): CrewMateAsk => {
  const why = ask.question.trim();
  const duty =
    MATE_GIVES +
    `Then answer ${ask.lead} with crew_tell_lead${crewArg(ask)} and own; if you cannot, say why there. When it is for crewmates ${ask.lead} names, name them in also: they have it at once. ` +
    `Never pass it to the person. If it would interrupt the crew or lose any of its work, leave it as it is and tell ${ask.lead} that.`;
  const asks = `${ask.lead}, the lead of ${ask.crewName ?? "the crew"}, asks you`;
  return {
    text: `${CREW_REPORT_OPENER}\n${asks}: ${why}\n${duty}${closingWords(ask.lead)}`,
    into: { text: `${CREW_CARD_OPENER}\n${asks}\n${why}`, context: duty },
    card: {
      kind: "question",
      taskId: null,
      number: null,
      title: `${ask.lead} asks`,
      why,
      doneWhen: null,
      links: [{ kind: "crewmate", handle: ask.handle }],
    },
  };
};

/**
 * The turn that tells the Mate its own copy of the run's Draft stayed behind what the crew handed
 * the Draft (`mateCopyWords`): the Draft's address runs that copy, which only the Mate may move.
 */
export const crewMateCopyBehind = (behind: {
  readonly branch: string;
  readonly head: string;
  readonly words: string;
}): { readonly text: string; readonly card: CrewCard } => ({
  text:
    `${CREW_REPORT_OPENER}\n${behind.words} ` +
    `That copy is yours: bring it to ${behind.head.slice(0, 7)} of ${behind.branch} without losing work of yours in it, and see that its dev server runs that code, so the person who opens the Draft sees what landed. ` +
    `Never ask the person for it.`,
  card: {
    kind: "question",
    taskId: null,
    number: null,
    title: "Your copy of the Draft is behind",
    why: behind.words,
    doneWhen: null,
    links: [],
  },
});

/**
 * The turn that asks the Mate to clear a builder's copy the crew's start waits on: it holds work no
 * Draft has, which only the Mate may land or discard (the person can do neither). The Mate does it
 * with its own tools, then sends the start on with `crew_start_again`.
 */
export const crewStartHeldAsk = (held: {
  readonly crewName?: string;
  /** What the run is for: its goal, else the crew's name. */
  readonly goal: string;
  /** Where the run works: its Draft's title, or main. */
  readonly code: string;
  readonly handle: string;
  readonly builder: string;
  readonly host: string;
  /** The copy's directory in the tree on `host`; absent: the tree itself holds the work. */
  readonly copy: string | undefined;
  /** What it holds (`heldWorkWords`). */
  readonly work: string;
}): { readonly text: string; readonly card: CrewCard } => {
  const where =
    held.copy === undefined
      ? `${held.builder}'s copy, the repository on ${held.host},`
      : `${held.builder}'s copy, the worktree ${held.copy} of the repository on ${held.host},`;
  return {
    text:
      `${CREW_REPORT_OPENER}\nThe crew's run for “${held.goal}” waits on you before it starts: ${where} holds work that is in no Draft yet (${held.work}). ` +
      `Look at it with your own tools there and decide: land it into ${held.code} if it belongs there, or discard it. ` +
      `Then call crew_start_again${crewArg(held)}, and the crew's start goes on. Never ask the person: they can do neither.`,
    card: {
      kind: "question",
      taskId: null,
      number: null,
      title: `${held.builder}'s copy holds work in no Draft`,
      why: held.work,
      doneWhen: null,
      links: [{ kind: "crewmate", handle: held.handle }],
    },
  };
};

/**
 * A delivery that never reached its conversation, for the person's *Needs you* row: what did
 * not arrive where, and what they can do. The row names the crewmate it was for, or the lead for
 * one the crew sent to no crewmate, so a crewmate's line says only what happened. Why it failed
 * stays with its effect, for diagnosis: a person reads none of it.
 */
export const crewDeliveryFailed = (delivery: {
  readonly handle: string | null;
  /** `false`: the delivery named no conversation to reach. */
  readonly named: boolean;
  readonly command: DeliverCommand;
}): string => {
  const { command } = delivery;
  if (!delivery.named) return "Something the crew sent named no conversation. Nothing waits on it.";
  switch (command._tag) {
    case "Hold":
      return command.held
        ? "The conversation that set up the crew didn't wait while the crew started. Nothing waits on it."
        : "The conversation that set up the crew wasn't told the crew is ready, so what you write there waits.";
    case "Send":
      if (delivery.handle === null) {
        return command.card?.kind === "draft"
          ? "A builder's work didn't reach the conversation that opens its Draft."
          : command.card?.kind === "question"
            ? "What it asked its Mate for didn't reach the Mate's conversation."
            : "The run's report didn't reach the conversation that started it.";
      }
      return command.principal.kind === "person"
        ? "Your message didn't reach it. Write it again in its chat."
        : "A turn the crew sent it didn't arrive. Write to it to carry its work on.";
    case "Stop":
      return "The Stop didn't reach its turn. Stop it again if it still runs.";
    case "RotateSession":
      return "Its new session didn't open; it goes on in the one it has.";
    case "AssignAgent":
      return "Its new agent didn't take over; it still runs on the one it had.";
    case "Archive":
      return "Its chat wasn't archived.";
    case "Seam":
      return "A line for its chat didn't arrive. Nothing waits on it.";
  }
};
