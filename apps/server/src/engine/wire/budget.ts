/**
 * The wire's encoder budgets (`ENGINE_WIRE_BUDGETS`): every record is cut to its budget before it
 * leaves (an item names the part it cut, read whole on demand), a `changes` frame over its budget
 * is split, streamed text goes in frames no larger than a live frame's budget. Pure.
 *
 * @module engine/wire/budget
 */
import {
  ENGINE_WIRE_BUDGETS,
  type EngineConversationFrame,
  type Item,
  type ItemId,
  type Request,
  type RunRecord,
} from "@t3tools/contracts";
import { closedCardDocument } from "@t3tools/client-runtime/zerops/model";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** UTF-8 bytes of a value as the wire writes it. */
export const bytesOf = (value: unknown): number => encoder.encode(JSON.stringify(value)).length;

const utf8Length = (text: string): number => encoder.encode(text).length;

/** The longest start of `text` within `max` UTF-8 bytes, never splitting a character. */
export const cutUtf8 = (text: string, max: number): string => {
  const bytes = encoder.encode(text);
  if (bytes.length <= max) return text;
  return decoder.decode(bytes.subarray(0, max)).replace(/�+$/u, "");
};

/** UTF-8 byte range of a text: `[from, from + bytes)`, never splitting a character. */
export const sliceUtf8 = (text: string, from: number, bytes: number) => {
  const all = encoder.encode(text);
  const start = Math.min(Math.max(0, from), all.length);
  const slice = decoder.decode(all.subarray(start, start + bytes)).replace(/�+$/u, "");
  return { text: slice, from: start, to: start + utf8Length(slice), total: all.length };
};

const SHORT = 280;
const LINE = 1024;

const short = (text: string, max = SHORT) =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

/** What a call's row shows may take this much of its item's budget. */
const SHOWS_BYTES = ENGINE_WIRE_BUDGETS.itemBytes / 2;
/**
 * What a row can do without once its input's long values are gone, first to last: a driver's own
 * item, the output, and last the input's short values, which say what the call is.
 */
const SHOWS_SPARED = ["item", "result", "rawOutput", "files", "command", "input"] as const;
/**
 * What of a driver's own item that carries the call's input (Codex's MCP call, `item.arguments`)
 * names the call: it goes last, with the input's short values.
 */
const ITEM_NAMES_CALL = ["tool", "server", "arguments"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const namesOf = (item: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(ITEM_NAMES_CALL.flatMap((name) => (name in item ? [[name, item[name]]] : [])));

/**
 * What a call's row shows within its share of the budget, its heaviest facts left out first. An
 * input's long values go before anything else; its short ones (`action`, `service`, `branch`) say
 * what the call is, and a client reads the call by them, so they go last. The input is the row's
 * `input`, or a driver's own item's `arguments` where it carries none (Codex's MCP call).
 */
const fitShows = (shows: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> => {
  let fitted: Record<string, unknown> = { ...shows };
  const fits = () => bytesOf(fitted) <= SHOWS_BYTES;
  const { item } = fitted;
  const inItem = !isRecord(fitted.input) && isRecord(item) && isRecord(item.arguments);
  const input = inItem ? item.arguments : fitted.input;
  const withInput = (kept: Record<string, unknown>): Record<string, unknown> => {
    const none = Object.keys(kept).length === 0;
    if (!inItem) {
      const { input: _input, ...others } = fitted;
      return none ? others : { ...others, input: kept };
    }
    const { arguments: _arguments, ...rest } = fitted.item as Record<string, unknown>;
    return { ...fitted, item: none ? rest : { ...rest, arguments: kept } };
  };
  if (isRecord(input)) {
    const long = Object.entries(input)
      .map(([key, value]) => [key, bytesOf(value)] as const)
      .filter(([, bytes]) => bytes > SHORT)
      .sort((a, b) => b[1] - a[1]);
    let kept = input;
    for (const [key] of long) {
      if (fits()) break;
      const { [key]: _spared, ...rest } = kept;
      kept = rest;
      fitted = withInput(kept);
    }
  } else if (input !== undefined && !fits() && bytesOf(input) > SHORT) {
    const { input: _spared, ...rest } = fitted;
    fitted = rest;
  }
  for (const key of SHOWS_SPARED) {
    if (fits()) break;
    const { [key]: spared, ...rest } = fitted;
    // The item that carries the input keeps what names the call, as the input keeps its short values.
    fitted =
      key === "item" && inItem && isRecord(spared) ? { ...rest, item: namesOf(spared) } : rest;
  }
  if (inItem && !fits()) {
    // The input's short values go last, with the rest of the item that carries them.
    const { item: _named, ...rest } = fitted;
    fitted = rest;
  }
  return fitted;
};

/** An item within its budget: its words cut, the cut part named with its whole length. */
export const fitItem = (item: Item): Item => {
  switch (item.kind) {
    case "person":
    case "note": {
      const total = utf8Length(item.text);
      if (total <= ENGINE_WIRE_BUDGETS.itemTextBytes) return item;
      return {
        ...item,
        text: cutUtf8(item.text, ENGINE_WIRE_BUDGETS.itemTextBytes),
        cut: { part: "text", total },
      };
    }
    case "thought":
      return item.preview.length <= SHORT ? item : { ...item, preview: short(item.preview) };
    case "call": {
      const fitted = {
        ...item,
        step: short(item.step, 64),
        tool: {
          name: short(item.tool.name, SHORT),
          ...(item.tool.server === undefined ? {} : { server: short(item.tool.server, SHORT) }),
        },
        words: item.words === null ? null : cutUtf8(item.words, LINE),
        ...(item.input === undefined ? {} : { input: cutUtf8(item.input, LINE) }),
        ...(item.shows === undefined ? {} : { shows: fitShows(item.shows) }),
      };
      const resultText = item.result?.resultText;
      if (resultText === undefined) return fitted;
      const total = utf8Length(resultText);
      if (total <= ENGINE_WIRE_BUDGETS.itemTextBytes) return fitted;
      // A result is a document its card decodes whole: never half of it, the whole on demand.
      const { resultText: _cut, ...result } = item.result!;
      return { ...fitted, result, cut: { part: "result", total } };
    }
    case "work":
      return { ...item, title: item.title === null ? null : short(item.title) };
    case "context":
      return { ...item, notes: item.notes.slice(0, 16).map((note) => cutUtf8(note, LINE)) };
    case "marker":
      return {
        ...item,
        marker: {
          ...item.marker,
          ...(item.marker.reason === undefined
            ? {}
            : { reason: cutUtf8(item.marker.reason, LINE) }),
        },
      };
    case "unknown":
      return { ...item, summary: item.summary === null ? null : short(item.summary) };
    default:
      return item;
  }
};

const cutEnd = (end: RunRecord["end"]): RunRecord["end"] => {
  switch (end?.kind) {
    case "failed":
      return { ...end, reason: cutUtf8(end.reason, LINE) };
    case "crashed":
      return { ...end, reason: cutUtf8(end.reason, LINE) };
    case "cut-by-restart":
      return {
        ...end,
        ...(end.words === undefined ? {} : { words: cutUtf8(end.words, LINE) }),
        ...(end.notContinued === undefined
          ? {}
          : { notContinued: cutUtf8(end.notContinued, LINE) }),
      };
    default:
      return end;
  }
};

/** A run within its budget: the words of its end cut; its counts beyond the budget dropped. */
export const fitRun = (run: RunRecord): RunRecord => {
  const fitted = { ...run, end: cutEnd(run.end) };
  if (bytesOf(fitted) <= ENGINE_WIRE_BUDGETS.runBytes) return fitted;
  const most = (counts: Readonly<Record<string, number>>) =>
    Object.fromEntries(
      Object.entries(counts)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 16),
    );
  const { tools } = fitted.summary;
  return {
    ...fitted,
    summary: {
      ...fitted.summary,
      calls: most(fitted.summary.calls),
      ...(tools === undefined ? {} : { tools: most(tools) }),
    },
  };
};

/** A request within its budget: what an approval shows cut to it. */
export const fitRequest = (request: Request): Request => {
  if (request.ask.kind !== "approval") return request;
  return {
    ...request,
    ask: { ...request.ask, detail: cutUtf8(request.ask.detail, ENGINE_WIRE_BUDGETS.itemBytes) },
  };
};

export interface Records {
  readonly runs: ReadonlyArray<RunRecord>;
  readonly items: ReadonlyArray<Item>;
  readonly requests: ReadonlyArray<Request>;
}

/**
 * Records cut and counted once each, for a frame tried at several sizes: a frame's bytes, as
 * `bytesOf` counts them, are its bytes with its lists empty and each list's records', comma
 * separated, so a narrower frame is counted without writing it again.
 */
export const frameSizer = () => {
  const fitted = new WeakMap<object, object>();
  const sizes = new WeakMap<object, number>();
  const once =
    <A extends object>(fit: (record: A) => A) =>
    (record: A): A => {
      const known = fitted.get(record) as A | undefined;
      if (known !== undefined) return known;
      const cut = fit(record);
      fitted.set(record, cut);
      return cut;
    };
  const sizeOf = (record: object) => {
    const known = sizes.get(record);
    if (known !== undefined) return known;
    const size = bytesOf(record);
    sizes.set(record, size);
    return size;
  };
  const listBytes = (list: ReadonlyArray<object>) =>
    list.reduce((sum, record) => sum + sizeOf(record), Math.max(0, list.length - 1));
  return {
    fitRun: once(fitRun),
    fitItem: once(fitItem),
    fitRequest: once(fitRequest),
    /** A frame's bytes, its records' counted once. */
    bytesOf: <F extends Records>(frame: F) =>
      bytesOf({ ...frame, runs: [], items: [], requests: [] }) +
      listBytes(frame.runs) +
      listBytes(frame.items) +
      listBytes(frame.requests),
    /** What one record of a list of `length` adds to its frame: itself and a comma. */
    listed: (record: object, length: number) => sizeOf(record) + (length > 1 ? 1 : 0),
  };
};

export const fitRecords = (records: Records): Records => ({
  runs: records.runs.map(fitRun),
  items: records.items.map(fitItem),
  requests: records.requests.map(fitRequest),
});

/**
 * An item as a page of what closed cards draw carries it: fitted, its call's result whole up to
 * `outcomeResultBytes`, so its card is drawn with no further read; a longer result stays cut and
 * is read as a detail.
 */
const fitOutcomeItem = (item: Item): Item => {
  const fitted = fitItem(item);
  if (
    item.kind !== "call" ||
    fitted.kind !== "call" ||
    fitted.cut?.part !== "result" ||
    fitted.cut.total > ENGINE_WIRE_BUDGETS.outcomeResultBytes ||
    item.result === undefined
  )
    return fitted;
  const { cut: _cut, ...whole } = fitted;
  return { ...whole, result: item.result };
};

/** A value of a result's document as its facts: each text and each list of lines shortened. */
const factsOfValue = (value: unknown): unknown => {
  if (typeof value === "string")
    return utf8Length(value) <= ENGINE_WIRE_BUDGETS.factsWordsBytes
      ? value
      : `${cutUtf8(value, ENGINE_WIRE_BUDGETS.factsWordsBytes - 3)}…`;
  if (Array.isArray(value)) {
    // A list of lines is a log: its end says how it ended.
    const lines = value.every((each) => typeof each === "string");
    const kept =
      value.length <= ENGINE_WIRE_BUDGETS.factsLines
        ? value
        : lines
          ? value.slice(-ENGINE_WIRE_BUDGETS.factsLines)
          : value.slice(0, ENGINE_WIRE_BUDGETS.factsLines);
    return kept.map(factsOfValue);
  }
  if (isRecord(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, each]) => [key, factsOfValue(each)]),
    );
  return value;
};

/** A card's document as its facts: what it proposes stays whole, as its press sends those very words. */
const factsOfDocument = (document: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(document).map(([key, each]) => [
      key,
      key === "proposal" ? each : factsOfValue(each),
    ]),
  );

/**
 * Which reading of facts a run's kept cards were made by (`records.keepCards`): any change to
 * `factsItem` or the budgets it reads moves it, and cards kept by another are read again.
 */
export const FACTS_VERSION = 3;

/**
 * An item as a closed card draws it (`RunSummary.cards`): a call's result as its facts, its
 * document as the card reads it (`closedCardDocument`) with each long text and list shortened, a result that is no document its first words;
 * `cut.part: "facts"` names it, with the whole's length, read as its card opens. A result the
 * facts leave as it was is whole, within the item's budget as anywhere.
 */
export const factsItem = (item: Item): Item => {
  if (item.kind !== "call" || item.result?.resultText === undefined) return fitItem(item);
  const whole = item.result.resultText;
  let document: unknown;
  try {
    document = JSON.parse(whole);
  } catch {
    document = undefined;
  }
  const facts =
    document === undefined || typeof document !== "object" || document === null
      ? cutUtf8(whole, ENGINE_WIRE_BUDGETS.factsWordsBytes)
      : JSON.stringify(
          Array.isArray(document)
            ? factsOfValue(document)
            : factsOfDocument(
                closedCardDocument(
                  item.result.toolName.split("__").at(-1) ?? item.result.toolName,
                  document as Record<string, unknown>,
                ),
              ),
        );
  if (facts === whole || (document !== undefined && facts === JSON.stringify(document)))
    return fitItem(item);
  const fitted = fitItem({ ...item, result: { ...item.result, resultText: facts } });
  return fitted.kind === "call" && fitted.cut === undefined
    ? { ...fitted, cut: { part: "facts", total: utf8Length(whole) } }
    : fitted;
};

/**
 * A page of what closed cards draw (`engine.readRun`, `only: "outcome"`), its results whole
 * (`fitOutcomeItem`), as far as the `room` its budget leaves carries: each is
 * then drawn with no read of its own (`engine.readDetail`). `raw` are the page's items as stored,
 * in its order.
 */
export const wholeOutcomeResults = (
  fitted: ReadonlyArray<Item>,
  raw: ReadonlyArray<Item>,
  room: number,
): ReadonlyArray<Item> => {
  let left = room;
  return fitted.map((item, index) => {
    // With no room left nothing more is measured: a long page's results are megabytes to size.
    if (left <= 0 || item.kind !== "call" || item.cut?.part !== "result") return item;
    const whole = fitOutcomeItem(raw[index]!);
    if (whole.kind !== "call" || whole.cut !== undefined) return item;
    const more = bytesOf(whole) - bytesOf(item);
    if (more > left) return item;
    left -= more;
    return whole;
  });
};

type Changes = Extract<EngineConversationFrame, { readonly type: "changes" }>;

/**
 * The changes in `(from, to]` as frames within the budget: one when they fit, else parts that
 * share `from`, all but the last saying `to = from`, so a cursor moves only with the last part.
 * Runs go first, then requests, then items: a part never names a run a later part brings.
 */
export const changesFrames = (
  base: Omit<Changes, "type" | "runs" | "items" | "requests">,
  records: Records,
  budget: number = ENGINE_WIRE_BUDGETS.changesBytes,
): ReadonlyArray<Changes> => {
  const whole: Changes = { type: "changes", ...base, ...fitRecords(records) };
  if (bytesOf(whole) <= budget) return [whole];
  const fitted = fitRecords(records);
  const entries = [
    ...fitted.runs.map((record) => ({ key: "runs" as const, record })),
    ...fitted.requests.map((record) => ({ key: "requests" as const, record })),
    ...fitted.items.map((record) => ({ key: "items" as const, record })),
  ];
  const parts: Array<Changes> = [];
  let part = {
    runs: [] as Array<RunRecord>,
    items: [] as Array<Item>,
    requests: [] as Array<Request>,
  };
  let size = bytesOf({ type: "changes", ...base, runs: [], items: [], requests: [] });
  const empty = size;
  const flush = () => {
    parts.push({ type: "changes", ...base, to: base.from, ...part });
    part = { runs: [], items: [], requests: [] };
    size = empty;
  };
  for (const entry of entries) {
    const cost = bytesOf(entry.record) + 1;
    if (size + cost > budget && size > empty) flush();
    (part[entry.key] as Array<unknown>).push(entry.record);
    size += cost;
  }
  flush();
  const last = parts.at(-1)!;
  parts[parts.length - 1] = { ...last, to: base.to };
  // Only the first part carries the header.
  return parts.map((frame, index) => {
    if (index === 0 || frame.header === undefined) return frame;
    const { header: _header, ...rest } = frame;
    return rest;
  });
};

type Live = Extract<EngineConversationFrame, { readonly type: "live.open" | "live.append" }>;

/**
 * An item's streamed text as live frames within the budget: the text so far opens the stream
 * (`live.open`, replacing what a subscriber held), the rest follows as appends at their offsets.
 */
export const liveFrames = (
  itemId: ItemId,
  stream: string,
  text: string,
  options: { readonly open: boolean; readonly offset?: number },
  budget: number = ENGINE_WIRE_BUDGETS.liveFrameBytes,
): ReadonlyArray<Live> => {
  const frames: Array<Live> = [];
  let rest = text;
  let offset = options.offset ?? 0;
  let first = true;
  do {
    const chunk = cutUtf8(rest, budget) || rest.slice(0, 1);
    frames.push(
      first && options.open
        ? { type: "live.open", itemId, stream, text: chunk }
        : { type: "live.append", itemId, stream, offset, text: chunk },
    );
    offset += chunk.length;
    rest = rest.slice(chunk.length);
    first = false;
  } while (rest.length > 0);
  return frames;
};
