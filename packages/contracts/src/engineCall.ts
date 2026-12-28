/**
 * What an engine call's record says besides its step, tool and words: the line it was given, what
 * its row shows and its Zerops result — what a V1 call's activity payload carries, so a call reads
 * the same on either engine.
 *
 * @module engineCall
 */
import * as Schema from "effect/Schema";

import { ImageOccurrence, PageOccurrence } from "./assetReference.ts";
import { NonNegativeInt } from "./baseSchemas.ts";

/** The longest input line a call's record keeps, in UTF-16 code units (V1's activity detail). */
export const CALL_INPUT_MAX = 180;

/**
 * The longest string a call's `shows` keeps at any depth, in UTF-16 code units: the wire's whole
 * budget for `shows`, so a longer string never reached a client whole.
 */
export const CALL_SHOWS_STRING_MAX = 2048;

/**
 * A picture a Zerops result carried, as a reference to the Mate's content-addressed asset store
 * (rule 8: pictures travel as references, never bytes): its occurrence in the store, and its size.
 */
export const CallResultPicture = Schema.Struct({
  mimeType: Schema.String,
  asset: ImageOccurrence,
  width: Schema.optionalKey(Schema.Number),
  height: Schema.optionalKey(Schema.Number),
});
export type CallResultPicture = typeof CallResultPicture.Type;

/** The largest page a call records: zcp's own cap on a published page (`ops.PageMaxBytes`). */
export const PAGE_MAX_BYTES = 8 * 1024 * 1024;

/** The widest and narrowest a page's frame is measured at, in CSS pixels. */
export const PAGE_WIDTH_MIN = 200;
export const PAGE_WIDTH_MAX = 4000;
/** How many widths a page's heights are kept for: the newest. */
export const PAGE_HEIGHTS_KEPT = 12;

/** A page's height as a client laid it out: `[width, height]`, in CSS pixels. */
export const PageHeight = Schema.Tuple([Schema.Int, Schema.Int]);
export type PageHeight = typeof PageHeight.Type;

/**
 * A page the agent published (`zerops_publish_page`) for the person to see above its reply: a
 * self-contained HTML document kept in the Mate's asset store, by reference as a picture is, with
 * its title, its size in bytes and when the call that published it ended.
 */
export const CallResultPage = Schema.Struct({
  asset: PageOccurrence,
  title: Schema.String,
  bytes: Schema.Number,
  publishedAt: Schema.Number,
  /**
   * The page's height at each width a client laid it out at (`engine.recordPageHeight`), by
   * width: a later view paints at the nearest one's from its first frame.
   */
  heights: Schema.optionalKey(Schema.Array(PageHeight)),
});
export type CallResultPage = typeof CallResultPage.Type;

/**
 * A `zerops_*` call's result, as V1's activity carries it (`ZeropsActivityResult`): the tool's
 * name, its text verbatim — absent while it runs, or when it was over the server's limit
 * (`truncated`) — and its pictures by reference. The client decodes the text into its card.
 */
export const CallResult = Schema.Struct({
  toolName: Schema.String,
  resultText: Schema.optionalKey(Schema.String),
  truncated: Schema.optionalKey(Schema.Boolean),
  images: Schema.optionalKey(Schema.Array(CallResultPicture)),
  imagesDropped: Schema.optionalKey(Schema.Boolean),
  /** The page it published, on the engine only. */
  page: Schema.optionalKey(CallResultPage),
});
export type CallResult = typeof CallResult.Type;

/** The input fields a call's record keeps: every one a write, an edit or a patch names. */
export const CALL_RECORD_INPUT_KEYS = [
  "file_path",
  "filePath",
  "content",
  "old_string",
  "oldString",
  "new_string",
  "newString",
  "edits",
  "notebook_path",
  "new_source",
  "edit_mode",
  "patchText",
  "patch",
  "input",
] as const;

/** A call's input, cut to the fields that say what it wrote. */
export type CallRecordInput = {
  readonly [Key in (typeof CALL_RECORD_INPUT_KEYS)[number]]?: unknown;
};

/** One file a Codex `fileChange` item changed: its path, its change kind and its diff. */
export type CallRecordChange = {
  readonly path?: unknown;
  readonly kind?: unknown;
  readonly diff?: unknown;
};

/** An ACP agent's `diff` block: `oldText` absent is a new file. */
export type CallRecordDiff = {
  readonly type: "diff";
  readonly path: string;
  readonly oldText?: string;
  readonly newText: string;
};

/**
 * What a call printed, as a person reads it: plain text, no terminal codes. Whole where it is
 * short; else its start, and its end after the lines left out, where a run says how it went.
 */
export const CallPrinted = Schema.Struct({
  text: Schema.String,
  end: Schema.optionalKey(Schema.Struct({ skippedLines: NonNegativeInt, text: Schema.String })),
});
export type CallPrinted = typeof CallPrinted.Type;

/**
 * A call's own record: what the call wrote, as its driver named it — a Codex `fileChange` item's
 * changes, an ACP agent's diff blocks with its input, or a write, edit, multi-edit, notebook edit
 * or patch tool's input — or, of a call that wrote nothing, what it printed past the one line its
 * row says. Never a picture, a file's text a read handed back, or a Zerops tool's result, which
 * its item carries. A call with neither has none.
 */
export type CallRecord =
  | {
      readonly item: {
        readonly type: "fileChange";
        readonly changes: ReadonlyArray<CallRecordChange>;
      };
    }
  | { readonly content: ReadonlyArray<CallRecordDiff>; readonly rawInput?: CallRecordInput }
  | { readonly toolName: string; readonly input: CallRecordInput }
  | { readonly printed: CallPrinted };

export const CommandClass = Schema.Literals(["lease", "zcp_run", "git", "other"]);
export type CommandClass = typeof CommandClass.Type;

export const callFields = {
  /** What the call was given, as one line: the command, the path, the query. */
  input: Schema.optionalKey(Schema.String),
  /**
   * What its row shows besides its line, in the terms every client's run card reads a call by
   * (V1's projected activity data): the tool's name, the command, the input's named fields, the
   * files it changed, the picture it looked at, whether it wrote, the first line of its output.
   * Bounded by the server: no string in it is longer than `CALL_SHOWS_STRING_MAX`; its open keys
   * are for the card, never for a rule.
   */
  shows: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  /** Facts for the run's timing, independent of the bounded line shown on the call. */
  timing: Schema.optionalKey(
    Schema.Struct({
      inputComplete: Schema.optionalKey(Schema.Boolean),
      commandClass: Schema.optionalKey(CommandClass),
    }),
  ),
  /** A `zerops_*` call's result. */
  result: Schema.optionalKey(CallResult),
} as const;

// ── steps ───────────────────────────────────────────────────────────────────────────────────

/** A call's step by the kind of item its driver made it: one step per kind, read back exactly. */
const KIND_STEPS: Readonly<Record<string, string>> = {
  command_execution: "command",
  file_change: "edit",
  web_search: "web",
  image_view: "look",
  collab_agent_tool_call: "helper",
  mcp_tool_call: "mcp",
  dynamic_tool_call: "tool",
};

/** The kind of item each step reads back as on a client: the inverse of `callStep`. */
export const STEP_ITEM_KINDS: Readonly<Record<string, string>> = {
  command: "command_execution",
  edit: "file_change",
  web: "web_search",
  look: "image_view",
  helper: "collab_agent_tool_call",
  mcp: "mcp_tool_call",
  tool: "dynamic_tool_call",
  read: "dynamic_tool_call",
  search: "dynamic_tool_call",
};

/** The tools a generic call reads a file or searches code with, as every driver names them. */
const NAMED_STEPS: Readonly<Record<string, string>> = {
  read: "read",
  "read file": "read",
  grep: "search",
  glob: "search",
  search: "search",
  codesearch: "search",
  list: "search",
  ls: "search",
};

/**
 * The step a call takes: its item's kind, and for a generic call what it did where its tool says
 * so — a file read, a code search — as V1's effort counts it (Claude's `Read: {…}` line, an
 * OpenCode or ACP tool's name or kind, a call titled "Read File").
 */
export function callStep(
  kind: string,
  facts: { readonly line?: string; readonly shows?: Readonly<Record<string, unknown>> },
  title: string | undefined,
): string {
  const step = KIND_STEPS[kind] ?? "tool";
  if (kind !== "dynamic_tool_call") return step;
  const named = /^([A-Za-z][\w-]*):\s*[{[]/.exec(facts.line ?? "")?.[1];
  const toolName = facts.shows?.toolName;
  const own =
    named ??
    (typeof toolName === "string" && !toolName.startsWith("mcp__") ? toolName : undefined) ??
    (typeof facts.shows?.kind === "string" ? facts.shows.kind : undefined) ??
    title;
  return (own === undefined ? undefined : NAMED_STEPS[own.trim().toLowerCase()]) ?? step;
}
