/**
 * A run's tally: what its card counts of the items it holds (items, its own calls by step and by
 * tool, the files its edits changed, the agent's answer), folded at commit from each item's change
 * in the step's transaction, so a reader never parses the run's call bodies to count them; and the
 * design files it drew, written as the run holds them (`tallyDrew`).
 *
 * Each item adds its contribution, and a change of an item takes its old contribution away
 * before adding the new one, so the tally always equals the sum over the run's items as stored.
 *
 * @module engine/store/runTally
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export interface RunTally {
  readonly items: number;
  readonly lastItemSeq: number | null;
  /** The run's own calls (never its helpers', nor one the person declined) by step. */
  readonly calls: Readonly<Record<string, number>>;
  /** Its own generic and MCP calls by tool. */
  readonly tools: Readonly<Record<string, number>>;
  /** Each file its own edits name, with how many edits name it. */
  readonly editPaths: Readonly<Record<string, number>>;
  /** Its own edits that name no file. */
  readonly unnamedEdits: number;
  /**
   * Its own looks in the browser at the Mate's own designs (`/api/mate/design/screen|sheet`), by
   * the design and screen they showed (`design\u0000screen`, the screen empty for a whole sheet):
   * a look at what it drew, not a page of the app it checked. Absent: a tally from before.
   */
  readonly designLooks?: Readonly<Record<string, number>>;
  /** The agent's latest closed words, by when they opened. */
  readonly answer: { readonly itemId: string; readonly seq: number } | null;
  /**
   * The files of the Mate's designs its agent changed while it worked, as the run holds them
   * (`RunDrew`): the one count here that no item gives.
   */
  readonly drew?: ReadonlyArray<{ readonly design: string; readonly file: string }>;
  /** How many changes of its items it has folded: what its kept `cards` were read at. */
  readonly rev: number;
  /**
   * What its closed card draws from (`RunSummary.cards`), kept by the wire once it read them
   * (`records.keepCards`) and gone with the next change of one of its items.
   */
  readonly cards?: unknown;
}

export const EMPTY_TALLY: RunTally = {
  items: 0,
  lastItemSeq: null,
  calls: {},
  tools: {},
  editPaths: {},
  unnamedEdits: 0,
  answer: null,
  rev: 0,
};

/** An item as stored in `engine_item`. */
export interface TalliedItem {
  readonly item_id: string;
  readonly kind: string;
  readonly state: string;
  readonly by_json: string;
  readonly body_json: string;
  readonly opened_seq: number;
}

/** The keys an edit's `shows` names its files by, at any depth: V1's and Claude's. */
const PATH_KEYS: ReadonlySet<string> = new Set([
  "path",
  "filePath",
  "file_path",
  "notebook_path",
  "relativePath",
  "filename",
  "newPath",
  "oldPath",
]);

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;

const keyOf = (value: unknown): string =>
  value === undefined || value === null ? "tool" : String(value);

const pathsIn = (value: unknown, into: Set<string>) => {
  if (Array.isArray(value)) {
    for (const each of value) pathsIn(each, into);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  for (const [key, each] of Object.entries(value)) {
    if (typeof each === "string" && PATH_KEYS.has(key)) {
      const path = each.trim();
      if (path !== "") into.add(path);
    } else pathsIn(each, into);
  }
};

interface Contribution {
  readonly step: string | undefined;
  readonly tool: string | undefined;
  /** The design and screen a look in the browser showed (`designLookKey`). */
  readonly designLook: string | undefined;
  /** `undefined`: no edit; empty: an edit naming no file. */
  readonly edits: ReadonlySet<string> | undefined;
  readonly answers: boolean;
}

const contributionOf = (item: TalliedItem): Contribution => {
  const by = field(parsed(item.by_json), "kind");
  // One the person declined never ran: it is nothing the run did.
  if (item.kind === "call" && by !== "helper" && item.state !== "declined") {
    const body = parsed(item.body_json);
    const rawStep = field(body, "step");
    const step = keyOf(rawStep);
    const tool =
      rawStep === "tool" || rawStep === "mcp"
        ? keyOf(field(field(body, "tool"), "name"))
        : undefined;
    const edits = new Set<string>();
    if (rawStep === "edit") pathsIn(field(body, "shows"), edits);
    const designLook =
      tool === "zerops_browser"
        ? designLookKey(JSON.stringify([field(body, "input"), field(body, "shows")]))
        : undefined;
    return {
      step,
      tool,
      designLook,
      edits: rawStep === "edit" ? edits : undefined,
      answers: false,
    };
  }
  const answers = item.kind === "note" && item.state === "closed" && by === "mate";
  return { step: undefined, tool: undefined, designLook: undefined, edits: undefined, answers };
};

/** The Mate server's page of one of its designs, as an agent's browser opens it. */
const DESIGN_PAGE = /\/api\/mate\/design\/(screen|sheet)\?([^"\s\\]*)/u;

/**
 * The design and screen a look in the browser showed, read from the call's input as it was
 * written (`design\u0000screen`, the screen empty for a sheet); none for any other page.
 */
const designLookKey = (written: string): string | undefined => {
  const page = DESIGN_PAGE.exec(written);
  if (page === null) return undefined;
  const query = new URLSearchParams(page[2]!.replaceAll("&amp;", "&"));
  const design = query.get("design");
  if (design === null || design === "") return undefined;
  return `${design}\u0000${page[1] === "screen" ? (query.get("screen") ?? "") : ""}`;
};

const moved = (
  counts: Readonly<Record<string, number>>,
  key: string | undefined,
  by: number,
): Readonly<Record<string, number>> => {
  if (key === undefined) return counts;
  const n = (counts[key] ?? 0) + by;
  const { [key]: _, ...rest } = counts;
  return n > 0 ? { ...rest, [key]: n } : rest;
};

const withContribution = (tally: RunTally, part: Contribution, by: 1 | -1): RunTally => {
  let editPaths = tally.editPaths;
  for (const path of part.edits ?? []) editPaths = moved(editPaths, path, by);
  return {
    ...tally,
    ...(part.designLook === undefined
      ? {}
      : { designLooks: moved(tally.designLooks ?? {}, part.designLook, by) }),
    calls: moved(tally.calls, part.step, by),
    tools: moved(tally.tools, part.tool, by),
    editPaths,
    unnamedEdits: tally.unnamedEdits + (part.edits?.size === 0 ? by : 0),
  };
};

/**
 * The tally after one item changed from `before` (none: it is new) to `after`. `answerLost`:
 * the item was the answer and answers no more, so the answer is the run's latest other one.
 */
export const tallied = (
  tally: RunTally,
  before: TalliedItem | undefined,
  after: TalliedItem,
): { readonly tally: RunTally; readonly answerLost: boolean } => {
  const was = before === undefined ? undefined : contributionOf(before);
  const now = contributionOf(after);
  // Any change of its items reads its closed card again.
  const { cards: _read, ...current } = tally;
  let next: RunTally = { ...current, rev: tally.rev + 1 };
  if (was !== undefined) next = withContribution(next, was, -1);
  next = withContribution(next, now, 1);
  if (before === undefined)
    next = {
      ...next,
      items: next.items + 1,
      lastItemSeq: Math.max(next.lastItemSeq ?? after.opened_seq, after.opened_seq),
    };
  const answerLost = !now.answers && next.answer?.itemId === after.item_id;
  if (now.answers && (next.answer === null || after.opened_seq >= next.answer.seq))
    next = { ...next, answer: { itemId: after.item_id, seq: after.opened_seq } };
  if (answerLost) next = { ...next, answer: null };
  return { tally: next, answerLost };
};

/** A run's tally as it is stored. */
export const tallyText = (tally: RunTally): string => JSON.stringify(tally);

/** A run's closed cards as its tally keeps them. */
export const cardsText = (cards: unknown): string => JSON.stringify(cards);

/** A run's tally as stored; none stored is an empty run. */
export const tallyOf = (json: string | null | undefined): RunTally =>
  json === null || json === undefined
    ? EMPTY_TALLY
    : { ...EMPTY_TALLY, ...(parsed(json) as RunTally) };

/**
 * Folds one item's change into its run's tally, in the caller's transaction: called before the
 * item's own row is written, so the row as it was is its old contribution.
 */
export const tallyItem = (
  sql: SqlClient.SqlClient,
  conversationId: string,
  runId: string | null,
  itemId: string,
  /** The item as it is written, from the row as it was; none: the change writes no row. */
  after: (before: TalliedItem | undefined) => TalliedItem | undefined,
) =>
  Effect.gen(function* () {
    const [before] = yield* sql<TalliedItem & { readonly run_id: string | null }>`
      SELECT item_id, run_id, kind, state, by_json, body_json, opened_seq FROM engine_item
      WHERE item_id = ${itemId}
    `;
    const run = before?.run_id ?? runId;
    const written = after(before);
    if (run === null || written === undefined) return;
    const [stored] = yield* sql<{ readonly tally_json: string }>`
      SELECT tally_json FROM engine_run_tally WHERE run_id = ${run}
    `;
    let { tally, answerLost } = tallied(tallyOf(stored?.tally_json), before, written);
    if (answerLost) {
      const [latest] = yield* sql<{ readonly item_id: string; readonly opened_seq: number }>`
        SELECT item_id, opened_seq FROM engine_item
        WHERE run_id = ${run} AND item_id != ${before?.item_id ?? ""} AND kind = 'note'
          AND state = 'closed' AND json_extract(by_json, '$.kind') = 'mate'
        ORDER BY opened_seq DESC LIMIT 1
      `;
      tally = {
        ...tally,
        answer: latest === undefined ? null : { itemId: latest.item_id, seq: latest.opened_seq },
      };
    }
    yield* sql`
      INSERT INTO engine_run_tally (run_id, conversation_id, tally_json)
      VALUES (${run}, ${conversationId}, ${tallyText(tally)})
      ON CONFLICT (run_id) DO UPDATE SET tally_json = excluded.tally_json
    `;
  });

/** Writes the design files a run drew into its tally, as the run holds them, in the caller's transaction. */
export const tallyDrew = (
  sql: SqlClient.SqlClient,
  conversationId: string,
  runId: string,
  drew: ReadonlyArray<{ readonly design: string; readonly file: string }>,
) =>
  Effect.gen(function* () {
    const [stored] = yield* sql<{ readonly tally_json: string }>`
      SELECT tally_json FROM engine_run_tally WHERE run_id = ${runId}
    `;
    // What the closed card was read at is read again: it shows what the run drew.
    const { cards: _read, ...tally } = tallyOf(stored?.tally_json);
    yield* sql`
      INSERT INTO engine_run_tally (run_id, conversation_id, tally_json)
      VALUES (${runId}, ${conversationId}, ${tallyText({ ...tally, drew })})
      ON CONFLICT (run_id) DO UPDATE SET tally_json = excluded.tally_json
    `;
  });
