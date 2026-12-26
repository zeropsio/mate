// The engine's records of a timeline's turns, for tests that draw a conversation from its
// entries: every Mate turn is one run the engine recorded, as a conversation's runs reach the web.
import { engineRun } from "@t3tools/client-runtime/data/fixtures";
import type { EngineLiveCall } from "@t3tools/client-runtime/data";
import type { RunRecord, TurnId } from "@t3tools/contracts";

import type { TimelineEntry, WorkLogEntry } from "../../../session-logic";
import { namedToolCall } from "~/zerops/runSteps/toolCalls";

import { timelineEntryTurnId, ZEROPS_TOOL_KIND } from "../conversation.logic";

/** A run's card as the engine hands it, in the parts these fixtures fill. */
interface FixtureCard {
  readonly runs: ReadonlyArray<RunRecord>;
  readonly limitWaits: ReadonlyArray<never>;
  readonly liveCalls: ReadonlyArray<EngineLiveCall>;
  readonly atWork?: true;
  readonly openerMessageId?: string;
  readonly agent?: string;
  /** What its runs drew in the Mate's designs (`EngineRunCard.drew`). */
  readonly drew?: ReadonlyArray<{
    readonly design: string;
    readonly file: string;
    readonly how?: "added" | "changed" | "removed";
  }>;
}

type RunCards = Readonly<Record<string, FixtureCard>>;

/**
 * One run for each turn the entries name, in their order: started at the person's message before
 * it, ended at its last entry with its last words its answer. With `working`, the latest turn's
 * run is still at work.
 */
export function turnRunCards(
  entries: ReadonlyArray<TimelineEntry>,
  working = false,
): Record<string, FixtureCard> {
  const turns = new Map<
    string,
    { start: string; end: string; answer: string | null; items: number; openerId: string | null }
  >();
  let opener: string | null = null;
  // The first of the person's messages no run took up yet: the one the next run takes up.
  let waiting: string | null = null;
  for (const entry of entries) {
    if (entry.kind === "message" && entry.message.role === "user") {
      opener = entry.createdAt;
      waiting ??= String(entry.message.id);
    }
    const turnId = timelineEntryTurnId(entry);
    if (turnId === null) continue;
    const turn = turns.get(turnId) ?? {
      start: opener ?? entry.createdAt,
      end: entry.createdAt,
      answer: null,
      items: 0,
      openerId: waiting,
    };
    waiting = null;
    turns.set(turnId, {
      ...turn,
      end: entry.createdAt,
      items: turn.items + 1,
      answer:
        entry.kind === "message" && entry.message.role === "assistant"
          ? String(entry.message.id)
          : turn.answer,
    });
  }
  const last = [...turns.keys()].at(-1);
  return Object.fromEntries(
    [...turns].map(([turnId, turn], index) => {
      const live = working && turnId === last;
      const startedAt = Date.parse(turn.start);
      const run = engineRun("c1", index + 1, {
        queuedAt: startedAt,
        admittedAt: startedAt,
        startedAt,
        ...(live
          ? { state: "running", end: null, endedAt: null }
          : { endedAt: Date.parse(turn.end) }),
        summary: {
          items: turn.items,
          calls: {},
          answerItemId: live ? null : (turn.answer as never),
          lastItemSeq: turn.items,
        },
      });
      const opened = turn.openerId === null ? {} : { openerMessageId: turn.openerId };
      return [
        turnId,
        live
          ? { runs: [run], limitWaits: [], liveCalls: [], atWork: true, ...opened }
          : { runs: [run], limitWaits: [], liveCalls: [], ...opened },
      ];
    }),
  );
}

/** What a harness hands its conversation: its entries and the turn they stand in. */
export interface HarnessTimeline {
  readonly timelineEntries: ReadonlyArray<TimelineEntry>;
  readonly isWorking: boolean;
  readonly runningTurnId?: TurnId | null;
  readonly activeTurnStartedAt?: string | null;
  readonly latestTurn?: {
    readonly turnId: TurnId;
    readonly state: string;
    readonly startedAt: string | null;
  } | null;
  /** Its running turn's calls still in progress are live, as the engine says them while they run. */
  readonly liveCalls?: boolean;
  /** What its latest turn's agent drew in the Mate's designs, as the server observed it. */
  readonly drew?: RunRecord["summary"]["drew"];
}

/**
 * The engine's word on a harness conversation's runs, as a Mate's conversation has it: every turn
 * is one run the engine recorded, its card naming its answer; a turn stopped ends stopped by the
 * person, and the running turn's run is at work from its start, its card there before any of its
 * words.
 */
export function harnessRunCards(timeline: HarnessTimeline): RunCards {
  const cards = cardsOf(timeline);
  const latest = Object.keys(cards).at(-1);
  const card = latest === undefined ? undefined : cards[latest];
  if (timeline.drew === undefined || card === undefined) return cards;
  const drew = timeline.drew;
  return {
    ...cards,
    [latest!]: {
      ...card,
      // The card says what its runs drew, as the engine's own projection does (`drawnOver`).
      drew: drew.map(({ design, file, how }) => ({
        design,
        file,
        ...(how === undefined || how === "unknown" ? {} : { how }),
      })),
      runs: card.runs.map((run, index) =>
        index === card.runs.length - 1 ? { ...run, summary: { ...run.summary, drew } } : run,
      ),
    },
  };
}

function cardsOf(timeline: HarnessTimeline): Record<string, FixtureCard> {
  const entries = timeline.timelineEntries;
  const latest = timeline.latestTurn ?? null;
  const cards = withEffort(turnRunCards(entries), entries);
  const stopped = latest?.state === "interrupted" ? cards[latest.turnId] : undefined;
  if (latest !== null && stopped !== undefined)
    cards[latest.turnId] = {
      ...stopped,
      runs: stopped.runs.map((run) => ({
        ...run,
        end: {
          kind: "stopped",
          by: { kind: "person", subject: "harness-person" },
        } as RunRecord["end"],
        turnState: "interrupted",
      })),
    };
  const running = timeline.isWorking
    ? (timeline.runningTurnId ?? latest?.turnId ?? Object.keys(cards).at(-1) ?? null)
    : null;
  if (running === null) return cards;
  const opener = entries.findLast(
    (entry) => entry.kind === "message" && entry.message.role === "user",
  );
  const start =
    (latest?.turnId === running ? latest.startedAt : null) ??
    timeline.activeTurnStartedAt ??
    opener?.createdAt ??
    entries.at(-1)?.createdAt ??
    null;
  const startedAt = (start === null ? 0 : Date.parse(start)) as RunRecord["queuedAt"];
  const index = Object.keys(cards).indexOf(running);
  cards[running] = {
    runs: [
      engineRun("c1", (index === -1 ? Object.keys(cards).length : index) + 1, {
        queuedAt: startedAt,
        admittedAt: startedAt,
        startedAt,
        state: "running",
        end: null,
        endedAt: null,
        summary: { items: 0, calls: {}, answerItemId: null, lastItemSeq: null },
      }),
    ],
    limitWaits: [],
    liveCalls: timeline.liveCalls === true ? callsInProgress(entries, running) : [],
    atWork: true,
    ...(opener?.kind === "message" ? { openerMessageId: opener.message.id } : {}),
  };
  return cards;
}

/** The calls of a turn still in progress, as the engine names its live calls. */
function callsInProgress(
  entries: ReadonlyArray<TimelineEntry>,
  turnId: string,
): ReadonlyArray<EngineLiveCall> {
  return entries.flatMap((entry) => {
    if (entry.kind !== "work" || timelineEntryTurnId(entry) !== turnId) return [];
    const call = entry.entry;
    if (call.toolLifecycleStatus !== "inProgress" || call.toolCallId === undefined) return [];
    return [
      {
        id: call.toolCallId,
        startedAt: call.startedAt ?? entry.createdAt,
        words: null,
        toolName: call.toolName ?? namedToolCall(call) ?? "tool",
        step: "tool",
      },
    ];
  });
}

/** A call the runtime names, by what the server's summary counts it as. */
const NAMED_STEP: Readonly<Record<string, string>> = {
  Read: "read",
  Edit: "edit",
  MultiEdit: "edit",
  Write: "edit",
  NotebookEdit: "edit",
  Bash: "command",
  Grep: "search",
  Glob: "search",
  WebSearch: "web",
  WebFetch: "WebFetch",
};

/**
 * What the server's summary counts a call as: a step, an edit, a tool it names (`WebFetch`, the
 * Zerops guides), or nothing (a workflow call, which its card says).
 */
function summaryStepOf(call: WorkLogEntry): string | null {
  if (call.itemType === "image_view" || call.viewedImagePath !== undefined) return "look";
  const named = namedToolCall(call);
  const step = named === null ? undefined : NAMED_STEP[named];
  if (step !== undefined) return step;
  if (
    call.requestKind === "file-read" ||
    (call.itemType === "dynamic_tool_call" && call.toolTitle === "Read File")
  )
    return "read";
  if (call.requestKind === "file-change" || call.itemType === "file_change") return "edit";
  if (call.requestKind === "command" || call.itemType === "command_execution" || call.command)
    return "command";
  if (call.itemType === "web_search")
    return /\bgrep\b/i.test(call.toolTitle ?? call.label) ? "search" : "web";
  const zerops = ZEROPS_TOOL_KIND[named ?? ""] ?? ZEROPS_TOOL_KIND[call.label];
  return zerops === "guides" ? "zerops_knowledge" : zerops === "workflow" ? null : "tool";
}

/**
 * Each run's summary counting the calls its turn's entries made, as the server's summary counts a
 * run's: the worked line's effort ("3m · 1 file edited · 3 commands") reads them.
 */
function withEffort(
  cards: RunCards,
  entries: ReadonlyArray<TimelineEntry>,
): Record<string, FixtureCard> {
  return Object.fromEntries(
    Object.entries(cards).map(([turnId, card]) => {
      const mine = entries.filter((entry) => timelineEntryTurnId(entry) === turnId);
      const calls: Record<string, number> = {};
      const tools: Record<string, number> = {};
      const step_ = (name: string, count = 1) => {
        calls[name] = (calls[name] ?? 0) + count;
      };
      const tool = (name: string) => {
        step_("tool");
        tools[name] = (tools[name] ?? 0) + 1;
      };
      const edited = new Set<string>();
      let unnamedEdits = 0;
      for (const entry of mine) {
        if (entry.kind === "operation") step_("tool", entry.operation.callIds.length);
        if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
        const call = entry.entry;
        if (entry.kind === "work" && call.agentSpawn !== undefined) {
          step_("helper", Math.max(1, call.agentSpawn.agentTaskIds.length));
          continue;
        }
        const step = summaryStepOf(call);
        if (step === "edit") {
          if (!call.changedFiles?.length) unnamedEdits += 1;
          else for (const file of call.changedFiles) edited.add(file);
        } else if (step === "WebFetch" || step === "zerops_knowledge") tool(step);
        else if (step !== null) step_(step);
      }
      const summary = { calls, tools, edited: edited.size + unnamedEdits };
      return [
        turnId,
        {
          ...card,
          runs: card.runs.map((run) => ({ ...run, summary: { ...run.summary, ...summary } })),
        },
      ];
    }),
  );
}
