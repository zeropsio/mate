// The engine's records of a timeline's turns, for tests that draw a conversation from its
// entries: every Mate turn is one run the engine recorded, as a conversation's runs reach the web.
import { engineRun } from "@t3tools/client-runtime/data/fixtures";
import type { RunRecord, TurnId } from "@t3tools/contracts";

import type { TimelineEntry } from "../../../session-logic";
import {
  activityCounts,
  timelineEntryTurnId,
  ZEROPS_TOOL_KIND,
  type OutcomeActivity,
} from "../conversation.logic";

/** A run's card as the engine hands it, in the parts these fixtures fill. */
interface FixtureCard {
  readonly runs: ReadonlyArray<RunRecord>;
  readonly liveCalls: ReadonlyArray<never>;
  readonly atWork?: true;
  readonly openerMessageId?: string;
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
          ? { runs: [run], liveCalls: [], atWork: true, ...opened }
          : { runs: [run], liveCalls: [], ...opened },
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
}

/**
 * The engine's word on a harness conversation's runs, as a Mate's conversation has it: every turn
 * is one run the engine recorded, its card naming its answer; a turn stopped ends stopped, and the
 * running turn's run is at work from its start, its card there before any of its words.
 */
export function harnessRunCards(timeline: HarnessTimeline): RunCards {
  const entries = timeline.timelineEntries;
  const latest = timeline.latestTurn ?? null;
  const cards = withEffort(turnRunCards(entries), entries);
  const stopped = latest?.state === "interrupted" ? cards[latest.turnId] : undefined;
  if (latest !== null && stopped !== undefined)
    cards[latest.turnId] = {
      ...stopped,
      runs: stopped.runs.map((run) => ({
        ...run,
        end: { kind: "stopped" } as RunRecord["end"],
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
    liveCalls: [],
    atWork: true,
    ...(opener?.kind === "message" ? { openerMessageId: opener.message.id } : {}),
  };
  return cards;
}

/** A step of the engine's summary, by the kind of effort the worked line says of it. */
const KIND_STEP: Partial<Record<OutcomeActivity["kind"], string>> = {
  command: "command",
  read: "read",
  look: "look",
  "code-search": "search",
  search: "web",
  helpers: "helper",
};

/** A tool the summary names, by the kind it counts as: a fetch, the Zerops guides. */
const KIND_TOOL: Partial<Record<OutcomeActivity["kind"], string>> = {
  fetch: "WebFetch",
  ...Object.fromEntries(
    Object.entries(ZEROPS_TOOL_KIND)
      .filter(([, kind]) => kind === "guides")
      .slice(0, 1)
      .map(([name, kind]) => [kind, name]),
  ),
};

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
      const calls = mine.flatMap((entry) =>
        entry.kind === "work" || entry.kind === "generic-call" ? [entry.entry] : [],
      );
      const launches = mine.flatMap((entry) =>
        entry.kind === "work" && entry.entry.agentSpawn !== undefined ? [entry.entry] : [],
      );
      const operationCalls = mine.reduce(
        (sum, entry) => sum + (entry.kind === "operation" ? entry.operation.callIds.length : 0),
        0,
      );
      const summary = {
        calls: {} as Record<string, number>,
        tools: {} as Record<string, number>,
        edited: 0,
      };
      for (const { kind, count } of activityCounts(
        calls.filter((call) => call.agentSpawn === undefined),
        launches,
        operationCalls,
      )) {
        if (kind === "edit") summary.edited += count;
        const step = KIND_STEP[kind];
        const tool = KIND_TOOL[kind];
        if (step !== undefined) summary.calls[step] = (summary.calls[step] ?? 0) + count;
        else if (kind !== "edit" && kind !== "workflow")
          summary.calls.tool = (summary.calls.tool ?? 0) + count;
        if (tool !== undefined) summary.tools[tool] = (summary.tools[tool] ?? 0) + count;
      }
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
