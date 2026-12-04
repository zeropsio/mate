import {
  CREW_NO_CODE_TASK_STATES,
  type CrewAttention,
  type CrewRun,
  type CrewRunEndReceipt,
  type CrewSnapshot,
  type CrewTask,
  type Crewmate,
} from "@t3tools/contracts";
import { MATE_SHAPE_OF_TINT, MATE_TINT_IDS, type MateMarkState } from "@t3tools/shared/brand";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import { mateMarkStateForThreadStatus } from "@t3tools/shared/threadStatus";

import { matePose } from "../matePose.ts";
import { crewShowsMoney, crewShowsPlan, type CrewMeter } from "./crewMeter.ts";
import {
  CREW_COPIES_READYING,
  CREW_MINI_NEEDS_WORD,
  CREW_MODE_PRESS,
  CREW_MODE_PRESS_LINES,
  CREW_WAITING_ON_YOU,
  CREW_WORKING_WITH_YOU,
  CREW_WORKS_WHEN_ASKED,
  CREW_WRAPPING_UP,
  crewBrokenCopyWord,
  crewInCodeWord,
  crewLineAsksWord,
  crewLineBrokenWord,
  crewLineNeedsWord,
  crewLineReadyWord,
  crewMiniDoingWord,
  crewNeedSentence,
  crewOnItsOwnWord,
  crewPieceWords,
  crewPossessive,
  crewReadyWords,
  crewRowWords,
  crewRunKeepsWords,
  crewRunLimitParts,
  crewStoppedWords,
  formatCrewDuration,
} from "./phrases.ts";

export type CrewRunPhase =
  | "proposed"
  | "unavailable"
  | "elsewhere"
  | "starting"
  | "late"
  | "refused"
  | "planning"
  | "running"
  | "paused"
  | "limit"
  | "finishing"
  | "stopped"
  | "ended";

export interface CrewRunDetail {
  readonly snapshot: Pick<
    CrewSnapshot,
    "status" | "board" | "crewmates" | "attention" | "hosts" | "starting"
  > | null;
  /** Omit for the crew's current run. A card can also name an older run or a proposal. */
  readonly card?: {
    readonly ask: string;
    readonly proposes: boolean;
    readonly report?: Pick<CrewRunEndReceipt, "run">;
  };
  readonly mateName: string;
  readonly nowMs: number;
  readonly working: ReadonlySet<string>;
  /** Resolved thread faces, if the consumer has joined the crew's conversations. */
  readonly faces?: ReadonlyMap<string, MateMarkState>;
  readonly meter: CrewMeter;
  readonly plan?: string;
  readonly acts: boolean;
  readonly watching?: boolean;
  /** The attention row's action owner has an action that can carry the piece on. */
  readonly canFix: (need: CrewAttention) => boolean;
  /** An offered action on the Board, after its access and currentness decision. */
  readonly boardAction?: (need: CrewAttention) => "review" | "answer" | "ask" | null;
}

export interface CrewRunOverview {
  readonly overview: CrewDigest;
  readonly mine: boolean;
  readonly current: boolean;
}

type CrewPiece =
  | { readonly lane: "off"; readonly kind: null }
  | { readonly lane: "code"; readonly kind: "added" }
  | { readonly lane: "plan"; readonly kind: "next" }
  | { readonly lane: "review"; readonly kind: "ready" | "theirs" | "checking" }
  | { readonly lane: "build"; readonly kind: "asks" | "theirs" | "broke" | "builds" | "waits" };

type PlacedPiece = CrewPiece & {
  readonly task: CrewTask;
  readonly need?: CrewAttention | undefined;
};

type WaitAbout =
  | { readonly kind: "plan" | "fails" | "stuck" | "copy" | "paused" | "limit" | "late" }
  | { readonly kind: "review"; readonly pieces: number }
  | { readonly kind: "asks"; readonly who: string };

type WaitTarget = {
  readonly face?: string | null | undefined;
  readonly task?: CrewTask | undefined;
  readonly need?: CrewAttention | undefined;
};

const BUILDING: ReadonlySet<CrewTask["state"]> = new Set([
  "working",
  "rework",
  "merging",
  "checking",
  "landing",
]);
const REVIEWING: ReadonlySet<CrewTask["state"]> = new Set(["review", "ready", "waiting-on-you"]);
const BROKE: ReadonlySet<CrewAttention["kind"]> = new Set([
  "check-failed",
  "cant-start",
  "stalled",
  "parked",
  "conflict",
  "interrupted",
  "dependency-gone",
  "dependency-elsewhere",
]);
const REVIEW_WAIT: ReadonlySet<CrewAttention["kind"]> = new Set([
  "ready-to-land",
  "review-wait",
  "landing-wait",
]);
const FIRST_RUN_LIMITS = { budgetUsd: null, timeLimitHours: 8, stopAtUsagePercent: 80 } as const;
const PHASE_WORDS = {
  proposed: null,
  unavailable: null,
  elsewhere: null,
  starting: "Starting",
  late: "Starting",
  refused: null,
  planning: "Planning",
  running: null,
  paused: "Paused",
  limit: "At its limit",
  finishing: CREW_WRAPPING_UP,
  stopped: "Stopped",
  ended: "Finished",
} as const satisfies Readonly<Record<CrewRunPhase, string | null>>;

const offPlan = (task: CrewTask) =>
  task.state === "discarded" || CREW_NO_CODE_TASK_STATES.has(task.state);

function runTasks(tasks: ReadonlyArray<CrewTask>, run: CrewRun | null) {
  if (run === null) return tasks;
  const start = Date.parse(run.startedAt);
  return tasks
    .filter((task) => {
      if (Date.parse(task.createdAt) >= start) return true;
      if (offPlan(task)) return false;
      // An earlier piece carries on unless it was already in the code when this run began.
      return (
        task.state !== "landed" || (task.landedAt !== null && Date.parse(task.landedAt) >= start)
      );
    })
    .sort((left, right) => left.number - right.number);
}

function placePiece(
  task: CrewTask,
  needs: ReadonlyArray<CrewAttention>,
  landing: CrewRun["options"]["landing"],
  working: ReadonlySet<string>,
  lead: Crewmate | undefined,
  acts: boolean,
): PlacedPiece {
  if (offPlan(task)) return { task, lane: "off", kind: null };
  if (task.state === "landed") return { task, lane: "code", kind: "added" };
  const broke = needs.find((need) => BROKE.has(need.kind));
  if (broke !== undefined || task.state === "parked")
    return { task, lane: "build", kind: "broke", need: broke };
  if (REVIEWING.has(task.state)) {
    const need = needs.find((need) => REVIEW_WAIT.has(need.kind));
    if (landing === "person" || task.state === "waiting-on-you")
      return { task, lane: "review", kind: acts ? "ready" : "theirs", need };
    const checking = landing === "check" || (lead !== undefined && working.has(lead.handle));
    return { task, lane: "review", kind: checking ? "checking" : "theirs", need };
  }
  const question = needs.find((need) => need.kind === "question");
  if (task.state === "blocked" && question !== undefined)
    return { task, lane: "build", kind: acts ? "asks" : "theirs", need: question };
  if (BUILDING.has(task.state) || task.state === "blocked")
    return { task, lane: "build", kind: working.has(task.owner) ? "builds" : "waits" };
  return { task, lane: "plan", kind: "next" };
}

function phaseOf(run: CrewRun, hasPieces: boolean): CrewRunPhase {
  switch (run.state) {
    case "finished":
      return "ended";
    case "stopped":
      return "stopped";
    case "finishing":
      return "finishing";
    case "paused":
      return run.reason === "budget" || run.reason === "time" || run.reason === "usage"
        ? "limit"
        : "paused";
    case "running":
      return hasPieces ? "running" : "planning";
  }
}

function waitWords(wait: WaitAbout): string {
  switch (wait.kind) {
    case "plan":
      return "Plan to start";
    case "review":
      return `${wait.pieces} to review`;
    case "asks":
      return `${wait.who} asks`;
    case "fails":
      return "A check fails";
    case "stuck":
      return "A piece is stuck";
    case "copy":
      return "A copy failed";
    case "paused":
      return PHASE_WORDS.paused;
    case "limit":
      return PHASE_WORDS.limit;
    case "late":
      return "A copy is late";
  }
}

function groupBy<Value, Key>(values: ReadonlyArray<Value>, keyOf: (value: Value) => Key) {
  const grouped = new Map<Key, Value[]>();
  for (const value of values) {
    const key = keyOf(value);
    const group = grouped.get(key);
    if (group === undefined) grouped.set(key, [value]);
    else group.push(value);
  }
  return grouped;
}

/** Attention without an attached seat stands on the lead's row, or the first seat's. */
function needsByHandle<Row extends { readonly handle: string | null }>(
  needs: ReadonlyArray<Row>,
  handles: ReadonlySet<string>,
  fallback: string | null,
) {
  return groupBy(needs, ({ handle }) =>
    handle !== null && handles.has(handle) ? handle : fallback,
  );
}

const brokenNeed = (kind: string) => kind === "check-failed" || kind === "copy-missing";

function only<Need extends { readonly kind: string }>(needs: ReadonlyArray<Need>, kind: string) {
  return needs.length > 0 && needs.every((need) => need.kind === kind);
}

function crewFace(
  base: MateMarkState,
  working: boolean,
  readying: boolean,
  broken: boolean,
  needs: ReadonlyArray<{ readonly kind: string }>,
) {
  const needsYou = needs.length > 0;
  const face = working
    ? "working"
    : needsYou
      ? only(needs, "ready-to-land")
        ? "done"
        : "needs"
      : matePose(base === "sleep" ? "idle" : base, { life: readying ? "coming" : "up" });
  const mark =
    broken || needs.some((need) => brokenNeed(need.kind))
      ? "failed"
      : needsYou
        ? "attention"
        : null;
  return { face, mark, needsYou } as const;
}

const BOARD_ORDER: Readonly<Record<CrewTask["state"], number>> = {
  working: 1,
  rework: 1,
  blocked: 1,
  checking: 2,
  merging: 2,
  review: 2,
  ready: 2,
  landing: 2,
  "waiting-on-you": 2,
  proposed: 3,
  queued: 3,
  landed: 4,
  answered: 4,
  reviewed: 4,
  parked: 5,
  discarded: 5,
};

function detailedStanding(digest: CrewRunDetail, run: CrewRun | null) {
  const { snapshot, card, mateName, working, nowMs, acts, meter, plan } = digest;
  const crew = snapshot?.crewmates ?? [];
  const tasks = snapshot?.board.tasks ?? [];
  const attention = snapshot?.attention ?? [];
  const lead = crew.find((mate) => mate.kind === "lead");
  const nameOf = (handle: string) =>
    crew.find((mate) => mate.handle === handle)?.displayName ?? "The crew";
  const rowsByTask = groupBy(attention, (need) => need.taskId);
  const rowsByHandle = needsByHandle(
    attention,
    new Set(crew.map((mate) => mate.handle)),
    lead?.handle ?? crew[0]?.handle ?? null,
  );
  const starting = snapshot?.starting;
  const ownStart =
    starting !== undefined && (card === undefined || starting.ask === card.ask)
      ? starting
      : undefined;
  const ownRun = run !== null && (card === undefined || run.ask === card.ask) ? run : null;
  const reported =
    card?.report !== undefined &&
    ownStart === undefined &&
    (ownRun === null || ownRun.id === card.report.run);
  const copyInProgress = crew.filter(
    (mate) => mate.lane?.state === "creating" || mate.lane?.state === "setting-up",
  );
  const copies = crew.flatMap((mate) => {
    const words = mate.lane === null ? null : crewBrokenCopyWord(mate.lane, mateName);
    return words === null ? [] : [{ handle: mate.handle, words }];
  });
  const brokenCopy = copies[0];
  const selectedTasks =
    ownStart !== undefined || (ownRun === null && card !== undefined)
      ? []
      : runTasks(tasks, ownRun);
  const pieces = selectedTasks.map((task) =>
    placePiece(
      task,
      rowsByTask.get(task.id) ?? [],
      ownRun?.options.landing ?? "person",
      working,
      lead,
      acts,
    ),
  );
  const onPlan = pieces.filter((piece) => piece.lane !== "off");
  const inCode = onPlan.filter((piece) => piece.lane === "code").length;
  const total = onPlan.length;
  const progress =
    total === 0
      ? null
      : {
          inCode,
          total,
          words: crewInCodeWord(inCode, total, mateName),
          compact: `${inCode}/${total}`,
          description: `${inCode} of ${total} ${total === 1 ? "piece is" : "pieces are"} in ${crewPossessive(mateName)} code`,
        };

  const startRow = (ask: string | undefined) =>
    ask === undefined
      ? undefined
      : attention.find((row) => row.kind === "draft-refused" && row.ask === ask);
  const late = startRow(ownStart?.ask);
  const refused = startRow(card?.ask);
  const isReadying = ownRun?.state === "running" && total === 0 && copyInProgress.length > 0;
  const bringing = (count: number) =>
    count === 0
      ? PHASE_WORDS.starting
      : `Bringing the code to ${count} ${count === 1 ? "builder" : "builders"}`;
  let phase: CrewRunPhase | null = card?.proposes === true ? "proposed" : null;
  let say: string | null = null;
  if (reported) {
    phase = ownRun?.state === "stopped" && total > 0 ? "stopped" : "ended";
  } else if (ownStart !== undefined) {
    phase = late?.text != null ? "late" : "starting";
    say = late?.text ?? bringing(ownStart.waiting);
  } else if (ownRun !== null) {
    phase = isReadying ? "starting" : phaseOf(ownRun, total > 0);
    if (isReadying) say = bringing(copyInProgress.length);
  } else if (card?.proposes === true && snapshot !== null) {
    if (refused?.text != null) {
      phase = "refused";
      say = refused.text;
    } else if (snapshot.status === "off" || snapshot.status === "none") {
      phase = "unavailable";
      say =
        snapshot.status === "off"
          ? `Crews are turned off for ${mateName}.`
          : `${mateName} has no crew yet.`;
    } else if (run?.state === "running" || run?.state === "paused" || run?.state === "finishing") {
      phase = "elsewhere";
      say = "The crew is already at work";
    } else if (lead === undefined) {
      phase = "unavailable";
      say = `${crewPossessive(mateName)} crew has no lead to plan it.`;
    }
  }

  const ready = onPlan.filter((piece) => piece.kind === "ready");
  const planRow = attention.find((need) => need.kind === "plan");
  const leadAsks = attention.find(
    (need) => need.kind === "question" && need.taskId === null && need.handle === lead?.handle,
  );
  const asks = onPlan.filter(
    (piece) => piece.lane === "build" && (piece.kind === "asks" || piece.kind === "theirs"),
  );
  const builderAsks = asks[0];
  const question =
    builderAsks === undefined
      ? leadAsks === undefined
        ? undefined
        : { face: leadAsks.handle, need: leadAsks }
      : { face: builderAsks.task.owner, task: builderAsks.task, need: builderAsks.need };
  const failures = onPlan.filter((piece) => piece.kind === "broke");
  const failure = failures[0];
  const count = Math.max(
    1,
    Number(planRow !== undefined) +
      ready.length +
      asks.length +
      Number(leadAsks !== undefined) +
      failures.length +
      Number(brokenCopy !== undefined),
  );
  const since = (at: string | undefined) =>
    at === undefined ? null : formatCrewDuration(Math.max(0, nowMs - Date.parse(at)));
  const wait = (
    about: WaitAbout,
    target: WaitTarget = {},
    at = target.need?.at,
    waiting = count,
  ) => ({
    ...about,
    count: waiting,
    face: target.face ?? lead?.handle ?? null,
    taskId: target.task?.id ?? null,
    needId: target.need?.id ?? null,
    waited: since(at),
    words: waitWords(about),
  });
  const review = ready[0];
  const running = phase === "running" || phase === "planning";
  const waits = firstWait();
  function firstWait() {
    if (!acts) return null;
    if (phase === "late")
      return wait({ kind: "late" }, { face: late?.handle, need: late }, late?.at, 1);
    if (phase === "paused") return wait({ kind: "paused" });
    if (phase === "limit") return wait({ kind: "limit" });
    if (running && planRow !== undefined) return wait({ kind: "plan" }, { need: planRow });
    if ((running || phase === "stopped" || phase === "ended") && review !== undefined) {
      return wait(
        { kind: "review", pieces: ready.length },
        { face: review.task.owner, task: review.task, need: review.need },
        ready.flatMap((piece) => (piece.need === undefined ? [] : [piece.need.at])).sort()[0],
      );
    }
    if (!running) return null;
    if (question !== undefined && question.face !== null)
      return wait({ kind: "asks", who: nameOf(question.face) }, question);
    if (failure !== undefined && (failure.need === undefined || digest.canFix(failure.need))) {
      return wait(
        { kind: failure.need?.kind === "check-failed" ? "fails" : "stuck" },
        { face: failure.task.owner, task: failure.task, need: failure.need },
      );
    }
    return brokenCopy === undefined ? null : wait({ kind: "copy" }, { face: brokenCopy.handle });
  }

  const phaseWords = phase === null ? null : PHASE_WORDS[phase];
  const stoppedWords = ownRun?.state === "paused" ? crewStoppedWords(ownRun, plan) : null;
  if (phase === "limit" || (phase === "paused" && ownRun?.reason === "refused")) say = stoppedWords;
  if (
    phase === "finishing" ||
    ((phase === "stopped" || phase === "ended") && total === 0 && !reported)
  )
    say = phaseWords;
  if (running) {
    if (question?.face != null && question.need?.text != null) {
      say = `${nameOf(question.face)} asks: ${question.need.text.trim()}`;
    } else if (failure !== undefined && snapshot !== null) {
      say = failedPieceWords(failure, snapshot, mateName);
    } else if (brokenCopy !== undefined) {
      say = `${nameOf(brokenCopy.handle)}: ${lowered(brokenCopy.words)}`;
    }
  }

  const countingFrom = ownRun?.state === "running" ? ownRun.countingFrom : null;
  const workingNow = working.size > 0 || countingFrom != null;
  const elapsedMs =
    ownRun === null
      ? null
      : ownRun.elapsedMs +
        (countingFrom == null ? 0 : Math.max(0, nowMs - Date.parse(countingFrom)));
  const parts =
    ownRun === null || elapsedMs === null ? [] : crewRunLimitParts(ownRun, elapsedMs, meter, plan);
  const options = (ownRun ?? run)?.options ?? FIRST_RUN_LIMITS;
  const keeps = crewRunKeepsWords(options, meter, plan);
  const figures =
    phase === "proposed"
      ? [
          crewShowsMoney(meter) && typeof options.budgetUsd === "number"
            ? { kind: "money" as const, words: `$${options.budgetUsd}` }
            : null,
          crewShowsPlan(meter) && options.stopAtUsagePercent !== null
            ? { kind: "plan" as const, words: `${options.stopAtUsagePercent} % of plan` }
            : null,
          options.timeLimitHours !== "unlimited"
            ? { kind: "time" as const, words: `${options.timeLimitHours} h` }
            : null,
        ].filter((figure) => figure !== null)
      : [];
  const limits = {
    elapsedMs,
    parts,
    words:
      ownRun === null || ownRun.state === "finished"
        ? keeps
        : parts.map((part) => part.words).join(" · "),
    keeps,
  };
  const mode = modeLine();
  function modeLine() {
    const line = (words: string, kind?: keyof typeof CREW_MODE_PRESS) => ({
      words,
      press:
        kind === undefined
          ? null
          : {
              kind,
              label: CREW_MODE_PRESS[kind],
              line: CREW_MODE_PRESS_LINES[kind],
            },
    });
    const atWork = working.size > 0 || tasks.some((task) => BUILDING.has(task.state));
    if (ownRun === null || ownRun.state === "finished" || ownRun.state === "stopped") {
      if (copyInProgress.length > 0) return line(CREW_COPIES_READYING);
      if (atWork) return line(CREW_WORKING_WITH_YOU, "letItWork");
      return line(attention.length > 0 ? CREW_WAITING_ON_YOU : CREW_WORKS_WHEN_ASKED);
    }
    if (ownRun.state === "running")
      return line(
        crewOnItsOwnWord(
          workingNow ? "working" : attention.length > 0 ? "waiting-on-you" : "between",
        ),
        "stop",
      );
    if (ownRun.state === "finishing") return line(PHASE_WORDS.finishing);
    const canKeepGoing =
      ownRun.reason !== "time" || atWork || tasks.some((task) => task.state === "queued");
    const words = stoppedWords ?? crewStoppedWords(ownRun, plan);
    return line(
      words,
      ownRun.reason === "refused" ? "tryAgain" : canKeepGoing ? "keepGoing" : undefined,
    );
  }

  const rows =
    snapshot === null
      ? []
      : crew.map((mate) => {
          const needs = rowsByHandle.get(mate.handle) ?? [];
          const asked = needs.filter((need) => need.kind !== "plan");
          const onTaskId =
            mate.openTaskId ??
            tasks.find((task) => asked.some((need) => need.taskId === task.id))?.id;
          const broken = asked.some((need) => need.kind === "copy-missing")
            ? null
            : (copies.find((copy) => copy.handle === mate.handle)?.words ?? null);
          const shown = crewFace(
            digest.faces?.get(mate.handle) ?? "idle",
            working.has(mate.handle),
            copyInProgress.includes(mate),
            broken !== null,
            needs,
          );
          return {
            handle: mate.handle,
            name: mate.displayName,
            ...shown,
            broken,
            plan: needs.length !== asked.length,
            needs: asked.map((need) => {
              const task =
                need.taskId === onTaskId
                  ? undefined
                  : tasks.find((each) => each.id === need.taskId);
              const words =
                need.kind === "ready-to-land"
                  ? crewReadyWords(mateName)
                  : crewNeedSentence(need, snapshot, mateName);
              return {
                need,
                words: task === undefined ? words : `${task.title} · ${words}`,
                broken: brokenNeed(need.kind),
              };
            }),
          };
        });
  const marked = digest.watching ? [] : rows.filter((row) => row.mark !== null);
  const strip = stripStanding();
  function stripStanding() {
    if (waits !== null && !digest.watching) return { kind: "run" as const, waits };
    if (marked.length > 0)
      return {
        kind: "crew" as const,
        words: CREW_MINI_NEEDS_WORD,
        count: marked.length,
        rows: marked,
      };
    if (phase === null) return null;
    if (progress !== null)
      return {
        kind: "quiet" as const,
        progress,
        words: progress.compact,
        busy: false,
        label:
          phaseWords === null ? progress.description : `${progress.description} · ${phaseWords}`,
      };
    if (phaseWords === null) return null;
    return {
      kind: "quiet" as const,
      progress,
      words: phaseWords,
      label: phaseWords,
      busy: phase === "starting" || phase === "planning",
    };
  }
  const { boardAction } = digest;
  const boardPieces =
    boardAction === undefined || ownRun === null
      ? []
      : pieces
          .map(({ task }) => {
            const offers = (rowsByTask.get(task.id) ?? []).map(boardAction);
            const review = offers.includes("review");
            const waiting = offers.some((offer) => offer !== null);
            const order = waiting ? 0 : BOARD_ORDER[task.state];
            const group = order === 4 ? "in the work" : order === 5 ? "set aside" : null;
            return {
              task,
              review,
              order,
              group,
              words: crewPieceWords(task.state, waiting, mateName, lead !== undefined),
            };
          })
          .sort((left, right) => left.order - right.order);

  return {
    phase,
    phaseWords,
    say,
    progress,
    pieces,
    waits,
    rows,
    strip,
    limits,
    terms: phase === "proposed" ? { figures, rule: keeps } : null,
    mode,
    board: {
      pieces: boardPieces,
      busy: ownRun?.state === "running" || ownRun?.state === "finishing",
    },
  };
}

const lowered = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

function failedPieceWords(
  piece: PlacedPiece,
  snapshot: NonNullable<CrewRunDetail["snapshot"]>,
  mateName: string,
): string {
  const colon = piece.task.title.indexOf(":");
  const title = (colon > 0 ? piece.task.title.slice(0, colon).trim() : "") || piece.task.title;
  const need = piece.need;
  if (need === undefined) return `${title} stopped`;
  if (need.kind === "check-failed" || need.kind === "stalled") {
    const words = need.kind === "check-failed" ? "fails its checks" : "isn't moving";
    const detail = need.text?.trim();
    return detail ? `${title} ${words}: ${detail}` : `${title} ${words}`;
  }
  return `${title}: ${lowered(crewNeedSentence(need, snapshot, mateName))}`;
}

function overviewStanding({ overview, mine, current }: CrewRunOverview) {
  const { crewmates } = overview;
  if (crewmates.length === 0) return undefined;
  const handles = new Set(crewmates.map((mate) => mate.handle));
  const lead = crewmates.find((mate) => mate.lead);
  const needs = needsByHandle(
    mine && current ? overview.attention : [],
    handles,
    lead?.handle ?? crewmates[0]?.handle ?? null,
  );
  const needsOf = (handle: string) => needs.get(handle) ?? [];
  const all = crewmates
    .map((mate) => {
      const own = needsOf(mate.handle);
      const chat =
        !current || mate.threadKind === null
          ? "idle"
          : mateMarkStateForThreadStatus(mate.threadKind);
      const { face, mark } = crewFace(
        !mine && chat === "needs" ? "idle" : chat,
        chat === "working",
        false,
        false,
        own,
      );
      const state =
        face === "working"
          ? ("working" as const)
          : face === "needs" || mark !== null
            ? ("needs" as const)
            : ("idle" as const);
      const tint = MATE_TINT_IDS.find((id) => id === mate.tint) ?? MATE_TINT_IDS[0];
      return {
        id: mate.handle,
        name: mate.displayName,
        lead: mate.lead,
        tint,
        shape: MATE_SHAPE_OF_TINT[tint],
        threadId: mate.threadId,
        turnId: mate.turnId,
        face,
        state,
        mark,
        doing: !current
          ? undefined
          : (crewMiniDoingWord(mate.threadKind, mine) ??
            (state === "needs" ? CREW_MINI_NEEDS_WORD : undefined)),
      };
    })
    .sort((left, right) => Number(right.lead) - Number(left.lead));
  const nameOf = (handle: string) => all.find((mate) => mate.id === handle)?.name ?? handle;
  const ready = current && overview.personLands ? overview.readyTasks : [];
  const broken = all.find((mate) => mate.mark === "failed");
  const failed =
    broken === undefined ? undefined : needsOf(broken.id).find((need) => brokenNeed(need.kind));
  const asking = all.filter(
    (mate) => mate.state === "needs" && !only(needsOf(mate.id), "ready-to-land"),
  );
  const firstAsking = asking[0];
  const firstReady = ready[0];
  const need =
    !current || !mine
      ? undefined
      : broken !== undefined && failed !== undefined
        ? {
            kind: "ask" as const,
            crewmate: broken.name,
            words: crewLineBrokenWord(broken.name, failed.kind),
          }
        : firstAsking !== undefined
          ? {
              kind: "ask" as const,
              crewmate: firstAsking.name,
              words:
                asking.length === 1 && only(needsOf(firstAsking.id), "question")
                  ? crewLineAsksWord(firstAsking.name)
                  : crewLineNeedsWord(asking.map((mate) => mate.name)),
            }
          : firstReady === undefined
            ? undefined
            : {
                kind: "land" as const,
                crewmate: nameOf(firstReady.owner),
                words: crewLineReadyWord(ready.map((task) => nameOf(task.owner))),
              };
  const minis = all.length > 5 ? all.slice(0, 4) : all;
  return {
    minis,
    more: all.length - minis.length,
    moreNeeds: all.slice(minis.length).some((mate) => mate.state === "needs"),
    known: current,
    need,
    ready: ready.map((task) => ({ ...task, words: crewLineReadyWord([nameOf(task.owner)]) })),
    words: crewRowWords(all),
  };
}

/** A run's standing comes from the Mate's detail. Its overview can only answer the menu's summary. */
export function crewRunStanding(
  digest: CrewRunDetail,
  run: CrewRun | null,
): ReturnType<typeof detailedStanding>;
export function crewRunStanding(
  digest: CrewRunOverview,
  run: null,
): ReturnType<typeof overviewStanding>;
export function crewRunStanding(digest: CrewRunDetail | CrewRunOverview, run: CrewRun | null) {
  return "overview" in digest ? overviewStanding(digest) : detailedStanding(digest, run);
}
