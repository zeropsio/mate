/**
 * The wire's reads of the record: runs (with their summary), items and requests as the clients
 * draw them, by window, by change since a cursor, by page, and an item's whole part. Read from the
 * projections the store writes in each step's transaction; nothing here writes.
 *
 * @module engine/wire/records
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import {
  ENGINE_WIRE_BUDGETS,
  Item,
  PAGE_HEIGHTS_KEPT,
  PAGE_WIDTH_MAX,
  PAGE_WIDTH_MIN,
  queuedBehind,
  ItemId,
  Request,
  RunRecord,
  type ConversationId,
  type EngineWindow,
  type RunId,
} from "@t3tools/contracts";

import { ITEM_TEXT_LIMIT } from "../pump/toCore.ts";
import { turnStateOf } from "../read/runState.ts";
import { dropSentRunOfItem } from "../store/runSent.ts";
import { EMPTY_TALLY, tallyOf, type RunTally } from "../store/runTally.ts";

const decodeRun = Schema.decodeUnknownEffect(RunRecord);
const decodeItem = Schema.decodeUnknownEffect(Item);
const decodeRequest = Schema.decodeUnknownEffect(Request);

declare const membership: unique symbol;
export type WindowMembership =
  | { readonly stays: true; readonly [membership]: true }
  | { readonly stays: false; readonly [membership]: false };

const required = { stays: true } as WindowMembership;
const optionalWork = { stays: false } as WindowMembership;

/** Ends that cut a run before it finished, to go on in its continuation: it has not answered. */
const CUT_ENDS: ReadonlySet<string> = new Set(["usage-limit", "cut-by-restart"]);

/** A run's end's kind from its stored record, read loosely: none for an unreadable one. */
const endKindOf = (endJson: string | null): string => {
  if (endJson === null) return "";
  try {
    const kind = (JSON.parse(endJson) as { readonly kind?: unknown } | null)?.kind;
    return typeof kind === "string" ? kind : "";
  } catch {
    return "";
  }
};

/** The run a folded run's message went in, from its stored end: none for any other end. */
const foldedInto = (endJson: string | null): string | null => {
  if (endKindOf(endJson) !== "folded") return null;
  const into = (parse(endJson) as { readonly into?: unknown } | null)?.into;
  return typeof into === "string" ? into : null;
};

interface RunRow {
  readonly run_id: string;
  readonly conversation_id: string;
  readonly ordinal: number;
  readonly seq: number;
  readonly rev: number;
  readonly trigger_json: string;
  readonly joins: string | null;
  readonly principal_json: string;
  readonly state: string;
  readonly maintenance: number;
  readonly waiting_on: string | null;
  readonly stop_asked_json: string | null;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly session_id: string | null;
  readonly provider_turn_id: string | null;
  readonly queued_at: number;
  readonly admitted_at: number | null;
  readonly started_at: number | null;
  readonly ended_at: number | null;
  readonly unresponsive_since: number | null;
  readonly agent_json: string | null;
  readonly about_json: string | null;
}

export interface ItemRow {
  readonly item_id: string;
  readonly conversation_id: string;
  readonly run_id: string | null;
  readonly kind: string;
  readonly by_json: string;
  readonly body_json: string;
  readonly opened_seq: number;
  readonly rev: number;
  readonly at: number;
}

interface RequestRow {
  readonly request_id: string;
  readonly conversation_id: string;
  readonly run_id: string;
  readonly seq: number;
  readonly rev: number;
  readonly at: number;
  readonly ask_json: string;
  readonly answerable: number;
  readonly state: string;
  readonly principal_json: string;
  readonly answer_json: string | null;
}

const parse = (text: string | null): unknown => (text === null ? null : JSON.parse(text));
/** Names as the JSON array SQLite reads with `json_each`. */
const encodeNames = Schema.encodeSync(Schema.fromJsonString(Schema.Array(Schema.String)));

const itemOfRow = (row: ItemRow) =>
  decodeItem({
    ...(parse(row.body_json) as object),
    id: row.item_id,
    conversationId: row.conversation_id,
    runId: row.run_id,
    seq: row.opened_seq,
    rev: row.rev,
    at: row.at,
    by: parse(row.by_json),
  });

const requestOfRow = (row: RequestRow) =>
  decodeRequest({
    id: row.request_id,
    conversationId: row.conversation_id,
    runId: row.run_id,
    seq: row.seq,
    rev: row.rev,
    at: row.at,
    ask: parse(row.ask_json),
    state: row.state,
    answerable: row.answerable === 1,
    ...(row.answer_json === null ? {} : { answer: parse(row.answer_json) }),
    principal: parse(row.principal_json),
  });

/** A record this build cannot read is left out (and logged), never the whole read. */
/** Items read from their rows, one that does not decode left out and logged. */
export const itemsOfRows = (rows: ReadonlyArray<ItemRow>) => readable(rows, itemOfRow);

const readable = <Row, A, E>(rows: ReadonlyArray<Row>, read: (row: Row) => Effect.Effect<A, E>) =>
  Effect.forEach(rows, (row) =>
    read(row).pipe(
      Effect.map((value) => [value]),
      Effect.catchCause((cause) =>
        Effect.logWarning("Mate engine wire: a record could not be read", cause).pipe(
          Effect.as([] as Array<A>),
        ),
      ),
    ),
  ).pipe(Effect.map((all) => all.flat()));

/**
 * The tools a call failed with in a card's runs (the runs a card draws together): a failure a
 * card's face says, and the calls that may have recovered from it.
 *
 * It is a read of those runs' items: a `+` before `conversation_id` and `kind` keeps SQLite from
 * answering it off the conversation's index, which walks every call the conversation ever made
 * (0.4–1 s a read on a long conversation, 20 ms without). The rows read are the same.
 */
const failedToolsRead = (
  sql: SqlClient.SqlClient,
  conversation: ConversationId,
  card: ReadonlyArray<string>,
) => sql<{ readonly tool: unknown }>`
  SELECT json_extract(failed.body_json, '$.result.toolName') AS tool FROM engine_item failed
  WHERE +failed.conversation_id = ${conversation}
    AND failed.run_id IN (SELECT value FROM json_each(${encodeNames(card)}))
    AND +failed.kind = 'call' AND json_extract(failed.body_json, '$.state') = 'failed'
`;

/**
 * A page of a run's items, as `runPage` reads it. `failed` says where a failed call counts for
 * `tools`: the card's runs, read here; or the tools already read from them (`failedToolsRead`),
 * by a reader of many of a card's runs, which would else read the whole card again for each.
 *
 * The read of the calls that started background work is of this run's items, kept off the
 * conversation's index the same way: that one walks every work item the conversation holds.
 */
const runItemsRead = (
  sql: SqlClient.SqlClient,
  conversation: ConversationId,
  runId: RunId,
  options: {
    readonly beforeSeq?: number;
    readonly afterSeq?: number;
    readonly only?: "outcome";
    readonly tools?: ReadonlyArray<string>;
    readonly limit: number;
  },
  failed: { readonly card: ReadonlyArray<string> } | { readonly tools: ReadonlyArray<unknown> },
) => {
  const resulted =
    options.tools === undefined
      ? sql`json_extract(body_json, '$.result') IS NOT NULL`
      : sql`(EXISTS (SELECT 1 FROM json_each(${encodeNames(options.tools)}) AS named
            WHERE json_extract(body_json, '$.result.toolName') GLOB named.value)
          OR json_extract(body_json, '$.result.toolName') IN (${
            "tools" in failed
              ? sql`SELECT value FROM json_each(${JSON.stringify(failed.tools)})`
              : failedToolsRead(sql, conversation, failed.card)
          }))`;
  return sql<ItemRow>`
    SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND run_id = ${runId}
      ${options.beforeSeq === undefined ? sql`` : sql`AND opened_seq < ${options.beforeSeq}`}
      ${options.afterSeq === undefined ? sql`` : sql`AND opened_seq > ${options.afterSeq}`}
      ${
        options.only === "outcome"
          ? sql`AND (kind = 'work' OR (kind = 'call' AND (
              ${resulted}
              OR json_extract(body_json, '$.step') = 'look'
              OR item_id IN (
                SELECT json_extract(body_json, '$.call') FROM engine_item
                WHERE +conversation_id = ${conversation} AND +kind = 'work' AND run_id = ${runId}))))`
          : sql``
      }
    ORDER BY opened_seq ${options.afterSeq !== undefined ? sql`ASC` : sql`DESC`} LIMIT ${options.limit + 1}
  `;
};

/** The runs a run's card draws together, among a conversation's groups; none when it is in none. */
export const cardOf = (
  groups: ReadonlyArray<{ readonly runs: ReadonlyArray<string> }>,
  runId: string,
): ReadonlyArray<string> | undefined => groups.find((group) => group.runs.includes(runId))?.runs;

/** A run's looks at the Mate's own designs, as its summary says them; nothing for none. */
const designLooksOf = (tally: RunTally) => {
  const looks = Object.values(tally.designLooks ?? {});
  return looks.length === 0
    ? {}
    : {
        designLooks: {
          calls: looks.reduce((sum, count) => sum + count, 0),
          screens: looks.length,
        },
      };
};

export const makeRecords = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** The runs with what they hold counted, as their tallies were folded at commit. */
  const withSummaries = (rows: ReadonlyArray<RunRow>) =>
    Effect.gen(function* () {
      if (rows.length === 0) return [];
      const stored = yield* sql<{ readonly run_id: string; readonly tally_json: string }>`
        SELECT run_id, tally_json FROM engine_run_tally
        WHERE ${sql.in(
          "run_id",
          rows.map((row) => row.run_id),
        )}
      `;
      const tallies = new Map(stored.map((row) => [row.run_id, tallyOf(row.tally_json)]));
      const sorted = (counts: Readonly<Record<string, number>>) =>
        Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
      const summaryOf = (id: string, endJson: string | null) => {
        const tally = tallies.get(id) ?? EMPTY_TALLY;
        // A run a usage limit or a restart cut has not answered: its last words are cut words, and
        // the ask's answer is the one its continuation gives (the owner's B5, 2026-10-12).
        const cut = CUT_ENDS.has(endKindOf(endJson));
        return {
          items: tally.items,
          calls: sorted(tally.calls),
          tools: sorted(tally.tools),
          edited: Object.keys(tally.editPaths).length + tally.unnamedEdits,
          ...(tally.drew === undefined || tally.drew.length === 0 ? {} : { drew: tally.drew }),
          ...designLooksOf(tally),
          answerItemId: cut || tally.answer === null ? null : ItemId.make(tally.answer.itemId),
          lastItemSeq: tally.lastItemSeq,
        };
      };
      return yield* readable(rows, (row) =>
        decodeRun({
          id: row.run_id,
          conversationId: row.conversation_id,
          ordinal: row.ordinal,
          seq: row.seq,
          rev: row.rev,
          trigger: parse(row.trigger_json),
          joins: row.joins,
          principal: parse(row.principal_json),
          state: row.state,
          maintenance: row.maintenance === 1,
          waitingOn:
            row.waiting_on === null ? null : { kind: "request", requestId: row.waiting_on },
          stopAsked: parse(row.stop_asked_json),
          end: parse(row.end_json),
          endSource: row.end_source,
          sessionId: row.session_id,
          providerTurnId: row.provider_turn_id,
          queuedAt: row.queued_at,
          admittedAt: row.admitted_at,
          startedAt: row.started_at,
          endedAt: row.ended_at,
          unresponsiveSince: row.unresponsive_since,
          ...(row.agent_json === null ? {} : { agent: parse(row.agent_json) }),
          ...(row.about_json === null ? {} : { about: parse(row.about_json) }),
          summary: summaryOf(row.run_id, row.end_json),
        }),
      ).pipe(Effect.map((runs) => runs.map((run) => ({ ...run, turnState: turnStateOf(run) }))));
    });

  // `+conversation_id` keeps SQLite off the conversation's own indexes: it reads the runs named,
  // never every record an old conversation holds to find them.
  const runsById = (conversation: ConversationId, ids: ReadonlyArray<string>) =>
    ids.length === 0
      ? Effect.succeed([])
      : sql<RunRow>`
          SELECT * FROM engine_run WHERE +conversation_id = ${conversation}
            AND ${sql.in("run_id", ids)}
          ORDER BY ordinal
        `.pipe(Effect.flatMap(withSummaries));

  /**
   * Each published page with the heights clients laid it out at (`engine_page_height`), by
   * width: kept beside its call, never in its record, so a later view paints at them.
   */
  const withPageHeights = (decoded: ReadonlyArray<Item>) =>
    Effect.gen(function* () {
      const pages = decoded.flatMap((item) =>
        item.kind === "call" && item.result?.page !== undefined ? [item.id as string] : [],
      );
      if (pages.length === 0) return decoded;
      const rows = yield* sql<{
        readonly item_id: string;
        readonly width: number;
        readonly height: number;
      }>`
        SELECT item_id, width, height FROM engine_page_height
        WHERE ${sql.in("item_id", pages)} ORDER BY width
      `;
      if (rows.length === 0) return decoded;
      return decoded.map((item): Item => {
        if (item.kind !== "call" || item.result?.page === undefined) return item;
        const heights = rows
          .filter((row) => row.item_id === item.id)
          .map((row) => [row.width, row.height] as const);
        return heights.length === 0
          ? item
          : { ...item, result: { ...item.result, page: { ...item.result.page, heights } } };
      });
    });

  /**
   * Each message and closed thought whole: the record keeps a long one's beginning in its body
   * (`ITEM_TEXT_LIMIT` characters of a message, a thought's preview) and the whole as its detail,
   * and the wire cuts it to its budget saying so (`fitItem`), so a client reads the rest on demand.
   * One read here for them all: sent as previews, a card asks for each of its thoughts on its own.
   */
  const withWholeWords = (decoded: ReadonlyArray<Item>) =>
    Effect.gen(function* () {
      const long = decoded.flatMap((item) =>
        (item.kind === "note" && item.text.length >= ITEM_TEXT_LIMIT) ||
        (item.kind === "thought" && !item.streaming && item.preview.length < item.length)
          ? [item.id as string]
          : [],
      );
      if (long.length === 0) return decoded;
      const rows = yield* sql<{ readonly item_id: string; readonly body: string }>`
        SELECT item_id, body FROM engine_item_detail WHERE ${sql.in("item_id", long)}
      `;
      if (rows.length === 0) return decoded;
      const whole = new Map(rows.map((row) => [row.item_id, row.body]));
      return decoded.map((item): Item => {
        const text = whole.get(item.id);
        if (text === undefined) return item;
        if (item.kind === "note") return { ...item, text };
        return item.kind === "thought" ? { ...item, preview: text } : item;
      });
    });

  const items = (rows: ReadonlyArray<ItemRow>) =>
    readable(rows, itemOfRow).pipe(Effect.flatMap(withPageHeights), Effect.flatMap(withWholeWords));
  const requests = (rows: ReadonlyArray<RequestRow>) => readable(rows, requestOfRow);

  /** The sequence space the tables were made in. */
  const origin = sql<{
    readonly origin: string;
  }>`SELECT origin FROM engine_origin WHERE id = 1`.pipe(
    Effect.map((rows) => rows[0]?.origin ?? "none"),
  );

  const head = (conversation: ConversationId) =>
    sql<{ readonly head_seq: number }>`
      SELECT head_seq FROM engine_conversation WHERE conversation_id = ${conversation}
    `.pipe(Effect.map((rows) => rows[0]?.head_seq ?? 0));

  /**
   * Run groups, the newest first: a run that joins none roots a group (a person's message, a
   * wake of its own), and every run that joins into it belongs to it. A person's message queued
   * while a run worked belongs to that run's group (`queuedBehind`), as the client draws it on that
   * run's card, and one folded into a later run's turn to that run's: a reload's window holds the
   * card whole.
   */
  const groups = (conversation: ConversationId) =>
    Effect.gen(function* () {
      const rows = yield* sql<{
        readonly run_id: string;
        readonly ordinal: number;
        readonly joins: string | null;
        readonly trigger_json: string;
        readonly queued_at: number;
        readonly started_at: number | null;
        readonly ended_at: number | null;
        readonly end_json: string | null;
      }>`
        SELECT run_id, ordinal, joins, trigger_json, queued_at, started_at, ended_at, end_json
        FROM engine_run WHERE conversation_id = ${conversation}
        ORDER BY ordinal
      `;
      const timed = rows.map((row) => ({
        id: row.run_id,
        ordinal: row.ordinal,
        queuedAt: row.queued_at,
        startedAt: row.started_at,
        endedAt: row.ended_at,
      }));
      // `queuedBehind` read from the newest back, and no further than any earlier run worked:
      // `reach[i]` is the latest a run up to `i` worked until (one not ended works on), so where
      // it is past, no earlier run was working when the message was queued. A run queued after
      // its predecessor ended stops at once, not after every run the conversation ever held.
      const reach: Array<number> = [];
      let latest = Number.NEGATIVE_INFINITY;
      for (const run of timed) {
        if (run.startedAt !== null) latest = Math.max(latest, run.endedAt ?? Infinity);
        reach.push(latest);
      }
      const behind = (index: number) => {
        const queuedAt = timed[index]!.queuedAt;
        for (let earlier = index - 1; earlier >= 0 && reach[earlier]! > queuedAt; earlier--) {
          const run = timed[earlier]!;
          if (queuedBehind([run], timed[index]!) !== undefined) return run;
        }
        return undefined;
      };
      const parent = new Map<string, string>();
      rows.forEach((row, index) => {
        const into = foldedInto(row.end_json);
        if (row.joins !== null) parent.set(row.run_id, row.joins);
        else if (into !== null) parent.set(row.run_id, into);
        else if ((parse(row.trigger_json) as { readonly kind?: string }).kind === "person") {
          const run = behind(index);
          if (run !== undefined) parent.set(row.run_id, run.id);
        }
      });
      const byId = new Map(rows.map((row) => [row.run_id, row]));
      const rootOf = (id: string): { readonly run_id: string; readonly ordinal: number } => {
        let row = byId.get(id)!;
        for (let hops = 0; parent.has(row.run_id) && hops < 1_000; hops++) {
          const next = byId.get(parent.get(row.run_id)!);
          if (next === undefined) break;
          row = next;
        }
        return row;
      };
      const members = new Map<string, { ordinal: number; runs: Array<string> }>();
      for (const row of rows) {
        const root = rootOf(row.run_id);
        const group = members.get(root.run_id) ?? { ordinal: root.ordinal, runs: [] };
        group.runs.push(row.run_id);
        members.set(root.run_id, group);
      }
      return [...members.values()].sort((a, b) => b.ordinal - a.ordinal);
    });

  /** The groups a window or a page holds, and whether older ones exist before them. */
  const pickGroups = (
    all: ReadonlyArray<{ readonly ordinal: number; readonly runs: ReadonlyArray<string> }>,
    count: number,
    beforeOrdinal?: number,
  ) => {
    const older = beforeOrdinal === undefined ? all : all.filter((g) => g.ordinal < beforeOrdinal);
    const picked = older.slice(0, Math.max(1, count));
    const oldestOrdinal = picked.at(-1)?.ordinal ?? null;
    const window: EngineWindow = {
      oldestOrdinal,
      earlier: oldestOrdinal !== null && all.some((group) => group.ordinal < oldestOrdinal),
    };
    return { groups: picked, runIds: picked.flatMap((group) => group.runs), window };
  };

  /** The runs' asks, those still open left out. */
  const settledRequests = (conversation: ConversationId, runIds: ReadonlyArray<string>) =>
    runIds.length === 0
      ? Effect.succeed([])
      : sql<RequestRow>`
          SELECT * FROM engine_request
          WHERE conversation_id = ${conversation} AND ${sql.in("run_id", runIds)}
            AND state != 'open'
          ORDER BY seq
        `;

  /**
   * What a window shows of a run whatever its state: a person's messages, the Mate's next words
   * after each one sent into the run, crew cards, asks, published pages, the plans it proposed and the
   * answer. By the runs' items (`+conversation_id`, as `runsById`), never a scan of every item.
   */
  const shownItems = (
    conversation: ConversationId,
    runIds: ReadonlyArray<string>,
    runs: ReadonlyArray<RunRecord>,
  ) => {
    const answers = runs.flatMap((run) =>
      run.summary.answerItemId === null ? [] : [run.summary.answerItemId],
    );
    return runIds.length === 0
      ? Effect.succeed([])
      : sql<ItemRow>`
          SELECT * FROM engine_item WHERE +conversation_id = ${conversation}
            AND ${sql.in("run_id", runIds)}
            AND (kind IN ('person', 'request')
              OR (kind = 'note' AND json_extract(body_json, '$.card') IS NOT NULL)
              OR (kind = 'note' AND json_extract(body_json, '$.answer') = 1)
              OR (kind = 'call' AND json_extract(body_json, '$.result.page') IS NOT NULL)
              OR (kind = 'note' AND item_id IN (
                SELECT (
                  SELECT said.item_id FROM engine_item AS said
                  WHERE said.run_id = asked.run_id AND said.opened_seq > asked.opened_seq
                    AND said.kind = 'note' AND json_extract(said.by_json, '$.kind') = 'mate'
                  ORDER BY said.opened_seq LIMIT 1
                )
                FROM engine_item AS asked
                WHERE ${sql.in("asked.run_id", runIds)} AND asked.kind = 'person'
                  AND json_extract(asked.body_json, '$.delivery.state') = 'steered'
              ))
              ${answers.length === 0 ? sql`` : sql`OR ${sql.in("item_id", answers)}`})
          ORDER BY opened_seq
        `;
  };

  /**
   * What a window shows of its runs: the runs, every person message, the words that answered one
   * sent into a run, every crew card, request and answer, every page published above an answer,
   * every open request (wherever it was asked), the newest items of each run not ended, the items
   * loose of any run since its oldest run began, the
   * background work whose end woke a run it holds (`trigger.wokenBy`), every job still running and
   * each one that ended since a working run began, wherever its run is, each with the call that
   * started it where its run is held, and every item `pinned` (`WindowPins`: a live crew run's
   * card), wherever its run is. A crew card opens its run as a person's message does, so it paints
   * with the conversation; a woken run's card quotes the work that woke it, and the band under a
   * working run draws its jobs, so that work paints with them too: an ended run's work comes only
   * with its closed cards (`RunSummary.cards`, read after a snapshot when over their budget), a
   * working run's only in its live tail.
   *
   * Read once for the widest window a read may send (`runIds`), then narrowed in memory to the
   * groups it does send: a window over its budget carries fewer groups without reading again.
   * A narrower window holds exactly what reading it alone would: each record is there for a run
   * it holds, a job the band draws, an open request, or its oldest run's floor, and each run's
   * summary is its own.
   *
   * The `finished` runs are held by the caller in their wire form (`sentRuns.ts`), with their
   * messages, asks and pages (`ownOf`): they are not read here, and only place the rest.
   */
  const windowsOf = (
    conversation: ConversationId,
    runIds: ReadonlyArray<string>,
    pinned: ReadonlyArray<string> = [],
    finished: ReadonlyArray<{
      readonly id: string;
      readonly ordinal: number;
      readonly seq: number;
      readonly wokenBy: ReadonlyArray<string>;
    }> = [],
  ) =>
    Effect.gen(function* () {
      const heldIds = new Set(finished.map((run) => run.id));
      const readIds = runIds.filter((id) => !heldIds.has(id));
      const runs = yield* runsById(conversation, readIds);
      /** Every run of the window, read or held, by its place. */
      const placed = [
        ...finished,
        ...runs.map((run) => ({
          id: run.id as string,
          ordinal: run.ordinal,
          seq: run.seq,
          wokenBy: run.trigger.kind === "wake" ? (run.trigger.wokenBy ?? []) : [],
        })),
      ].sort((a, b) => a.ordinal - b.ordinal);
      const openRequests = yield* sql<RequestRow>`
        SELECT * FROM engine_request WHERE conversation_id = ${conversation} AND state = 'open'
        ORDER BY seq
      `;
      const runRequests = yield* settledRequests(conversation, readIds);
      const shown = yield* shownItems(conversation, readIds, runs);
      const asked =
        openRequests.length === 0
          ? []
          : yield* sql<ItemRow>`
              SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND kind = 'request'
                AND json_extract(body_json, '$.requestId') IN ${sql.in(
                  openRequests.map((row) => row.request_id),
                )}
            `;
      // What woke each run the agent opened itself, by its work's key: that work and the call
      // that started it are the woken run's, sent wherever among the window's runs.
      const wokenRun = new Map<string, string>();
      for (const run of placed) for (const work of run.wokenBy) wokenRun.set(work, run.id);
      const wokeWork =
        wokenRun.size === 0
          ? []
          : yield* sql<ItemRow>`
              SELECT * FROM engine_item WHERE +conversation_id = ${conversation}
                AND ${sql.in("run_id", runIds)} AND kind = 'work'
                AND json_extract(body_json, '$.work') IN ${sql.in([...wokenRun.keys()])}
            `;
      // The jobs the band under a working run draws, whatever run sent them: every one still open,
      // and while a run works each one that ended since it was admitted (`backgroundRunning`).
      const working = runs.find((run) => run.state !== "ended");
      const liveWork = yield* sql<ItemRow>`
        SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND kind = 'work'
          AND (state = 'open'
            ${working === undefined ? sql`` : sql`OR closed_seq >= ${working.seq}`})
      `;
      /** The run each item that woke one is shown for, by the item's id. */
      const wokeFor = new Map<string, string>();
      /** The calls that started the jobs carried, each with the run it woke, if it woke one. */
      const startedBy = new Map<string, string | null>();
      for (const row of wokeWork) {
        const body = parse(row.body_json) as { readonly work?: unknown; readonly call?: unknown };
        const woken = typeof body.work === "string" ? wokenRun.get(body.work) : undefined;
        if (woken === undefined) continue;
        wokeFor.set(row.item_id, woken);
        if (typeof body.call === "string") startedBy.set(body.call, woken);
      }
      for (const row of liveWork) {
        const call = (parse(row.body_json) as { readonly call?: unknown }).call;
        if (typeof call === "string" && !startedBy.has(call)) startedBy.set(call, null);
      }
      const startingCalls =
        startedBy.size === 0
          ? []
          : yield* sql<ItemRow>`
              SELECT * FROM engine_item WHERE +conversation_id = ${conversation}
                AND ${sql.in("item_id", [...startedBy.keys()])}
            `;
      for (const row of startingCalls) {
        const woken = startedBy.get(row.item_id);
        if (woken !== undefined && woken !== null) wokeFor.set(row.item_id, woken);
      }
      const alive = new Set(liveWork.map((row) => row.item_id));
      const pins =
        pinned.length === 0
          ? []
          : yield* sql<ItemRow>`
              SELECT * FROM engine_item WHERE conversation_id = ${conversation}
                AND ${sql.in("item_id", pinned)}
            `;
      const tails: Array<ItemRow> = [];
      for (const run of runs) {
        if (run.state === "ended") continue;
        tails.push(
          ...(yield* sql<ItemRow>`
            SELECT * FROM engine_item WHERE run_id = ${run.id}
            ORDER BY opened_seq DESC LIMIT ${ENGINE_WIRE_BUDGETS.liveTailItems}
          `),
        );
      }
      // From the earliest of the runs, whichever a narrower window starts at.
      const first = placed[0];
      const loose =
        first === undefined
          ? []
          : yield* sql<ItemRow>`
              SELECT * FROM engine_item WHERE conversation_id = ${conversation}
                AND run_id IS NULL AND opened_seq >= ${first.seq}
            `;
      // A settled notice can reach a conversation before its first run.
      const beforeFirstRun =
        first === undefined || first.ordinal === 1
          ? yield* sql<ItemRow>`
              SELECT * FROM engine_item WHERE conversation_id = ${conversation}
                AND kind = 'person' AND run_id IS NULL
                ${first === undefined ? sql`` : sql`AND opened_seq < ${first.seq}`}
            `
          : [];
      // Why each item is there: for its run (shown, a live tail), for the run its end woke, a job
      // the band draws or the call that started it, an open request, or loose.
      const ofRun = new Map<string, WindowMembership>();
      for (const row of tails) ofRun.set(row.item_id, optionalWork);
      for (const row of shown) ofRun.set(row.item_id, required);
      const ofRequest = new Set([...asked, ...pins].map((row) => row.item_id));
      const membershipOf = (item: Item) =>
        ofRequest.has(item.id) || (item.runId === null && item.kind === "person")
          ? required
          : (ofRun.get(item.id) ?? optionalWork);
      const unique = new Map<string, ItemRow>();
      for (const row of [
        ...shown,
        ...asked,
        ...pins,
        ...tails,
        ...wokeWork,
        ...liveWork,
        ...startingCalls,
        ...loose,
        ...beforeFirstRun,
      ])
        unique.set(row.item_id, row);
      const requestRows = new Map<string, RequestRow>();
      for (const row of [...runRequests, ...openRequests]) requestRows.set(row.request_id, row);
      const openIds = new Set(openRequests.map((row) => row.request_id));
      const allItems = yield* items(
        [...unique.values()].sort((a, b) => a.opened_seq - b.opened_seq),
      );
      const allRequests = yield* requests([...requestRows.values()].sort((a, b) => a.seq - b.seq));
      return (held: ReadonlyArray<string>, window: EngineWindow) => {
        const holds = new Set(held);
        const kept = runs.filter((run) => holds.has(run.id));
        const firstKept = placed.find((run) => holds.has(run.id));
        const keepBeginning = placed.length === 0 || firstKept?.ordinal === 1;
        const keptItems = allItems.filter(
          (item) =>
            (item.runId !== null && ofRun.has(item.id) && holds.has(item.runId)) ||
            alive.has(item.id) ||
            (item.runId !== null &&
              holds.has(item.runId) &&
              (startedBy.get(item.id) === null || holds.has(wokeFor.get(item.id) ?? ""))) ||
            ofRequest.has(item.id) ||
            (item.runId === null &&
              ((firstKept !== undefined && item.seq >= firstKept.seq) ||
                (keepBeginning && item.kind === "person"))),
        );
        return {
          runs: kept,
          items: keptItems,
          membershipOf,
          requests: allRequests.filter(
            (request) => openIds.has(request.id) || holds.has(request.runId),
          ),
          window,
        };
      };
    });

  /**
   * Every record that changed past a cursor, whole, and every run one of whose items did (its
   * summary moved with them). The caller checks the conversation head around the whole batch.
   */
  const changesAtHead = (conversation: ConversationId, after: number) =>
    Effect.gen(function* () {
      const itemRows = yield* sql<ItemRow>`
          SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND rev > ${after}
          ORDER BY rev, opened_seq
        `;
      const requestRows = yield* sql<RequestRow>`
          SELECT * FROM engine_request WHERE conversation_id = ${conversation} AND rev > ${after}
          ORDER BY rev, seq
        `;
      const runIds = yield* sql<{ readonly run_id: string }>`
          SELECT run_id FROM engine_run WHERE conversation_id = ${conversation} AND rev > ${after}
        `;
      const touched = new Set([
        ...runIds.map((row) => row.run_id),
        ...itemRows.flatMap((row) => (row.run_id === null ? [] : [row.run_id])),
      ]);
      return {
        runs: yield* runsById(conversation, [...touched]),
        items: yield* items(itemRows),
        requests: yield* requests(requestRows),
        to: Math.max(
          after,
          ...itemRows.map((row) => row.rev),
          ...requestRows.map((row) => row.rev),
        ),
      };
    });

  return {
    origin,
    head,
    groups,
    /**
     * A height a client laid a page out at, kept for the page's call in this conversation: the
     * page's own claim, clamped, the same width again replacing it, the newest widths kept, all
     * or none of it. False when no page's call is there by that id.
     */
    recordPageHeight: (
      conversation: ConversationId,
      itemId: string,
      width: number,
      height: number,
    ) =>
      Effect.gen(function* () {
        const found = yield* sql<ItemRow>`
          SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND item_id = ${itemId}
        `;
        if (found[0] === undefined) return false;
        const item = yield* itemOfRow(found[0]);
        if (item.kind !== "call" || item.result?.page === undefined) return false;
        const at = Math.min(PAGE_WIDTH_MAX, Math.max(PAGE_WIDTH_MIN, Math.round(width)));
        const tall = Math.max(1, Math.round(height));
        yield* sql`
          INSERT INTO engine_page_height (conversation_id, item_id, width, height, at)
          VALUES (${conversation}, ${itemId}, ${at}, ${tall}, (
            SELECT COALESCE(MAX(at), 0) + 1 FROM engine_page_height
            WHERE conversation_id = ${conversation} AND item_id = ${itemId}
          ))
          ON CONFLICT (conversation_id, item_id, width)
          DO UPDATE SET height = excluded.height, at = excluded.at
        `;
        yield* sql`
          DELETE FROM engine_page_height
          WHERE conversation_id = ${conversation} AND item_id = ${itemId} AND width NOT IN (
            SELECT width FROM engine_page_height
            WHERE conversation_id = ${conversation} AND item_id = ${itemId}
            ORDER BY at DESC LIMIT ${PAGE_HEIGHTS_KEPT}
          )
        `;
        yield* dropSentRunOfItem(sql, itemId);
        return true;
      }).pipe(sql.withTransaction),
    pickGroups,
    windowsOf,
    /** Of these runs, the ones that ended. */
    endedOf: (runIds: ReadonlyArray<string>) =>
      runIds.length === 0
        ? Effect.succeed([])
        : sql<{ readonly run_id: string }>`
            SELECT run_id FROM engine_run WHERE ${sql.in("run_id", runIds)} AND state = 'ended'
          `.pipe(Effect.map((rows) => rows.map((row) => row.run_id))),
    /**
     * These runs with what a window shows of each whatever else it holds: their messages, crew
     * cards, asks, published pages and answers.
     */
    ownOf: (conversation: ConversationId, runIds: ReadonlyArray<string>) =>
      Effect.gen(function* () {
        const runs = yield* runsById(conversation, runIds);
        return {
          runs,
          items: yield* items(yield* shownItems(conversation, runIds, runs)),
          membership: required,
          requests: yield* requests(yield* settledRequests(conversation, runIds)),
        };
      }),
    runsById,
    /** How many records changed past a cursor: a resume carries no more than its budget. */
    changedCount: (conversation: ConversationId, after: number) =>
      sql<{ readonly n: number }>`
        SELECT
          (SELECT COUNT(*) FROM engine_run WHERE conversation_id = ${conversation} AND rev > ${after})
          + (SELECT COUNT(*) FROM engine_item WHERE conversation_id = ${conversation} AND rev > ${after})
          + (SELECT COUNT(*) FROM engine_request
             WHERE conversation_id = ${conversation} AND rev > ${after}) AS n
      `.pipe(Effect.map((rows) => rows[0]?.n ?? 0)),
    changesAtHead,
    changedSince: (conversation: ConversationId, after: number) =>
      sql.withTransaction(changesAtHead(conversation, after)),
    /**
     * A run's items, the newest page; `more` when older ones exist before it. After `afterSeq`,
     * the oldest page; `more` when later ones exist. `only: "outcome"`: the items a closed card
     * draws its result from — its background work with the calls that started it, which its line
     * of jobs is drawn from. `tools` narrows the results to those of the tools it names (a name
     * ending in `*` names every tool it begins, as a GLOB does) and of every tool a call failed
     * with in the run's group (the runs a card draws together): a failure a card's face says, and
     * the calls that may have recovered from it.
     */
    runPage: (
      conversation: ConversationId,
      runId: RunId,
      options: {
        readonly beforeSeq?: number;
        readonly afterSeq?: number;
        readonly only?: "outcome";
        readonly tools?: ReadonlyArray<string>;
        readonly limit: number;
        /** With `tools`: the tools that failed in the run's card, when the caller read them. */
        readonly failedTools?: ReadonlyArray<unknown>;
        /** `false`: the run's own record is not read (its summary reads every call it made). */
        readonly runs?: false;
      },
    ) =>
      Effect.gen(function* () {
        const forward = options.afterSeq !== undefined;
        // A card draws the runs of a group together (a continuation, a wake, a message queued
        // behind it), and a failure one of them made is recovered by a call another made.
        const failed =
          options.failedTools !== undefined
            ? { tools: options.failedTools }
            : {
                card:
                  options.tools === undefined
                    ? [runId]
                    : (cardOf(yield* groups(conversation), runId) ?? [runId]),
              };
        const rows = yield* runItemsRead(sql, conversation, runId, options, failed);
        const page = forward
          ? rows.slice(0, options.limit)
          : rows.slice(0, options.limit).toReversed();
        const requestRows = yield* sql<RequestRow>`
          SELECT * FROM engine_request WHERE conversation_id = ${conversation} AND run_id = ${runId}
          ORDER BY seq
        `;
        return {
          runs: options.runs === false ? [] : yield* runsById(conversation, [runId]),
          items: yield* items(page),
          requests: yield* requests(requestRows),
          more: rows.length > options.limit,
        };
      }),
    /** The tools a call failed with in a card's runs, each once (`failedToolsRead`). */
    failedTools: (conversation: ConversationId, card: ReadonlyArray<string>) =>
      Effect.map(failedToolsRead(sql, conversation, card), (rows) => [
        ...new Set(rows.map((row) => row.tool).filter((tool) => tool !== null)),
      ]),
    /** An item's whole part, as stored; none when it has no such part. */
    part: (conversation: ConversationId, itemId: ItemId, part: string) =>
      Effect.gen(function* () {
        switch (part) {
          case "text": {
            // A long message's whole is its detail (`withWholeWords`).
            const [row] = yield* sql<{
              readonly kind: string;
              readonly body_json: string;
              readonly detail: string | null;
            }>`
              SELECT i.kind, i.body_json, d.body AS detail FROM engine_item i
              LEFT JOIN engine_item_detail d ON d.item_id = i.item_id
              WHERE i.conversation_id = ${conversation} AND i.item_id = ${itemId}
            `;
            if (row?.kind === "note" && row.detail !== null) return row.detail;
            const body =
              row === undefined ? undefined : (parse(row.body_json) as { text?: unknown });
            return typeof body?.text === "string" ? body.text : undefined;
          }
          case "result": {
            const [row] = yield* sql<{ readonly body_json: string }>`
              SELECT body_json FROM engine_item
              WHERE conversation_id = ${conversation} AND item_id = ${itemId}
            `;
            const body =
              row === undefined
                ? undefined
                : (parse(row.body_json) as { result?: { resultText?: unknown } });
            return typeof body?.result?.resultText === "string"
              ? body.result.resultText
              : undefined;
          }
          case "detail": {
            const [row] = yield* sql<{ readonly body: string }>`
              SELECT d.body FROM engine_item_detail d JOIN engine_item i ON i.item_id = d.item_id
              WHERE i.conversation_id = ${conversation} AND d.item_id = ${itemId}
            `;
            return row?.body;
          }
          default:
            return undefined;
        }
      }),
    /**
     * The keys the live plane names the items by that were open when the conversation stood at
     * `head`, in the order they changed: read after a window left, so what opened or closed since
     * is told by its own event.
     * Read kind by kind (`kinds` walks the kinds the conversation holds, an index seek each) by the
     * items' state: a few open items, never a scan of every item an old conversation holds.
     */
    openItemKeys: (conversation: ConversationId, head: number) =>
      sql<{ readonly item_id: string; readonly live_key: string | null }>`
        WITH RECURSIVE kinds(kind) AS (
          SELECT MIN(kind) FROM engine_item WHERE conversation_id = ${conversation}
          UNION ALL
          SELECT (
            SELECT MIN(kind) FROM engine_item
            WHERE conversation_id = ${conversation} AND kind > kinds.kind
          ) FROM kinds WHERE kinds.kind IS NOT NULL
        )
        , stood AS (
          SELECT i.item_id, i.opened_seq, i.rev
          FROM kinds
          CROSS JOIN engine_item i
            ON i.conversation_id = ${conversation} AND i.kind = kinds.kind AND i.state = 'open'
          WHERE i.opened_seq <= ${head}
          UNION
          SELECT item_id, opened_seq, rev FROM engine_item
          WHERE conversation_id = ${conversation} AND rev > ${head} AND opened_seq <= ${head}
        )
        SELECT stood.item_id, json_extract(e.payload_json, '$.key') AS live_key
        FROM stood
        JOIN engine_event e ON e.conversation_id = ${conversation} AND e.seq = stood.opened_seq
        ORDER BY stood.rev, stood.opened_seq
      `,
    /** The stored receipt of a command; none while it is unsettled or was never taken. */
    receipt: (conversation: ConversationId, commandId: string) =>
      sql<{ readonly result_json: string | null }>`
        SELECT result_json FROM engine_receipt
        WHERE conversation_id = ${conversation} AND command_id = ${commandId}
      `.pipe(Effect.map((rows) => rows[0]?.result_json ?? null)),
  };
});

export type Records = Effect.Success<typeof makeRecords>;
