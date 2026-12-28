/**
 * A call's record, cut once from its driver's `payload.data`: what the call wrote, or, of one that
 * wrote nothing, what it printed (`CallRecord`). The driver's payload also carries every picture as
 * bytes; none is kept (rule 8: pictures travel as references, never bytes — the result's pictures
 * are stored as assets and named in the call's body). Every driver that
 * writes:
 *
 * - Claude Code: `Write`, `Edit`, `MultiEdit`, `NotebookEdit` — `data.input`.
 * - Codex: a `fileChange` item's `changes`.
 * - OpenCode: `write`, `edit`, `multiedit`, `patch`/`apply_patch` — `data.input` or
 *   `data.state.input`, never the rest of `state` (its output and attachments).
 * - An ACP agent: its `diff` content blocks, with its `rawInput`; one without a diff block by its
 *   tool's name, as the others.
 *
 * The engine's pump stores what this returns beside a closing call; the tool-activity projection
 * marks a call that wrote or printed by it. `zerops/ThreadFileWrites.ts` serves it. Pure.
 *
 * @module spi/callRecord
 */
import {
  CALL_RECORD_INPUT_KEYS,
  type CallPrinted,
  type CallRecord,
  type CallRecordInput,
  type SpiToolCall,
} from "@t3tools/contracts";
import { standingText } from "@t3tools/shared/terminalText";

/** The tools whose input is what they wrote, by lower-case name. */
const WRITE_TOOLS: ReadonlySet<string> = new Set([
  "write",
  "edit",
  "multiedit",
  "notebookedit",
  "patch",
  "apply_patch",
]);

const asRecord = (value: unknown): Readonly<Record<string, unknown>> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** A name or a path exactly as given, when it says anything. */
const asNamed = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value : null;

/** An input's fields that say what it wrote; none when it has none of them. */
const writtenInput = (input: Readonly<Record<string, unknown>>): CallRecordInput | null => {
  const kept: Record<string, unknown> = {};
  for (const key of CALL_RECORD_INPUT_KEYS) {
    if (input[key] !== undefined) kept[key] = input[key];
  }
  return Object.keys(kept).length === 0 ? null : kept;
};

/** What a call wrote, cut from its driver's payload; none when it wrote nothing. */
export function callRecord(payload: unknown): CallRecord | null {
  const data = asRecord(payload);
  if (data === null) return null;
  // A Codex item is a `fileChange`, or a call that wrote nothing.
  const item = asRecord(data.item);
  if (item !== null) {
    if (item.type !== "fileChange" || !Array.isArray(item.changes)) return null;
    const changes = item.changes.flatMap((entry) => {
      const change = asRecord(entry);
      return change === null ? [] : [{ path: change.path, kind: change.kind, diff: change.diff }];
    });
    return changes.length === 0 ? null : { item: { type: "fileChange", changes } };
  }
  if (Array.isArray(data.content)) {
    const content = data.content.flatMap((entry) => {
      const block = asRecord(entry);
      const path = asNamed(block?.path);
      if (block?.type !== "diff" || path === null || typeof block.newText !== "string") return [];
      return [
        {
          type: "diff" as const,
          path,
          ...(typeof block.oldText === "string" ? { oldText: block.oldText } : {}),
          newText: block.newText,
        },
      ];
    });
    if (content.length > 0) {
      const rawInput = asRecord(data.rawInput);
      const kept = rawInput === null ? null : writtenInput(rawInput);
      return kept === null ? { content } : { content, rawInput: kept };
    }
  }
  const toolName = asNamed(data.toolName) ?? asNamed(data.tool);
  if (toolName === null || !WRITE_TOOLS.has(toolName.toLowerCase())) return null;
  const input =
    asRecord(data.input) ?? asRecord(asRecord(data.state)?.input) ?? asRecord(data.rawInput);
  const kept = input === null ? null : writtenInput(input);
  return kept === null ? null : { toolName, input: kept };
}

/** The tools whose text is not a print: a file read (its text is the file's), a helper's report. */
const HANDS_BACK: ReadonlySet<string> = new Set([
  "read",
  "read file",
  "notebookread",
  "agent",
  "task",
]);

/** What a row says of a call's result in its one line (`summarizeToolTextOutput`): no more is kept of it. */
const ROW_LINE_MAX = 84;

/** The start a long print keeps, and the end: a test or a build says how it went last. */
const PRINTED_START_MAX = 2_000;
const PRINTED_END_MAX = 14_000;

/** A call's text result, as its driver hands it: a Codex command names its own. */
function resultText(
  data: Readonly<Record<string, unknown>>,
  call: SpiToolCall | undefined,
): string {
  const item = asRecord(data.item);
  if (item?.type === "commandExecution")
    return typeof item.aggregatedOutput === "string" ? item.aggregatedOutput : "";
  if (call === undefined || HANDS_BACK.has(call.name.toLowerCase())) return "";
  // A Zerops tool's result is its item's own (`CallResult`).
  if (call.name.startsWith("zerops_")) return "";
  const text = call.result?.text ?? "";
  if (text.length > 0) return text;
  // An ACP agent's command gives its two streams, or one text, with no block of either.
  const raw = asRecord(data.rawOutput);
  return [raw?.stdout, raw?.stderr, raw?.output]
    .filter((part): part is string => typeof part === "string" && part.length > 0)
    .join("\n");
}

/** What a call printed past the one line its row says; none where that line is the whole of it. */
export function callPrinted(payload: unknown, call: SpiToolCall | undefined): CallPrinted | null {
  const data = asRecord(payload);
  if (data === null) return null;
  const text = standingText(resultText(data, call));
  if (text.length <= ROW_LINE_MAX && !text.includes("\n")) return null;
  if (text.length <= PRINTED_START_MAX + PRINTED_END_MAX) return { text };
  const lineEnd = text.lastIndexOf("\n", PRINTED_START_MAX);
  const start = text.slice(0, lineEnd > 0 ? lineEnd : PRINTED_START_MAX);
  const from = text.length - PRINTED_END_MAX;
  const lineStart = text.indexOf("\n", from);
  const end = text.slice(lineStart === -1 ? from : lineStart + 1);
  const between = text.slice(start.length, text.length - end.length);
  return {
    text: start,
    end: { skippedLines: Math.max(0, between.split("\n").length - 2), text: end },
  };
}

/** How many lines a call printed, those left out with them. */
export function printedLines(printed: CallPrinted): number {
  const linesOf = (text: string) => text.split("\n").length;
  return (
    linesOf(printed.text) +
    (printed.end === undefined ? 0 : printed.end.skippedLines + linesOf(printed.end.text))
  );
}
