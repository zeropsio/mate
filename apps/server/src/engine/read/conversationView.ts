/**
 * A conversation as the grafts read it — HQ's overview and attention, the menu row, the stand-up:
 * its agent, the run on now and the last that ended, its open requests, the person's last message
 * and the agent's last words. Read from the record's projections and the actor's state, never from
 * V1; nothing here writes.
 *
 * @module engine/read/conversationView
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import {
  ConversationId,
  ItemBody,
  type ItemTaskSource,
  Principal,
  RequestAsk,
  RequestId,
  RunAbout,
  type RunDraft,
  RunEnd,
  RunEndSource,
  RunId,
  RunTrigger,
  WORK_ALIVE,
  type BackgroundWorkItem,
  MATE_ANSWER_WAIT_MS,
  type MateMessageItem,
  type ConversationAgent,
  type RunState,
  type RuntimeMode,
  type ThreadLease,
  isRefusedAttempt,
  sameRunDraft,
} from "@t3tools/contracts";

import { userAskOf } from "@t3tools/shared/userAsk";

import { standsOf } from "./stands.ts";
import { atHead } from "./atHead.ts";
import { Conversations } from "../Conversations.ts";
import { openValueAsks, originMayAnswer, type OpenValueAsk } from "../domain/decide.asks.ts";
import { wasCut } from "../domain/decide.carried.ts";
import { isUsageWake } from "../domain/evolve.ts";
import { usageWakeResumes } from "../domain/decide.queue.ts";
import { isAutoCompaction } from "../domain/decide.runs.ts";
import { taskActedFor } from "../domain/decide.taskChange.ts";
import { type ConversationState, type RunRecord, takenBackRun } from "../domain/state.ts";
import type { AwaitedAnswer } from "../domain/mateAsks.ts";
import { ENGINE_MIGRATIONS_TABLE } from "../store/migrations.ts";
import { taskTitleOf } from "./conversationRow.ts";

/** How many of the person's newest messages the last ask looks through: past this many commands
 * in a row it is none. */
const ASK_WINDOW = 20;

/** A run as a view reads it. */
export interface ViewRun {
  readonly askedBy?: string | null;
  readonly id: RunId;
  readonly ordinal: number;
  readonly state: RunState | "unknown";
  readonly trigger: RunTrigger;
  readonly principal: Principal;
  readonly end: RunEnd | null;
  readonly endSource: RunEndSource | null;
  readonly queuedAt: number;
  readonly admittedAt: number | null;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly unresponsiveSince: number | null;
  /** A Stop was asked of it: one a usage limit ended goes on no more. */
  readonly stopAsked?: true;
  /** The run on: how long it waited on the person so far (`RunRecord.waitedMs`); absent: never. */
  readonly waitedMs?: number;
}

/** A request the agent waits on. */
export interface ViewRequest {
  readonly id: RequestId;
  readonly runId: RunId;
  readonly at: number;
  readonly ask: RequestAsk;
  readonly answerable: boolean;
  readonly reasked?: boolean;
  /** The event that opened it again after an answer its agent never got; none for one asked once. */
  readonly reopenedAt?: number;
}

/** A call the run is on now. */
interface ViewCall {
  readonly step: string;
  readonly tool: string;
  readonly words: string | null;
  /** The facts its row shows (`callFields.shows`). */
  readonly shows?: Readonly<Record<string, unknown>>;
  readonly at: number;
}

/** The wakes that start no run when they fire: a watch, an idle close, an expected turn. */
const NO_RUN_WAKES: ReadonlySet<string> = new Set(["watchdog", "session-idle", "agent-turn-due"]);

export interface ConversationView {
  readonly stands?: ReturnType<typeof standsOf>;
  readonly conversationId: ConversationId;
  /** The conversation's sequence: its own revision. */
  readonly seq: number;
  readonly agent: ConversationAgent | null;
  /** How freely its agent works, once a person set it. */
  readonly runtimeMode?: RuntimeMode | null;
  /** The pool leases still bound to this conversation. */
  readonly leases: ReadonlyArray<ThreadLease>;
  readonly archived: boolean;
  /** When its record began, and when it last changed. */
  readonly createdAt: number;
  readonly updatedAt: number;
  /**
   * The run admitted, being sent, running or waiting; none while nothing is on. Never the
   * engine's own compaction (`HOUSEKEEPING`): it works on nothing of the person's, so nothing waits
   * on it: a working row over it held its Draft's Accept for a minute that showed nothing.
   */
  readonly activeRun: ViewRun | null;
  /** The runs waiting their turn, the oldest first; never the engine's own compaction. */
  readonly queued: ReadonlyArray<ViewRun>;
  /**
   * The run that ended last, never the engine's own compaction: its end is no result anybody
   * could see.
   */
  readonly lastEnded: ViewRun | null;
  /**
   * Where `lastEnded` was refused over whose login it is (`isRefusedAttempt`): the run that ended
   * last before it and was worked on, its result still the conversation's; none where nothing was.
   */
  readonly lastWorked?: ViewRun;
  /** A usage limit holds the queue until then (`unknown`: until a probe or the person). */
  readonly pausedUntil: number | "unknown" | null;
  readonly openRequests: ReadonlyArray<ViewRequest>;
  /**
   * The person's latest message that opened a run and asks something, as they wrote it, with what
   * it carried (a picture's label is in its text): one steered into a running run is a word on
   * that run, never the conversation's subject (Milo's second stress run read the steer as its
   * title), and a slash command or the server's resume prompt is no ask of theirs. Another Mate's
   * message (`from` a `mate`) is never the person speaking.
   */
  readonly lastPerson: {
    readonly text: string;
    readonly at: number;
    readonly attachments?: ReadonlyArray<{ readonly type: string; readonly mimeType?: string }>;
    /**
     * The task whose brief it is (a Take from the Board, or a task handed to an automated Mate):
     * its words are the brief the agent got, which nobody typed.
     */
    readonly task?: ItemTaskSource;
    readonly heldBriefRunId?: RunId;
  } | null;
  /**
   * The same, among the messages the person typed: a request a page sent for them (`from.panel`)
   * or a follow-up on a task (`task-message`) is a word on the conversation, never its subject —
   * what the person last asked; decisions read it.
   */
  readonly lastAsked: ConversationView["lastPerson"];
  /**
   * The latest ask whoever made it: `lastAsked`, or another Mate's message after it, with that
   * Mate (`mateMessage`): what the menu row and the header name the conversation by.
   */
  readonly latestAsk:
    | (NonNullable<ConversationView["lastPerson"]> & { readonly mateMessage?: MateMessageItem })
    | null;
  /**
   * The messages it sent other Mates that no answer met yet, oldest first: while no later run a
   * person's or a Mate's message started ended, and for at most `MATE_ANSWER_WAIT_MS`.
   */
  readonly awaits: ReadonlyArray<AwaitedAnswer>;
  /**
   * The Board tasks a person took into it, in the order of their latest Take
   * (`ConversationState.takes`). Absent: none.
   */
  readonly takenTasks?: ReadonlyArray<string>;
  /** The agent's latest words, once said whole. */
  readonly lastAgent: { readonly text: string; readonly at: number } | null;
  /** The newest call of the run on, while it runs. */
  readonly liveCall: ViewCall | null;
  /**
   * Background work alive after its turn: a helper's (`working`), or only work nobody waits on
   * (`monitoring`): a monitor, or a command the Mate itself left running in the background.
   */
  readonly background: "working" | "monitoring" | null;
  /**
   * The background work that keeps it working (`background`), oldest first: its helpers and their
   * own jobs; never a monitor, which watches for hours, nor a command the Mate left running as its
   * turn ended. Absent: none named.
   */
  readonly work?: ReadonlyArray<BackgroundWorkItem>;
  /** A helper is still running in this conversation, including after its turn ended. */
  readonly hasLiveHelpers?: true;
  /** Its background work ended and the agent's own turn on it is due (`AGENT_TURN_DUE_MS`). */
  readonly turnDue?: true;
  /**
   * A wake that starts a run is due now (an answered value's word to the agent, a restart's
   * continuation): the run is about to start, armed in the same commit that ended what came before.
   */
  readonly runDue?: true;
  /** A person's Stop is in force: the run on, or the session its work lives in, is being ended. */
  readonly stopping?: true;
  /**
   * What its runs at work are known to work on (`Run.about`), each once, oldest run first: the run
   * on, each run whose background work (a helper, a command) still runs or whose finished work
   * the agent's turn is due on, and each run a wake due now goes on from. Empty: none known.
   */
  readonly about: RunAbout;
  /**
   * While a usage limit pauses it (`pausedUntil`), what the runs waiting the pause out are known to
   * work on: each its usage wake will resume (`usageResumes`), each message queued meanwhile.
   * Absent: no pause, or none known.
   */
  readonly pauseAbout?: RunAbout;
  /**
   * The runs a usage limit ended that their usage wake will resume when it fires
   * (`usageWakeResumes`: never in an archived conversation or a crewmate's chat, nor once a person
   * message sent since runs instead). Absent: none.
   */
  readonly usageResumes?: ReadonlyArray<RunId>;
}

const decode = <S extends Schema.Top>(schema: S) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema as never)) as unknown as (
    json: string,
  ) => Effect.Effect<S["Type"], Schema.SchemaError>;

const decodeTrigger = decode(RunTrigger);
const decodePrincipal = decode(Principal);
const decodeEnd = decode(RunEnd);
const decodeAsk = decode(RequestAsk);
const decodeBody = decode(ItemBody);
const decodeSource = Schema.decodeUnknownEffect(RunEndSource);
const decodeAbout = decode(RunAbout);

interface RunRow {
  readonly run_id: string;
  readonly ordinal: number;
  readonly state: string;
  readonly trigger_json: string;
  readonly principal_json: string;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly queued_at: number;
  readonly admitted_at: number | null;
  readonly started_at: number | null;
  readonly ended_at: number | null;
  readonly unresponsive_since: number | null;
  readonly stop_asked_json: string | null;
}

const RUN_STATES: ReadonlySet<string> = new Set([
  "queued",
  "admitted",
  "sending",
  "running",
  "waiting",
  "ended",
]);

const runOf = (row: RunRow) =>
  Effect.gen(function* () {
    const run: ViewRun = {
      id: RunId.make(row.run_id),
      ordinal: row.ordinal,
      state: RUN_STATES.has(row.state) ? (row.state as RunState) : "unknown",
      trigger: yield* decodeTrigger(row.trigger_json),
      principal: yield* decodePrincipal(row.principal_json),
      end: row.end_json === null ? null : yield* decodeEnd(row.end_json),
      endSource: row.end_source === null ? null : yield* decodeSource(row.end_source),
      queuedAt: row.queued_at,
      admittedAt: row.admitted_at,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      unresponsiveSince: row.unresponsive_since,
      ...(row.stop_asked_json === null ? {} : { stopAsked: true as const }),
    };
    return run;
  });

/**
 * The engine's own compaction once a turn ended (`/compact` as a maintenance run joining it),
 * which its agent has not taken up (`RunTakenUp` clears `maintenance`): housekeeping, never a turn
 * of the Mate's. The client's rule for it is the same (`hidden` in client-runtime's mateEngine).
 */
const HOUSEKEEPING =
  "maintenance = 1 AND joins IS NOT NULL AND json_extract(trigger_json, '$.cause') = 'compaction' AND json_extract(trigger_json, '$.kind') = 'wake'";

/** `HOUSEKEEPING`, of a run as the state holds it. */
const isHousekeeping = (run: RunRecord | undefined): boolean =>
  run !== undefined && run.maintenance && run.joins !== null && isAutoCompaction(run);

/** The states of a run that works: admitted, not yet ended, not waiting on its person. */
const WORKING_STATES = ["admitted", "sending", "running"] as const;
/** The states of a conversation's active run: admitted and not yet ended. */
const ON_STATES = [...WORKING_STATES, "waiting"] as const;
const ON: ReadonlySet<string> = new Set(ON_STATES);

/**
 * Whether a run or a crew's work on a copy works in the Mate now and when that last changed, in
 * epoch milliseconds.
 */
export interface MateTurn {
  readonly running: boolean;
  readonly at: number;
}

/** The states of an effect asked and its outcome not yet recorded by its owner. */
const IN_FLIGHT_EFFECT_STATES = ["pending", "running", "settling"] as const;

/**
 * Whether any conversation, a crewmate's among them, has a run that works now, never one only
 * waiting on its person (the engine's `waiting`), or a crew's own work on a copy is in flight (an
 * effect it asked whose outcome it has not recorded: a landing, a check, a merge-in, a sweep, run
 * on the copy's host outside any crewmate's turn), dated from the record alone, so a restart moves
 * nothing: while work runs, the latest admission or resumption of a working run or ask of a crew's
 * effect in flight (each is a turn starting); otherwise the later of the newest run's end, when the
 * newest waiting run began waiting and the newest outcome a crew recorded; and with nothing ever,
 * the engine store's creation, its first migration. A run's resumption and wait are its own events,
 * read from its queueing on; an effect is asked in the step that wrote its `created_seq`.
 */
export const readMateTurn = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const runEvent = (type: "RunResumed" | "RunWaiting") => sql`
    SELECT MAX(e.at) FROM engine_event e
    WHERE e.conversation_id = r.conversation_id AND e.seq > r.seq AND e.run_id = r.run_id
      AND e.type = ${type}
  `;
  const [row] = yield* sql<{
    readonly working_since: number | null;
    readonly waiting_since: number | null;
    readonly ended_at: number | null;
    readonly crew_asked_at: number | null;
    readonly crew_recorded_at: number | null;
    readonly created_at: number;
  }>`
    SELECT
      (SELECT MAX(MAX(r.admitted_at, COALESCE((${runEvent("RunResumed")}), r.admitted_at)))
        FROM engine_run r JOIN engine_conversation c ON c.conversation_id = r.conversation_id
        WHERE c.owner_kind = 'conversation' AND ${sql.in("r.state", WORKING_STATES)}) AS working_since,
      (SELECT MAX((${runEvent("RunWaiting")}))
        FROM engine_run r JOIN engine_conversation c ON c.conversation_id = r.conversation_id
        WHERE c.owner_kind = 'conversation' AND r.state = 'waiting') AS waiting_since,
      (SELECT MAX(r.ended_at) FROM engine_run r JOIN engine_conversation c ON c.conversation_id = r.conversation_id
        WHERE c.owner_kind = 'conversation' AND r.state = 'ended') AS ended_at,
      (SELECT MAX(e.at) FROM engine_effect f
        JOIN engine_event e ON e.conversation_id = f.conversation_id AND e.seq = f.created_seq
        WHERE f.owner_kind = 'crew' AND ${sql.in("f.state", IN_FLIGHT_EFFECT_STATES)}) AS crew_asked_at,
      (SELECT MAX((SELECT e.at FROM engine_event e
          WHERE e.conversation_id = c.conversation_id AND e.type = 'EffectOutcomeRecorded'
          ORDER BY e.seq DESC LIMIT 1))
        FROM engine_conversation c WHERE c.owner_kind = 'crew') AS crew_recorded_at,
      (SELECT CAST(strftime('%s', MIN(created_at)) AS INTEGER) * 1000 FROM ${sql(ENGINE_MIGRATIONS_TABLE)}) AS created_at
  `;
  if (row === undefined) return yield* Effect.die("the turn lookup returned no row");
  if (row.working_since !== null || row.crew_asked_at !== null) {
    return {
      running: true,
      at: Math.max(row.working_since ?? -Infinity, row.crew_asked_at ?? -Infinity),
    };
  }
  const settled = Math.max(
    row.ended_at ?? -Infinity,
    row.waiting_since ?? -Infinity,
    row.crew_recorded_at ?? -Infinity,
  );
  return { running: false, at: Number.isFinite(settled) ? settled : row.created_at };
});

/** The view of one conversation; none when the engine has no record of it. */
export const readConversationView = (conversationId: ConversationId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const conversations = yield* Conversations;
    return yield* atHead(sql, conversations, conversationId, (client, state, head) =>
      head === undefined ? Effect.succeed(undefined) : projectView(client, state, head),
    );
  });

const projectView = (
  sql: SqlClient.SqlClient,
  state: ConversationState,
  head: { readonly head_seq: number; readonly updated_at: number },
) =>
  Effect.gen(function* () {
    const { conversationId } = state;
    const [first] = yield* sql<{ readonly at: number }>`
      SELECT at FROM engine_event WHERE conversation_id = ${conversationId} ORDER BY seq LIMIT 1
    `;
    const notEnded = yield* sql<RunRow>`
      SELECT * FROM engine_run WHERE conversation_id = ${conversationId}
        AND state != 'ended' AND NOT (${sql.literal(HOUSEKEEPING)})
      ORDER BY ordinal
    `;
    // Runs brought in from before the engine stand in the rows alone: the newest of those is the last.
    // One taken back before it started is the last only when nothing else ended.
    const takenBack = state.endedRuns.filter((id) => takenBackRun(state.runs[id]));
    const endedLast = state.endedRuns.findLast(
      (id) => !isHousekeeping(state.runs[id]) && !takenBack.includes(id),
    );
    const [ended] = yield* sql<RunRow>`
      SELECT * FROM engine_run WHERE conversation_id = ${conversationId} AND state = 'ended'
        AND ${endedLast === undefined ? sql`NOT (${sql.literal(HOUSEKEEPING)})` : sql`run_id = ${endedLast}`}
      ORDER BY ${sql.in("run_id", takenBack)}, ordinal DESC LIMIT 1
    `;
    const lastEnded = ended === undefined ? null : yield* runOf(ended);
    const [worked] = !isRefusedAttempt(lastEnded?.end)
      ? []
      : yield* sql<RunRow>`
          SELECT * FROM engine_run WHERE conversation_id = ${conversationId} AND state = 'ended'
            AND NOT (${sql.literal(HOUSEKEEPING)}) AND NOT ${sql.in("run_id", takenBack)}
            AND json_extract(end_json, '$.kind') IS NOT 'folded'
            AND COALESCE(json_extract(end_json, '$.admission.reason'), '') NOT IN ('not-permitted', 'unrecorded')
          ORDER BY ordinal DESC LIMIT 1
        `;
    const runs = yield* Effect.forEach(notEnded, runOf);
    const on = runs.find((run) => ON.has(run.state));
    const waitedMs = on === undefined ? undefined : state.runs[on.id]?.waitedMs;
    const activeRun =
      on === undefined
        ? null
        : {
            ...on,
            askedBy: state.runs[on.id]?.askedBy ?? null,
            ...(waitedMs === undefined ? {} : { waitedMs }),
          };
    const requests = yield* sql<{
      readonly request_id: string;
      readonly run_id: string;
      readonly at: number;
      readonly ask_json: string;
      readonly answerable: number;
      readonly seq: number;
      readonly rev: number;
    }>`
      SELECT request_id, run_id, at, ask_json, answerable, seq, rev FROM engine_request
      WHERE conversation_id = ${conversationId} AND state = 'open' ORDER BY seq
    `;
    const items = (
      where: {
        readonly kind: string;
        readonly open?: boolean;
        readonly by?: string;
        /** Leave out a person's message steered into a running run, unless that run is its own. */
        readonly opening?: true;
        /** Leave out a message a page sent for the person. */
        readonly typed?: true;
        /** Leave out another Mate's message: never the person's words. */
        readonly fromPerson?: true;
        /**
         * Leave out a message its person took back while it waited: its run ended stopped before
         * any agent had it, which leaves its delivery refused, and its words went back to them.
         * Leave out too one that moved: its copy stands for it.
         */
        readonly kept?: true;
      },
      limit = 1,
    ) =>
      sql<{
        readonly body_json: string;
        readonly at: number;
        readonly run_id: string | null;
        /** Its place in the conversation: a message sent again keeps its first one (`first`). */
        readonly place: number;
        readonly opened_seq: number;
      }>`
        SELECT body_json, run_id, opened_seq, coalesce(json_extract(body_json, '$.first.at'), at) AS at,
          coalesce(json_extract(body_json, '$.first.seq'), opened_seq) AS place
        FROM engine_item
        WHERE conversation_id = ${conversationId} AND kind = ${where.kind}
          ${where.open === undefined ? sql`` : sql`AND state = ${where.open ? "open" : "closed"}`}
          ${where.by === undefined ? sql`` : sql`AND json_extract(by_json, '$.kind') = ${where.by}`}
          ${where.opening === undefined ? sql`` : sql`AND (json_extract(body_json, '$.delivery.state') IS NOT 'steered' OR EXISTS (SELECT 1 FROM engine_run r WHERE r.run_id = engine_item.run_id AND json_extract(r.trigger_json, '$.itemId') = engine_item.item_id))`}
          ${where.typed === undefined ? sql`` : sql`AND json_extract(body_json, '$.from.panel') IS NULL AND json_extract(body_json, '$.from.kind') IS NOT 'task-message'`}
          ${where.fromPerson === undefined ? sql`` : sql`AND json_extract(body_json, '$.from.kind') IS NOT 'mate'`}
          ${where.kept === undefined ? sql`` : sql`AND json_extract(body_json, '$.movedTo') IS NULL AND NOT (json_extract(body_json, '$.delivery.state') = 'refused' AND EXISTS (SELECT 1 FROM engine_run r WHERE r.run_id = engine_item.run_id AND json_extract(r.end_json, '$.kind') = 'stopped'))`}
        ORDER BY opened_seq DESC LIMIT ${limit}
      `;
    const item = (where: Parameters<typeof items>[0]) =>
      Effect.map(items(where), (rows) => rows[0]);
    const textOf = (row: { readonly body_json: string; readonly at: number } | undefined) =>
      row === undefined
        ? Effect.succeed(null)
        : Effect.map(decodeBody(row.body_json), (body) => {
            if (!("text" in body) || typeof body.text !== "string") return null;
            const from = body.kind === "person" ? body.from : undefined;
            const task = from?.kind === "task" ? from.source : undefined;
            return {
              text: body.text,
              at: row.at,
              ...(body.kind === "person" ? { attachments: body.attachments } : {}),
              ...(from?.kind === "mate" ? { mateMessage: from.message } : {}),
              ...(task === undefined ? {} : { task }),
            };
          });
    // The person's newest message that asks something (`userAskOf`): a slash command, the
    // usage-limit resume or a crew card after their ask is no word of theirs, and the ask stays
    // what the conversation is about (a `/compact` left Mates' rows reading "Nothing asked yet").
    const lastAskOf = (where: { readonly typed?: true }) =>
      Effect.gen(function* () {
        for (let limit = ASK_WINDOW; ; limit *= 2) {
          const rows = yield* items(
            { kind: "person", opening: true, fromPerson: true, kept: true, ...where },
            limit,
          );
          // A message sent again stands before its row's own place: one not read yet can be newer
          // than it, and never newer than the oldest row read.
          const readFrom = rows.length < limit ? 0 : (rows.at(-1)?.opened_seq ?? 0);
          const newest = rows
            .filter((row) => row.place >= readFrom)
            .toSorted((left, right) => right.place - left.place)
            .slice(0, ASK_WINDOW);
          for (const row of newest) {
            const said = yield* textOf(row);
            if (said === null || userAskOf(said) === null) continue;
            if (said.task === undefined || row.run_id === null) return said;
            const runId = RunId.make(row.run_id);
            return taskActedFor(state, state.runs[runId]) === null
              ? said
              : { ...said, heldBriefRunId: runId };
          }
          if (readFrom === 0 || newest.length === ASK_WINDOW) return null;
        }
      });
    // The person's latest typed ask, and another Mate's latest message: whichever came later is
    // the latest ask. A Mate's message always has words, so it always asks.
    const lastAsks = Effect.gen(function* () {
      const asked = yield* lastAskOf({ typed: true });
      // The fold keeps which item it is: one row by its id, never a scan.
      const [mate] =
        state.lastMateItem === null
          ? []
          : yield* sql<{ readonly body_json: string; readonly at: number }>`
              SELECT body_json, at FROM engine_item WHERE item_id = ${state.lastMateItem}
            `;
      const fromMate = yield* textOf(mate);
      const said: ConversationView["latestAsk"] =
        fromMate !== null && (asked === null || fromMate.at > asked.at) ? fromMate : asked;
      return { said, asked };
    });
    const call = activeRun === null ? undefined : yield* item({ kind: "call", open: true });
    const callBody =
      call === undefined || call.run_id !== activeRun?.id
        ? undefined
        : yield* decodeBody(call.body_json);
    // A helper that ended and was woken by its own job works on under its closed item, for as long
    // as the session it lives in: the row says so, and Stop ends it.
    const session = state.session?.id;
    const woken = Object.entries(state.closedItems).flatMap(([runId, closed]) =>
      session === undefined || state.runs[runId]?.sessionId !== session
        ? []
        : Object.values(closed).flatMap(({ helper, itemId }) =>
            helper !== undefined && WORK_ALIVE.has(helper) ? [itemId] : [],
          ),
    );
    const work = yield* sql<{
      readonly body_json: string;
      readonly run_id: string | null;
      readonly by_kind: string | null;
      readonly helper_id: string | null;
      readonly at: number;
    }>`
      SELECT body_json, run_id, json_extract(by_json, '$.kind') AS by_kind,
        json_extract(by_json, '$.helperId') AS helper_id, at FROM engine_item
      WHERE conversation_id = ${conversationId} AND kind = 'work'
        AND (state = 'open' OR ${sql.in("item_id", woken)})
      ORDER BY opened_seq
    `;
    const alive = (yield* Effect.forEach(work, (row) =>
      Effect.map(decodeBody(row.body_json), (body) => ({ body, row })),
    )).flatMap(({ body, row }) =>
      body.kind === "work" && WORK_ALIVE.has(body.status) ? [{ body, row }] : [],
    );
    // A helper's own job is its helper's work, never the Mate's own; while its helper runs it is
    // that helper's to name (Eli, 2026-10-14: its helpers' shells read as its own background jobs).
    const helpersAlive = new Set(
      alive.flatMap(({ body }) => (body.workKind === "helper" ? [body.work] : [])),
    );
    // What the conversation waits on after its turn: its helpers, agents doing the turn's work,
    // and what they started. A command the Mate itself left running is its job, not its turn's
    // work: its turn's end is the agent's word that it is done, so it keeps no Draft from Accept
    // and no Mate working (Karel, 2026-12-20: Finn's `zcp work`, moved to the background at its
    // timeout, held Draft #1's Accept and his Stop after he said it was ready). Its end wakes the agent,
    // whose turn then works as any other.
    const waitedOn = alive.filter(
      ({ body, row }) => body.workKind === "helper" || row.by_kind === "helper",
    );
    const named = waitedOn.flatMap(({ body, row }): ReadonlyArray<BackgroundWorkItem> =>
      row.helper_id !== null && helpersAlive.has(row.helper_id)
        ? []
        : [{ title: body.title, of: "helper", since: row.at }],
    );
    const asks = yield* lastAsks;
    const now = yield* Clock.currentTimeMillis;
    // A usage wake goes on from its run only as its pause waits out (`usageResumes`), never by
    // coming due: a boot after the reset finds it due before it fires, perhaps on a run a newer
    // message replaced.
    const wakesDue = Object.values(state.wakes).filter(
      (wake) =>
        !NO_RUN_WAKES.has(wake.kind) && !isUsageWake(wake.kind) && wake.dueAt <= head.updated_at,
    );
    const usageResumes = Object.values(state.wakes).flatMap((wake) =>
      isUsageWake(wake.kind) && wake.joins !== null && usageWakeResumes(state, wake)
        ? [wake.joins]
        : [],
    );
    // The runs at work: the one on (admitted, on its way, running or waiting); each whose
    // helpers' work runs on (never a monitor or a command the Mate left running, which keep no
    // turn working); each whose finished work its agent's turn is due on, from the moment the
    // work ends; and each a wake due now goes on from.
    const atWork = new Set<string>([
      ...(activeRun === null ? [] : [activeRun.id]),
      ...waitedOn.flatMap(({ row }) => (row.run_id === null ? [] : [row.run_id])),
      ...state.reportsDue,
      ...wakesDue.flatMap((wake) => (wake.joins === null ? [] : [wake.joins])),
    ]);
    // While a usage limit pauses the conversation, the runs that wait it out: each its usage wake
    // will resume, and each message queued meanwhile, which runs once it resets.
    const pauseRuns = new Set<string>(
      state.pausedUntil === null
        ? []
        : [...usageResumes, ...runs.flatMap((run) => (run.state === "queued" ? [run.id] : []))],
    );
    const aboutOf = (ids: ReadonlySet<string>) =>
      Effect.gen(function* () {
        if (ids.size === 0) return [];
        const rows = yield* sql<{ readonly about_json: string }>`
          SELECT about_json FROM engine_run
          WHERE ${sql.in("run_id", [...ids])} AND about_json IS NOT NULL ORDER BY ordinal
        `;
        const about: RunDraft[] = [];
        for (const row of rows)
          for (const draft of yield* decodeAbout(row.about_json))
            if (!about.some((held) => sameRunDraft(held, draft))) about.push(draft);
        return about;
      });
    const about = yield* aboutOf(atWork);
    const pauseAbout = yield* aboutOf(pauseRuns);
    const view: ConversationView = {
      conversationId,
      seq: head.head_seq,
      agent: state.agent,
      runtimeMode: state.runtimeMode,
      leases: state.leases.map(({ lease }) => lease),
      archived: state.archived,
      createdAt: first?.at ?? head.updated_at,
      updatedAt: head.updated_at,
      activeRun,
      queued: runs.filter((run) => run.state === "queued"),
      lastEnded,
      ...(worked === undefined ? {} : { lastWorked: yield* runOf(worked) }),
      pausedUntil: state.pausedUntil,
      openRequests: yield* Effect.forEach(requests, (row) => {
        const request = state.requests[row.request_id];
        return Effect.map(decodeAsk(row.ask_json), (ask) => ({
          id: RequestId.make(row.request_id),
          runId: RunId.make(row.run_id),
          at: row.at,
          ask,
          answerable: row.answerable === 1,
          ...(request === undefined ? {} : { reasked: wasCut(request) }),
          ...(row.rev > row.seq ? { reopenedAt: row.rev } : {}),
        }));
      }),
      lastPerson: yield* lastAskOf({}),
      lastAsked: asks.asked,
      latestAsk: asks.said,
      // Waited on for at most a day; the fold drops one a later run a message started outlived.
      awaits: state.awaits.filter((awaited) => now - awaited.at < MATE_ANSWER_WAIT_MS),
      ...(state.takes.length === 0 ? {} : { takenTasks: state.takes.map(({ taskId }) => taskId) }),
      lastAgent: yield* textOf(yield* item({ kind: "note", open: false, by: "mate" })),
      liveCall:
        callBody?.kind === "call" && call !== undefined
          ? {
              step: callBody.step,
              tool: callBody.tool.name,
              words: callBody.words,
              ...(callBody.shows === undefined ? {} : { shows: callBody.shows }),
              at: call.at,
            }
          : null,
      background: alive.length === 0 ? null : named.length === 0 ? "monitoring" : "working",
      ...(named.length === 0 ? {} : { work: named }),
      ...(helpersAlive.size === 0 ? {} : { hasLiveHelpers: true as const }),
      ...(Object.values(state.wakes).some((wake) => wake.kind === "agent-turn-due")
        ? { turnDue: true as const }
        : {}),
      ...(wakesDue.length > 0 ? { runDue: true as const } : {}),
      about,
      ...(pauseAbout.length === 0 ? {} : { pauseAbout }),
      ...(usageResumes.length === 0 ? {} : { usageResumes }),
      // A Stop is in force on the run it was asked of, or, with no run at work, on the session it
      // closes; a later run admitted while that session still closes is not stopping.
      ...((
        activeRun === null
          ? state.closing?.reason === "stop"
          : state.runs[activeRun.id]?.stopAsked != null
      )
        ? { stopping: true as const }
        : {}),
    };
    const projected: ConversationView = { ...view, stands: standsOf(state, now) };
    return projected;
  });

/** Every conversation's view, and the conversations whose view could not be read. */
export interface ConversationList {
  readonly views: ReadonlyArray<ConversationView>;
  /** Conversations the engine holds whose view could not be read now: never "none". */
  readonly unread: ReadonlyArray<ConversationId>;
  /** Every conversation was listed and read: only then is a conversation not listed none. */
  readonly complete: boolean;
}

export const conversationIds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly conversation_id: string }>`
    SELECT conversation_id FROM engine_conversation WHERE owner_kind = 'conversation' ORDER BY rowid
  `;
  return rows.map((row) => ConversationId.make(row.conversation_id));
});

/**
 * Every lease bound to a conversation, with the task whose run acquired it and its title, and whether every
 * conversation's record was read.
 */
export interface ConversationLeases {
  readonly leases: ReadonlyArray<{
    readonly conversationId: ConversationId;
    readonly archived: boolean;
    readonly lease: ThreadLease;
    readonly taskId: string | null;
    /** That task's title, as the conversation heads it; `null`: no task, or none it holds. */
    readonly taskTitle: string | null;
  }>;
  /** False when a record could not be read: what it holds is not known, never none. */
  readonly complete: boolean;
}

/**
 * The title of a task a conversation took, as the conversation heads it: from the newest brief that
 * brought it. None where no brief of it is held, or it could not be read (logged).
 */
const takenTaskTitle = (conversationId: ConversationId, taskId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ readonly body_json: string }>`
      SELECT body_json FROM engine_item
      WHERE conversation_id = ${conversationId} AND kind = 'person'
        AND json_extract(body_json, '$.from.kind') = 'task'
        AND json_extract(body_json, '$.from.taskId') = ${taskId}
        AND json_extract(body_json, '$.from.source') IS NOT NULL
      ORDER BY opened_seq DESC LIMIT 1
    `;
    if (row === undefined) return null;
    const body = yield* decodeBody(row.body_json);
    return body.kind === "person" && body.from.kind === "task"
      ? taskTitleOf(body.from.source)
      : null;
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.logWarning("Mate engine: a taken task's title could not be read", {
        conversationId,
        taskId,
        cause,
      }).pipe(Effect.as(null)),
    ),
  );

/** The conversations an origin delivery of one repository may answer, and whether every record was read. */
export interface ConversationOriginAsks {
  readonly conversationIds: ReadonlyArray<ConversationId>;
  /** Every conversation's record was read: only then is one not listed without such an ask. */
  readonly complete: boolean;
}

/**
 * The conversations holding an open origin or mirror ask an origin told of `repo` at `url` may
 * answer (`originMayAnswer`), from their records alone (an `origin` delivery from HQ answers them), and whether every record was read.
 */
export const readOriginAsks = (repo: string, url: string | null) =>
  Effect.gen(function* () {
    const conversations = yield* Conversations;
    const asking: Array<ConversationId> = [];
    let complete = true;
    for (const conversationId of yield* conversationIds) {
      const requests = yield* conversations.state(conversationId).pipe(
        Effect.map((state) => Object.values(state.requests)),
        Effect.catchCause((cause) =>
          Effect.logWarning("Mate engine: a conversation's record could not be read", {
            conversationId,
            cause,
          }).pipe(Effect.as(undefined)),
        ),
      );
      if (requests === undefined) complete = false;
      else if (requests.some((request) => originMayAnswer(request, repo, url)))
        asking.push(conversationId);
    }
    return { conversationIds: asking, complete } satisfies ConversationOriginAsks;
  });

/** An open card that asks a person for a value, and the conversation it stands in. */
export type ConversationValueAsk = OpenValueAsk & { readonly conversationId: ConversationId };

/**
 * The open asks for a value (`openValueAsks`), of one conversation or of every one, from their
 * records alone. A record that cannot be read is logged; the next read tries it.
 */
export const readValueAsks = (only?: ConversationId) =>
  Effect.gen(function* () {
    const conversations = yield* Conversations;
    const asks: Array<ConversationValueAsk> = [];
    for (const conversationId of only === undefined ? yield* conversationIds : [only]) {
      const open = yield* conversations.state(conversationId).pipe(
        Effect.map(openValueAsks),
        Effect.catchCause((cause) =>
          Effect.logWarning("Mate engine: a conversation's record could not be read", {
            conversationId,
            cause,
          }).pipe(Effect.as([])),
        ),
      );
      for (const ask of open) asks.push({ conversationId, ...ask });
    }
    return asks as ReadonlyArray<ConversationValueAsk>;
  });

/**
 * The leases each conversation the engine holds a record of is bound to, from its record, and the
 * title of each lease's task from the brief that brought it — never its view, which reads its runs,
 * requests and items besides. One whose record cannot be
 * read is logged and leaves the list incomplete; the next read tries it again.
 */
export const readConversationLeases = Effect.gen(function* () {
  const conversations = yield* Conversations;
  const leases: Array<ConversationLeases["leases"][number]> = [];
  let complete = true;
  for (const conversationId of yield* conversationIds) {
    const state = yield* conversations.state(conversationId).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("Mate engine: a conversation's record could not be read", {
          conversationId,
          cause,
        }).pipe(Effect.as(undefined)),
      ),
    );
    if (state === undefined) complete = false;
    else {
      for (const { lease, taskId } of state.leases) {
        const taskTitle = taskId === null ? null : yield* takenTaskTitle(conversationId, taskId);
        leases.push({ conversationId, archived: state.archived, lease, taskId, taskTitle });
      }
    }
  }
  return { leases, complete } satisfies ConversationLeases;
});
