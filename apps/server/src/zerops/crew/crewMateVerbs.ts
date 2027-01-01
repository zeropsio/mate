/**
 * crewMateVerbs — which press a Mate's verb on its own crew is, and whom it acts for.
 *
 * A Mate tells its crew's lead, stops its crew's run, finishes it, changes its crewmates or removes a
 * crew only when the person asks it to in conversation; starting a run stays the person's press on the crew-run card. So a verb acts
 * for the person whose own message runs the calling turn, as that person's press: the same
 * command, judged at the same door and decided the same way as their press on the crew's card. A
 * turn nobody at the keyboard asked for (a crew's report, another Mate's message, a task, a wake)
 * never stops or finishes the crew, and neither does the crew's own work: a crewmate's thread has
 * no verb.
 * Reading the crew's plan presses nothing, so any turn may read it (`crewPlanWords`). And every
 * turn hears each crew's open run in a line (`crewOpenRunLines`), whoever opened it, since a run the
 * person started from the Board or the crew's card tells the Mate nothing until its report.
 *
 * Three verbs are the Mate's own, which the crew's own turn in the Mate's conversation carries:
 * telling the lead a fact of its own (a file it made for a piece, a tool it set up), and with it the
 * crewmates it is for, marked as the
 * Mate's and never as the person's words, also from the Mate's own wakes; answering a piece that asked it for what is closed to it or its copy lacks (`asks`), as the person's answer press
 * does, for whom that turn runs, and only a piece that asks the Mate; and sending on a start that
 * waited on it to clear a builder's copy (`startAgain`), which the engine refuses where none waits.
 *
 * @module crewMateVerbs
 */
import { crewPieceRead, crewRunWorkOf } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import { crewRunRead } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewNeedOf, crewPlannedPieces } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import {
  CREW_LIMIT_PRESS,
  crewLimitWords,
  crewRefusalSentence,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import {
  type CrewAttention,
  type CrewCommand,
  type Principal,
  type CrewLandingMode,
  type CrewLogin,
  type CrewSnapshot,
  type CrewTask,
  recordedPersonId,
} from "@t3tools/contracts";

import type { TurnPrincipal } from "../ZeropsTurnAdmission.ts";
import { crewRefusedLines } from "./crewCards.ts";
import type { CrewMateVerb } from "./crewSeams.ts";

export type CrewPressPrincipal = TurnPrincipal & { readonly askedBy?: string | null };

export const crewPrincipal = (principal: CrewPressPrincipal): Principal => {
  if (principal.kind !== "session") return principal;
  const { subject, askedBy } = principal;
  return { kind: "person", subject, ...(askedBy === undefined ? {} : { askedBy }) };
};

export type CrewMatePress =
  | {
      readonly kind: "press";
      readonly press: CrewCommand;
      readonly as: Extract<CrewPressPrincipal, { readonly kind: "session" | "crew" }>;
      /** What the model reads back once the crew took the press. */
      readonly done: string;
    }
  | { readonly kind: "refused"; readonly text: string }
  /** The crew's plan, read: no press. */
  | { readonly kind: "read" }
  /** A change of the crew's crewmates (`crewMateChange`), as the person's Apply. */
  | {
      readonly kind: "change";
      readonly change: Extract<CrewMateVerb, { readonly verb: "change" }>;
      readonly as: Extract<CrewPressPrincipal, { readonly kind: "session" }>;
    };

const NOBODY_ASKED =
  "Only the person's own message in this conversation can ask this of the crew, and this turn " +
  "is not one. Tell the person; they can do it on the crew's card.";

/** Work told to a crew with no run on: the lead may plan it, and nothing starts it but a run. */
const NO_RUN =
  "no run is on: nobody builds what they ask for and no report comes until the person starts one. What the lead plans of it now stands in the Crew tab, with Start: if they asked only for a plan, say that. If they ask for work, call crew_card now and draw the crew run it describes: its press starts the crew.";

/** A piece that waits for its Mate (`CrewTask.waitsFor`), by its number and crewmate. */
export interface CrewMateAsk {
  readonly number: number;
  readonly handle: string;
  readonly taskId: string;
}

/** A crewmate as the Mate names it. */
export interface CrewmateNamed {
  readonly handle: string;
  readonly name: string;
}

/** What the Mate tells the lead of itself, unasked or to the lead's own question: it redirects nothing. */
const ownFact = (words: string): string =>
  `From your Mate itself, not from the person, so your goal and plan stand:\n\n${words}`;

/** The person's words as the lead reads them: from the Mate, on the person's behalf. */
const relayed = (words: string): string =>
  `From your Mate, passing on what the person asked in its conversation:\n\n${words}`;

/**
 * The press `verb` is when `asker` runs the calling turn (`turnPrincipalOf` of its run, `null`
 * when nothing runs there), `crewRun` is the run the crew is on or starting, if any, `asks` the
 * pieces that wait for the Mate, and `upNext` what takes the crew's waiting start off, if one waits.
 */
export const crewMatePress = (
  verb: Exclude<CrewMateVerb, { verb: "returnCopy" }>,
  asker: CrewPressPrincipal | null,
  crewRun: string | null,
  asks: ReadonlyArray<CrewMateAsk>,
  upNext?: string,
  crewmates: ReadonlyArray<CrewmateNamed> = [],
): CrewMatePress => {
  if (verb.verb === "read") return { kind: "read" };
  if (verb.verb === "answer") return mateAnswer(verb, asker, asks);
  if (verb.verb === "startAgain") {
    if (asker === null || (asker.kind !== "session" && asker.kind !== "crew")) {
      return { kind: "refused", text: NOBODY_ASKED };
    }
    return {
      kind: "press",
      press: { _tag: "startAgain" },
      as: asker,
      done: "The crew's start goes on: its builders' copies go to the run's code again. If one still holds work, you are asked again.",
    };
  }
  if (verb.verb === "tell" && (verb.own === true || asker?.kind !== "session")) {
    return mateTells(verb, asker, crewmates);
  }
  if (verb.verb === "tell" && verb.also !== undefined) {
    return {
      kind: "refused",
      text: "The person's words go to the lead alone, who gives out the work. Leave also out, or give own when the words are yours.",
    };
  }
  if (asker === null || asker.kind !== "session") return { kind: "refused", text: NOBODY_ASKED };
  switch (verb.verb) {
    case "change":
      return { kind: "change", change: verb, as: asker };
    case "removeCrew":
      return crewRun === null
        ? {
            kind: "press",
            press: { _tag: "removeCrew" },
            as: asker,
            done: "The crew is gone, and so is a task of its that waited its turn.",
          }
        : {
            kind: "refused",
            text: "The crew is at work. Stop its run first with crew_stop_run, if the person wants that too, then remove it.",
          };
    case "tell":
      return {
        kind: "press",
        press: { _tag: "tell", text: relayed(verb.words), mentions: [] },
        as: asker,
        done:
          crewRun === null
            ? `The lead has the person's words, but ${NO_RUN}`
            : "The lead has the person's words. Its answer reaches the crew's card and its report.",
      };
    case "stop":
    case "finish":
      if (crewRun === null && verb.verb === "stop" && upNext !== undefined) {
        return {
          kind: "press",
          press: { _tag: "dropUpNext", key: upNext },
          as: asker,
          done: "The crew's task no longer waits its turn: nothing starts for it. Its card can start it again.",
        };
      }
      if (crewRun === null) {
        return {
          kind: "refused",
          text: "The crew has no run on, so there is nothing to " + verb.verb + ".",
        };
      }
      return {
        kind: "press",
        press: { _tag: verb.verb, runId: crewRun },
        as: asker,
        done:
          verb.verb === "stop"
            ? "The crew's run is stopping. Its report comes to the conversation that started it."
            : "The crew's run is finishing. Its report, with what landed, comes to the conversation that started it.",
      };
  }
};

/**
 * The Mate's own words for the lead, as the crew's turn for whom the calling turn runs, never as
 * that person's press: they answer no question the lead has with the person. A task's or another
 * Mate's turn runs for nobody here, so it tells the crew nothing.
 */
const mateTells = (
  { words, also = [] }: Extract<CrewMateVerb, { readonly verb: "tell" }>,
  asker: CrewPressPrincipal | null,
  crewmates: ReadonlyArray<CrewmateNamed>,
): CrewMatePress => {
  if (asker === null || asker.kind === "task" || asker.kind === "mate") {
    return { kind: "refused", text: NOBODY_ASKED };
  }
  const readers: Array<string> = [];
  for (const name of also) {
    const asked = name.replace(/^@/u, "").toLowerCase();
    const reader = crewmates.find(
      (each) => each.handle === asked || each.name.toLowerCase() === asked,
    );
    if (reader === undefined) {
      return {
        kind: "refused",
        text: `The crew has no crewmate ${name}: it has ${crewmates.map((each) => each.name).join(", ")}.`,
      };
    }
    readers.push(reader.handle);
  }
  return {
    kind: "press",
    press: {
      _tag: "tell",
      text: ownFact(words),
      mentions: [],
      ...(readers.length === 0 ? {} : { also: { handles: readers, text: words } }),
    },
    as: {
      kind: "crew",
      ...(asker.askedBy === undefined ? {} : { askedBy: asker.askedBy }),
      startedBy: asker.kind === "session" ? recordedPersonId(asker.subject) : asker.startedBy,
    },
    done:
      readers.length === 0
        ? "The lead has it, as from you. Its answer reaches the crew's card and its report."
        : `The lead has it, as from you, and so has ${readers.map((handle) => `@${handle}`).join(" and ")} on the piece it works on. The lead is told of anyone it could not reach there, and passes it on.`,
  };
};

/** What reaches a piece that waits for no answer: the lead, who passes it on. */
const TELL_LEAD =
  "If its builder still needs the words, call crew_tell_lead and name the piece in them: with own true when they are yours, without it when the person asked you to pass them on.";

/** The Mate's own answer to a piece that asked it, in the crew's turn or the person's. */
const mateAnswer = (
  verb: Extract<CrewMateVerb, { readonly verb: "answer" }>,
  asker: CrewPressPrincipal | null,
  asks: ReadonlyArray<CrewMateAsk>,
): CrewMatePress => {
  const asked = asks.find((ask) => ask.number === verb.piece);
  if (asked === undefined) {
    return {
      kind: "refused",
      text:
        asks.length === 0
          ? `No piece of the crew waits for your answer now: piece ${verb.piece} went on without it. ${TELL_LEAD}`
          : `Piece ${verb.piece} doesn't wait for your answer; ${asks.map((ask) => `piece ${ask.number}`).join(", ")} ${asks.length === 1 ? "does" : "do"}. ${TELL_LEAD}`,
    };
  }
  if (asker === null || (asker.kind !== "session" && asker.kind !== "crew")) {
    return { kind: "refused", text: NOBODY_ASKED };
  }
  return {
    kind: "press",
    press: {
      _tag: "answer",
      handle: asked.handle,
      taskId: asked.taskId,
      text: verb.words,
    },
    as: asker,
    done: `@${asked.handle} has your answer and goes on with piece ${asked.number}.`,
  };
};

/**
 * What a crewmate runs on, by its agent's name and never its login's: a login's label can name the
 * account of the person who signed it in.
 */
const agentOf = (login: CrewLogin | undefined): string =>
  login?.agent === undefined ? "its agent" : ZEROPS_AGENT_NAMES[login.agent];

/**
 * A usage limit as the Mate reads it: whose plan, how much of it is left, when it renews and what
 * the person can press.
 */
const limitWords = (
  limit: NonNullable<CrewAttention["limit"]>,
  crewmates: CrewSnapshot["crewmates"],
): string => {
  const agent = agentOf(crewmates.find((mate) => mate.login.id === limit.login)?.login);
  const renews =
    limit.resetsAt === null ? "when it renews is not known" : `it renews at ${limit.resetsAt}`;
  const press = limit.stop === undefined ? "" : `, or press ${CREW_LIMIT_PRESS.keepGoing} there`;
  return `${crewLimitWords({ ...limit, resetsAt: null }, agent, "24-hour")}; ${renews}. The person can move the work to another agent on the crew's card${press}`;
};

const LANDS: Readonly<Record<CrewLandingMode, string>> = {
  person: "a finished piece waits for the person to add it",
  lead: "a finished piece goes in once the lead accepts it",
  check: "a finished piece goes in once its check passes",
};

/**
 * Whether the crew moves now, from its pulse alone: a piece reads `working` also while nobody works
 * on it, so its state never says it. `null` where no run is on.
 */
const crewMovesWords = (crew: CrewSnapshot): string | null => {
  const pulse = crew.pulse;
  if (pulse === undefined) return null;
  if (pulse.kind === "still")
    return "nobody is working on it now and nothing moves it until its lead is woken or someone acts";
  if (pulse.kind === "works") {
    const names = pulse.who.map(
      (handle) =>
        crew.crewmates.find((mate) => mate.handle === handle)?.displayName ?? `@${handle}`,
    );
    return names.length > 0 ? `at work now: ${names.join(", ")}` : "its next step is under way";
  }
  switch (pulse.on) {
    case "update":
      return "nobody is working on it now: it waits for this Mate's update";
    case "mate":
      return "nobody is working on it now: it waits for you";
    case "limit":
      return "nobody is working on it now: it is at a usage limit";
    case "paused":
      return "nobody is working on it now: it is paused";
    case "crew":
      return "it waits for another crew's turn to end";
    case "you":
      return "nobody is working on it now: it waits for the person";
    default:
      return "nobody is working on it now";
  }
};

/** How a piece that does not move stands: its question and who has it, or a turn that ended short. */
const pieceStuckWords = (crew: CrewSnapshot, task: CrewTask): string | null => {
  const asked = (who: string) =>
    `blocked, it waits for ${who}${task.question === null ? "" : `: “${clip(task.question)}”`}`;
  const stopped = (has: string) =>
    `stopped, ${has}${task.reason === null ? "" : `: ${clip(task.reason)}`}`;
  switch (task.standing) {
    case "asks-mate":
      return asked("your crew_answer");
    case "asks":
      return asked("the person");
    case "asks-lead":
      return asked("its lead");
    case "with-lead":
      return stopped("its lead has it next");
    case "broke":
      return stopped("it waits for the person");
    case "started": {
      // A working pulse that names nobody is a turn on its way, or the crew's own step.
      const coming = crew.pulse?.kind === "works" && crew.pulse.who.length === 0;
      return crew.pulse === undefined || coming
        ? null
        : "begun and not done, and its builder has no turn running now";
    }
    default:
      return null;
  }
};

const LONGEST_STUCK = 240;
const clip = (words: string): string => {
  const line = words.replace(/\s+/gu, " ").trim();
  return line.length > LONGEST_STUCK ? `${line.slice(0, LONGEST_STUCK - 1)}…` : line;
};

/** What only the engine's record holds: each crewmate's check, and the run's refused calls. */
export interface CrewEngineRead {
  readonly checks: Readonly<Record<string, string | null>>;
  readonly refused: ReadonlyArray<{
    readonly who: string;
    readonly tool: string;
    readonly said: string;
  }>;
}
const NOTHING_MORE: CrewEngineRead = { checks: {}, refused: [] };

/**
 * The crew as the Mate reads it: whether it moves, its run, each piece in order with its state, its
 * builder and the pieces it still waits for, what each crewmate runs on, and what waits on the
 * person, a usage limit with its plan. Every fact comes from the
 * crew's snapshot (`crewSnapshotOf`), the projection the crew's card and the Crew tab draw.
 */
export const crewPlanWords = (
  crew: CrewSnapshot,
  engine: CrewEngineRead = NOTHING_MORE,
): string => {
  if (crew.crew === null) return "This Mate has no crew.";
  const named = (handle: string | null) =>
    handle === null
      ? "the crew"
      : (crew.crewmates.find((mate) => mate.handle === handle)?.displayName ?? `@${handle}`);
  const byId = new Map(crew.board.tasks.map((task) => [task.id, task]));
  const { active: run, phase } = crewRunRead(crew);
  const where =
    run?.draft !== undefined
      ? `, in Draft #${run.draft.number} (branch ${run.draft.branch})`
      : run?.lands !== undefined && run.lands.length > 0
        ? `, landing in ${run.lands
            .map(({ host, branch }) => `${host}'s tree${branch === null ? "" : ` on ${branch}`}`)
            .join(" and ")}`
        : "";
  const planned = crewPlannedPieces(crew);
  const runLine =
    phase === "starting"
      ? "The crew is starting a run."
      : phase === "up-next"
        ? "The crew is up next."
        : run === null
          ? planned.length === 0
            ? "No run is on: the crew works on what it is given."
            : `No run is on, and the lead's plan starts only in one: ${planned.map((task) => `piece ${task.number}`).join(", ")} ${planned.length === 1 ? "waits" : "wait"} until a run starts: draw the crew run crew_card gives you, whose press starts it.`
          : `The run is ${phase.replaceAll("-", " ")}${run.reason === null ? "" : ` (${run.reason})`}${where}; ${LANDS[run.options.landing]}.`;
  const pieces = crew.board.tasks
    .filter((task) => {
      const { discarded, leftByStop } = crewPieceRead(task);
      return !discarded || (leftByStop && run === null);
    })
    .map((task) => {
      if (crewPieceRead(task).leftByStop)
        return `- Piece ${task.number} “${task.title}”: ${named(task.owner)}, not started when its run stopped`;
      const waits = task.dependsOn
        .map((id) => byId.get(id))
        .filter((dependency) => dependency !== undefined)
        .filter((dependency) => !crewPieceRead(dependency).finished)
        .map((dependency) => `piece ${dependency.number}`);
      return `- Piece ${task.number} “${task.title}”: ${named(task.owner)}, ${pieceStuckWords(crew, task) ?? crewPieceRead(task).stage}${waits.length > 0 ? `, waits for ${waits.join(", ")}` : ""}`;
    });
  const needs = crew.attention.map((row) => {
    const task = row.taskId === null ? undefined : byId.get(row.taskId);
    if (row.limit !== undefined) {
      const held = row.limit.handles ?? (row.handle === null ? [] : [row.handle]);
      return `- ${held.map(named).join(", ")}: ${row.kind}: ${limitWords(row.limit, crew.crewmates)}`;
    }
    return `- ${named(row.handle)}${task === undefined ? "" : ` on piece ${task.number}`}: ${row.kind}${row.text === null ? "" : `: ${row.text}`}`;
  });
  const crewmates = crew.crewmates.map(
    (mate) =>
      `- ${mate.displayName} (@${mate.handle}, ${mate.kind}): ${agentOf(mate.login)}, ${mate.model ?? "its default model"}${mate.effort === null ? "" : `, effort ${mate.effort}`}${engine.checks[mate.handle] ? `, checked with: ${engine.checks[mate.handle]}` : ""}`,
  );
  // A start held on the Mate is the Mate's own to clear (`crew_start_again`), never the person's.
  const held = crew.starting?.held ?? [];
  const startLine =
    held.length === 0
      ? []
      : [
          `The crew's start waits on you: ${held.map((each) => `${named(each.handle)}'s copy`).join(" and ")} holds work that is in no Draft yet. Land it into the Draft or discard it, then call crew_start_again.`,
        ];
  const moves = crewMovesWords(crew);
  return [
    runLine,
    ...(moves === null ? [] : [`Now: ${moves}.`]),
    ...startLine,
    "Pieces:",
    ...(pieces.length === 0 ? ["- none"] : pieces),
    "Crewmates:",
    ...crewmates,
    "Waiting on the person:",
    ...(needs.length === 0 ? ["- nothing"] : needs),
    ...(engine.refused.length === 0
      ? []
      : ["Calls refused in this run:", ...crewRefusedLines(engine.refused)]),
  ].join("\n");
};

/**
 * A crew's open run as each turn of its Mate hears it, one line: the crew, its task, where the run
 * stands by the count its card shows (`CrewSnapshot.work`), whether anybody works on it now and each
 * piece that is stuck, and the first thing it waits on the
 * person for in the words its card says it (`crewNeedOf`). A start still bringing its copies to the
 * code, or up next behind another crew, is open too. Never the plan itself: `crew_read_plan` reads
 * it. `null` while the crew holds no run.
 */
export const crewOpenRunLine = (crew: CrewSnapshot): string | null => {
  if (crew.status !== "applied" || crew.crew === null) return null;
  const name = `Your crew "${crew.crew.name}"`;
  const title = crew.crew.briefTitle.trim();
  const task = (titled: string, board: string | undefined) =>
    `${titled === "" ? "its goal" : `"${titled}"`}${board === undefined ? "" : ` (Board task ${board})`}`;
  const need = crewNeedOf(crew.attention, crew.crewmates);
  const waits = need === null ? "" : `; waits on the person: ${need}`;
  if (crew.starting !== undefined) {
    const stands =
      (crew.starting.held ?? []).length > 0
        ? "it waits on you to clear a builder's copy, then crew_start_again"
        : "its builders' copies are getting the code";
    return `${name} is starting a run on ${task(title, crew.starting.task)}: ${stands}${waits}.`;
  }
  const { active: run, phase } = crewRunRead(crew);
  if (run !== null) {
    const { tasks, count } = crewRunWorkOf(crew, run);
    const { inCode, total } = count ?? { inCode: 0, total: 0 };
    const proposed = crew.work?.proposed ?? 0;
    const stands = [
      ...(phase === "running" ? [] : [phase.replaceAll("-", " ")]),
      ...(total === 0
        ? []
        : [`${inCode} of ${total} ${total === 1 ? "piece" : "pieces"} in the code`]),
      ...(proposed === 0
        ? []
        : [`${proposed} proposed ${proposed === 1 ? "piece waits" : "pieces wait"} for a yes`]),
      ...(total + proposed === 0 ? ["no pieces planned yet"] : []),
    ].join(", ");
    const moves = crewMovesWords(crew);
    const stuck = tasks.flatMap((piece) => {
      const words = pieceStuckWords(crew, piece);
      return words === null ? [] : [`; piece ${piece.number} is ${words}`];
    });
    const now = `${moves === null ? "" : `; ${moves}`}${stuck.join("")}`;
    const draft = run.draft === undefined ? "" : `, in Draft #${run.draft.number}`;
    return `${name} has a run open on ${task(title, run.from?.task)}${draft}: ${stands}${now}${waits}.`;
  }
  const upNext = crew.upNext;
  if (upNext === undefined) {
    const missed = crew.missedTurn?.why;
    return missed === undefined
      ? null
      : `${name} waited for its turn and could not start: ${crewRefusalSentence("wrong-state", missed)} Clear what you can yourself, then draw its card again with crew_card.`;
  }
  const behind = upNext.behind === undefined ? "" : ` once crew "${upNext.behind}" ends its turn`;
  return `${name} starts a run on ${task(upNext.task ?? title, upNext.from?.task)}${behind}.`;
};

/**
 * What the Mate owes a crew with an open run without being asked. It stands with the run rather than
 * only in the tool's description, which an agent that loads its tools on demand has not read yet.
 */
const TELL_THE_LEAD =
  "When you change something your crew works with (a variable, a file, a service, a limit), tell its lead at once with crew_tell_lead and own.";

/** The open runs a turn hears, a line each, with what the Mate owes them; none while no run is open. */
export const crewOpenRunLines = (crews: ReadonlyArray<CrewSnapshot>): ReadonlyArray<string> => {
  const lines = crews.flatMap((crew) => crewOpenRunLine(crew) ?? []);
  return lines.length === 0 ? [] : [...lines, TELL_THE_LEAD];
};
