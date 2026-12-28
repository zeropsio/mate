import type { CallRecord, OrchestrationThreadActivity, SpiToolCall } from "@t3tools/contracts";
import { isWorkspaceImagePreviewPath } from "@t3tools/shared/filePreview";

import { sniffToolCallShape } from "../spi/toolCall.ts";
import { callPrinted, callRecord, printedLines } from "../spi/callRecord.ts";
import { hasFileWrites, readFileWritePaths } from "../zerops/fileWrites.ts";
import { projectZeropsToolCall, type ZeropsActivityResult } from "./zeropsActivityResult.ts";
import { isZeropsToolName } from "../zerops/zeropsToolResult.ts";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * The `zerops` copy an already-projected payload carries, when it is one this
 * server would have written: a bare tool name plus, optionally, the verbatim
 * result text and the over-limit marker. Anything else is not a card.
 */
function readStoredZeropsResult(value: unknown): ZeropsActivityResult | undefined {
  const stored = asRecord(value);
  if (!stored || typeof stored.toolName !== "string" || stored.toolName.length === 0) {
    return undefined;
  }
  if (stored.resultText !== undefined && typeof stored.resultText !== "string") {
    return undefined;
  }
  const images: ZeropsActivityResult["images"] = Array.isArray(stored.images)
    ? (stored.images as ZeropsActivityResult["images"])
    : undefined;
  return {
    toolName: stored.toolName,
    ...(stored.resultText === undefined ? {} : { resultText: stored.resultText }),
    ...(stored.truncated === true ? { truncated: true } : {}),
    ...(images === undefined ? {} : { images }),
    ...(stored.imagesDropped === true ? { imagesDropped: true } : {}),
  };
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function pushChangedFile(target: string[], seen: Set<string>, value: unknown): void {
  const normalized = asTrimmedString(value);
  if (!normalized || seen.has(normalized)) {
    return;
  }
  seen.add(normalized);
  target.push(normalized);
}

function collectChangedFiles(
  value: unknown,
  target: string[],
  seen: Set<string>,
  depth: number,
): void {
  if (depth > 4 || target.length >= 12) {
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectChangedFiles(entry, target, seen, depth + 1);
      if (target.length >= 12) {
        return;
      }
    }
    return;
  }

  const record = asRecord(value);
  if (!record) {
    return;
  }

  pushChangedFile(target, seen, record.path);
  pushChangedFile(target, seen, record.filePath);
  pushChangedFile(target, seen, record.relativePath);
  pushChangedFile(target, seen, record.filename);
  pushChangedFile(target, seen, record.newPath);
  pushChangedFile(target, seen, record.oldPath);

  for (const nestedKey of [
    "item",
    "result",
    "input",
    "rawInput",
    "locations",
    "data",
    "changes",
    "files",
    "edits",
    "patch",
    "patches",
    "operations",
  ]) {
    if (!(nestedKey in record)) {
      continue;
    }
    collectChangedFiles(record[nestedKey], target, seen, depth + 1);
    if (target.length >= 12) {
      return;
    }
  }
}

/**
 * The files a file-changing call changed: the paths its driver's item names (Codex's `changes`,
 * an ACP edit's `locations`, OpenCode's `filePath`), then those its record shows it wrote
 * (Claude's `file_path`, a patch's files). Only a `file_change` item is asked: a read, a search
 * or an open names a path it only looked at, never one it changed.
 */
function filesChanged(data: Record<string, unknown>, written: CallRecord | null): string[] {
  const files: string[] = [];
  const seen = new Set<string>();
  collectChangedFiles(data, files, seen, 0);
  for (const path of written === null ? [] : readFileWritePaths(written)) {
    pushChangedFile(files, seen, path);
  }
  return files;
}

function projectCommandData(data: Record<string, unknown>): Record<string, unknown> | undefined {
  const item = asRecord(data.item);
  if (!item) {
    return undefined;
  }

  const projectedItem: Record<string, unknown> = {};
  if ("command" in item) {
    projectedItem.command = item.command;
  }

  const aggregatedOutput = asTrimmedString(item.aggregatedOutput);
  if (aggregatedOutput) {
    const summary = summarizeToolTextOutput(aggregatedOutput);
    if (summary) {
      projectedItem.aggregatedOutput = summary;
    }
  }

  const input = asRecord(item.input);
  if (input && "command" in input) {
    projectedItem.input = { command: input.command };
  }

  const result = asRecord(item.result);
  if (result) {
    const projectedResult: Record<string, unknown> = {};
    if ("command" in result) {
      projectedResult.command = result.command;
    }
    const content = asTrimmedString(result.content);
    if (content) {
      const summary = summarizeToolTextOutput(content);
      if (summary) {
        projectedResult.content = summary;
      }
    }
    if (Object.keys(projectedResult).length > 0) {
      projectedItem.result = projectedResult;
    }
  }

  return Object.keys(projectedItem).length > 0 ? projectedItem : undefined;
}

function projectCommandValue(data: Record<string, unknown>): unknown {
  if (data.command !== undefined) {
    return data.command;
  }

  const input = asRecord(data.input);
  if (input?.command !== undefined) {
    return input.command;
  }

  const stateInput = asRecord(asRecord(data.state)?.input);
  if (stateInput?.command !== undefined) {
    return stateInput.command;
  }

  return undefined;
}

/**
 * What a non-MCP tool call says it is doing, in its own input: Claude's
 * one-line Bash `description`, a Read/Edit/Write `file_path`, a Grep/Glob
 * `pattern`/`path`/`glob`, a WebFetch `url`, a WebSearch `query`. Only string
 * values survive, trimmed and capped. The rest of an input stays in
 * persistence only — `content`, `old_string`, `new_string` and `prompt` can
 * each run to megabytes — and `command` already rides at `data.command`.
 */
const TOOL_INPUT_KEPT_FIELDS = [
  "description",
  "file_path",
  "path",
  "pattern",
  "glob",
  "url",
  "query",
] as const;

/**
 * A helper's launch keeps the name the Mate gave it, where its driver takes one (Claude's Agent
 * `name`): what the Mate's own text calls that helper, and the card with it (F6).
 */
const AGENT_LAUNCH_KEPT_FIELDS = ["name"] as const;

const TOOL_INPUT_FIELD_MAX_LENGTH = 300;

/**
 * A file read's numbers, as Claude's and OpenCode's `read` take them (the first line and how many):
 * kept as words, so a canvas shows the part of a page an agent reads.
 */
const TOOL_INPUT_KEPT_NUMBERS = ["offset", "limit"] as const;

/** The keys another driver spells a kept field with, in Claude's spelling: OpenCode's `filePath`. */
const TOOL_INPUT_ALIASES: Readonly<Record<string, (typeof TOOL_INPUT_KEPT_FIELDS)[number]>> = {
  filePath: "file_path",
};

/** ACP kinds whose `locations` name the file the call read or changed. */
const ACP_FILE_KINDS: ReadonlySet<unknown> = new Set(["read", "edit", "delete", "move"]);

/**
 * A call's input as every driver gives it, in Claude's keys: Claude's and
 * Codex's `data.input`, OpenCode's `state.input`, an ACP agent's `rawInput`
 * — and, for an ACP call on a file, the first of its `locations`.
 */
function callInputOf(data: Record<string, unknown>): Record<string, unknown> | null {
  const given =
    asRecord(data.input) ?? asRecord(asRecord(data.state)?.input) ?? asRecord(data.rawInput);
  const input: Record<string, unknown> = { ...given };
  for (const [alias, key] of Object.entries(TOOL_INPUT_ALIASES)) {
    if (input[key] === undefined && input[alias] !== undefined) {
      input[key] = input[alias];
    }
  }
  if (input.file_path === undefined && ACP_FILE_KINDS.has(data.kind)) {
    const located = Array.isArray(data.locations)
      ? data.locations
          .map((location) => asRecord(location))
          .find((one) => asTrimmedString(one?.path))
      : undefined;
    if (located) {
      input.file_path = asTrimmedString(located.path);
      // The line an ACP agent says it is at, read as the first of what it reads.
      if (input.offset === undefined && typeof located.line === "number")
        input.offset = located.line;
    }
  }
  return given === null && Object.keys(input).length === 0 ? null : input;
}

function projectToolInput(
  input: Record<string, unknown> | null,
  agentLaunch: boolean,
): Record<string, string> | undefined {
  if (!input) {
    return undefined;
  }
  const projected: Record<string, string> = {};
  for (const key of agentLaunch
    ? [...TOOL_INPUT_KEPT_FIELDS, ...AGENT_LAUNCH_KEPT_FIELDS]
    : TOOL_INPUT_KEPT_FIELDS) {
    const value = asTrimmedString(input[key]);
    if (!value) {
      continue;
    }
    // A cut copies its characters, as `summarizeToolTextOutput` does, so the
    // kept prefix does not pin the whole input string in memory.
    projected[key] =
      value.length <= TOOL_INPUT_FIELD_MAX_LENGTH
        ? value
        : Array.from(`${value.slice(0, TOOL_INPUT_FIELD_MAX_LENGTH - 1).trimEnd()}…`).join("");
  }
  for (const key of TOOL_INPUT_KEPT_NUMBERS) {
    const value = input[key];
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
      projected[key] = String(value);
  }
  return Object.keys(projected).length > 0 ? projected : undefined;
}

function projectViewedImagePath(
  data: Record<string, unknown>,
  toolName: string | undefined,
  input: Record<string, unknown> | null,
  itemType: unknown,
): string | undefined {
  const directPath = asTrimmedString(data.imagePath);
  if (
    directPath &&
    (/^mate-asset:[a-f0-9-]{36}(?::(?:source-missing|source-changed|storage-full|unsupported|persistence-failed))?$/.test(
      directPath,
    ) ||
      isWorkspaceImagePreviewPath(directPath))
  ) {
    return directPath;
  }

  if (itemType === "image_view") {
    const path = asTrimmedString(asRecord(data.item)?.path);
    if (path && isWorkspaceImagePreviewPath(path)) return path;
  }
  const name = toolName?.toLowerCase();
  if (name !== "read" && name !== "read file") {
    return undefined;
  }
  const inputPath = asTrimmedString(input?.file_path) ?? asTrimmedString(input?.path);
  return inputPath && isWorkspaceImagePreviewPath(inputPath) ? inputPath : undefined;
}

function summarizeToolTextOutput(value: string): string | null {
  let meaningfulLineCount = 0;
  let offset = 0;

  while (offset <= value.length) {
    const newlineIndex = value.indexOf("\n", offset);
    const lineEnd = newlineIndex === -1 ? value.length : newlineIndex;
    const line = value.slice(offset, lineEnd).replace(/\s+/g, " ").trim();
    if (line.length > 0) {
      meaningfulLineCount += 1;
      if (line !== "```") {
        const summary = line.length <= 84 ? line : `${line.slice(0, 83).trimEnd()}…`;
        // V8 can retain the full tool output behind a short sliced string.
        // Join a tiny character array so the returned preview owns its bytes.
        return Array.from(summary).join("");
      }
    }
    if (newlineIndex === -1) {
      break;
    }
    offset = newlineIndex + 1;
  }

  return meaningfulLineCount > 1 ? `${meaningfulLineCount.toLocaleString()} lines` : null;
}

/**
 * Fields of an MCP tool-call item the client renders in the expanded
 * work-log row. Everything else — notably `result`, which carries the full
 * tool output and dominates wire size on MCP-heavy threads — is summarized
 * or dropped. Full payloads remain in persistence.
 */
const MCP_ITEM_KEPT_FIELDS = [
  "type",
  "id",
  "tool",
  "server",
  "status",
  "arguments",
  "appContext",
  "error",
  "durationMs",
] as const;

/**
 * Pulls renderable text out of an MCP tool result: either a Codex-style
 * `{content: [{type: "text", text}, ...]}` record or a raw Claude
 * `tool_result` block whose `content` is a string or block array.
 */
function extractMcpResultText(result: unknown): string | null {
  const record = asRecord(result);
  if (!record) {
    return typeof result === "string" ? result : null;
  }
  if (typeof record.content === "string") {
    return record.content;
  }
  if (Array.isArray(record.content)) {
    const texts: string[] = [];
    for (const entry of record.content) {
      const text = asRecord(entry)?.text;
      if (typeof text === "string" && text.trim().length > 0) {
        texts.push(text);
      }
    }
    if (texts.length > 0) {
      return texts.join("\n");
    }
  }
  return null;
}

function summarizeMcpResult(result: unknown): Record<string, unknown> | undefined {
  if (result === undefined || result === null) {
    return undefined;
  }
  const text = extractMcpResultText(result);
  const summary = text ? summarizeToolTextOutput(text) : null;
  return summary ? { content: summary } : undefined;
}

/**
 * MCP tool calls carry full tool results (`data.item.result` on Codex,
 * `data.result` on Claude/OpenCode) that used to bypass slimming entirely to
 * keep the expanded-row UI working. Keep the fields the UI actually renders
 * and summarize the result like regular tool output.
 */
function projectMcpToolCallData(data: Record<string, unknown>): Record<string, unknown> {
  const projectedData: Record<string, unknown> = {};

  const item = asRecord(data.item);
  if (item) {
    const projectedItem: Record<string, unknown> = {};
    for (const key of MCP_ITEM_KEPT_FIELDS) {
      if (key in item) {
        projectedItem[key] = item[key];
      }
    }
    const result = summarizeMcpResult(item.result);
    if (result) {
      projectedItem.result = result;
    }
    projectedData.item = projectedItem;
  }

  if ("toolName" in data) {
    projectedData.toolName = data.toolName;
  }
  if ("input" in data) {
    projectedData.input = data.input;
  }
  if (!item) {
    const result = summarizeMcpResult(data.result);
    if (result) {
      projectedData.result = result;
    }
  }

  if ("toolCallId" in data) {
    projectedData.toolCallId = data.toolCallId;
  }
  if ("kind" in data) {
    projectedData.kind = data.kind;
  }

  return projectedData;
}

/**
 * How many lines a call printed, where its row says one of them (`threads.callOutput` has the
 * rest). A row stored projected keeps the count it has.
 */
function printedMark(
  data: Record<string, unknown>,
  call: SpiToolCall | undefined,
): { readonly printed?: number } {
  if (typeof data.printed === "number") return { printed: data.printed };
  const printed = callPrinted(data, call);
  return printed === null ? {} : { printed: printedLines(printed) };
}

function projectRawOutput(value: unknown): Record<string, unknown> | undefined {
  const direct = asTrimmedString(value);
  if (direct) {
    const summary = summarizeToolTextOutput(direct);
    return summary ? { content: summary } : undefined;
  }

  const rawOutput = asRecord(value);
  if (!rawOutput) {
    return undefined;
  }

  if (typeof rawOutput.totalFiles === "number" && Number.isFinite(rawOutput.totalFiles)) {
    return {
      totalFiles: rawOutput.totalFiles,
      ...(rawOutput.truncated === true ? { truncated: true } : {}),
    };
  }

  const content = asTrimmedString(rawOutput.content);
  if (content) {
    const summary = summarizeToolTextOutput(content);
    return summary ? { content: summary } : undefined;
  }

  const stdout = asTrimmedString(rawOutput.stdout);
  if (stdout) {
    const summary = summarizeToolTextOutput(stdout);
    return summary ? { content: summary } : undefined;
  }

  const stderr = asTrimmedString(rawOutput.stderr);
  if (stderr) {
    const summary = summarizeToolTextOutput(stderr);
    return summary ? { content: summary } : undefined;
  }

  return undefined;
}

function projectAcpContent(value: unknown): Record<string, unknown> | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const text = value
    .map((entryValue) => {
      const entry = asRecord(entryValue);
      const content = asRecord(entry?.content);
      return entry?.type === "content" && content?.type === "text"
        ? asTrimmedString(content.text)
        : null;
    })
    .filter((entry): entry is string => entry !== null)
    .join("\n");
  const summary = summarizeToolTextOutput(text);
  return summary ? { content: summary } : undefined;
}

/**
 * Removes activity payload fields that no current client reads while retaining
 * the full payload in persistence and the event store.
 */
export function projectActivityPayload(
  activity: OrchestrationThreadActivity,
): OrchestrationThreadActivity {
  const payload = asRecord(activity.payload);
  const data = asRecord(payload?.data);
  if (!payload || !data) {
    return activity;
  }

  const itemStatus = asRecord(data.item)?.status;
  const projectedPayload =
    payload.status === "completed" && (itemStatus === "failed" || itemStatus === "declined")
      ? { ...payload, status: itemStatus }
      : payload;

  /**
   * A `zerops_*` result is a document the client decodes into a card, not
   * output to skim, so a bounded copy survives the slimming below. The gate is
   * the tool NAME and it sits HERE rather than inside the mcp branch, because
   * OpenCode and the ACP agents type an MCP call as a generic call — an
   * mcp-branch-only hook would drop every Zerops call of theirs.
   *
   * This activity has no `provider` field (`OrchestrationThreadActivity` is
   * driver-agnostic) to call the SPI's provider-keyed `readToolCall` with, so
   * it shape-sniffs instead — see `sniffToolCallShape`'s doc comment.
   */
  // Idempotence: a payload that was already projected has its `result`
  // slimmed to the 84-character teaser and its card text in `zerops`. The
  // history path re-projects every stored row on read, and a row persisted
  // in projected form (every streamed `tool.updated`) must keep the copy it
  // carries: recomputing from the teaser would replace the document with its
  // first line, and a row with no result left has nothing to recompute from.
  //
  // The title an ACP call is named by is the activity's summary (a start's,
  // without its " started").
  const title =
    asTrimmedString(payload.title) ??
    (activity.kind === "tool.started"
      ? activity.summary.replace(/ started$/u, "")
      : activity.summary);
  // A title that is only the item type is a placeholder, not the agent's
  // own title: it names no call.
  const sniffed = sniffToolCallShape(
    data,
    title === payload.itemType ? undefined : title,
    payload.status,
  );
  const call = sniffed.kind === "toolCall" ? sniffed.call : undefined;
  const zeropsCall = call !== undefined && isZeropsToolName(call.name) ? call : undefined;
  const zerops = readStoredZeropsResult(data.zerops) ?? projectZeropsToolCall(zeropsCall);
  // Every driver's call in one form: the tool's name where Claude's is, a
  // driver that names none (OpenCode, the ACP agents) by the name the SPI
  // read — an MCP tool in Claude's `mcp__<server>__<tool>`, so it is never
  // taken for a native tool of its name; Codex's own items carry theirs in
  // `item`.
  const toolName =
    asTrimmedString(data.toolName) ??
    (asRecord(data.item) || !call
      ? undefined
      : call.server === undefined
        ? call.name
        : `mcp__${call.server}__${call.name}`);

  if (payload.itemType === "mcp_tool_call") {
    // A driver that keeps its call's arguments nowhere `input` is (OpenCode's `state.input`)
    // keeps the SPI's reading of them there, as every other call does.
    const spiInput =
      data.input === undefined && !asRecord(data.item) ? asRecord(call?.arguments) : null;
    return {
      ...activity,
      payload: {
        ...projectedPayload,
        data: {
          ...projectMcpToolCallData(data),
          ...(spiInput === null ? {} : { input: spiInput }),
          ...(toolName !== undefined && data.toolName === undefined && !asRecord(data.item)
            ? { toolName }
            : {}),
          ...(zerops === undefined ? {} : { zerops }),
          ...printedMark(data, call),
        },
      },
    };
  }

  const projectedData: Record<string, unknown> = {};
  const item = projectCommandData(data);
  if (item) {
    projectedData.item = item;
  }
  const command = projectCommandValue(data);
  if (command !== undefined) {
    projectedData.command = command;
  }
  const callInput = callInputOf(data);
  // A Zerops call's arguments are its card's: kept whole, as an MCP call's are.
  const zeropsArguments = asRecord(zeropsCall?.arguments);
  const input =
    zeropsArguments ?? projectToolInput(callInput, payload.itemType === "collab_agent_tool_call");
  if (input) {
    projectedData.input = input;
  }
  const imagePath = projectViewedImagePath(data, toolName, callInput, payload.itemType);
  if (imagePath) {
    projectedData.imagePath = imagePath;
    const imageName = asTrimmedString(data.imageName);
    if (imageName) projectedData.imageName = imageName;
    const dimensions = asRecord(data.imageDimensions);
    if (
      typeof dimensions?.width === "number" &&
      dimensions.width > 0 &&
      Number.isFinite(dimensions.width) &&
      typeof dimensions.height === "number" &&
      dimensions.height > 0 &&
      Number.isFinite(dimensions.height)
    )
      projectedData.imageDimensions = { width: dimensions.width, height: dimensions.height };
  }

  // What a call wrote stays here; the mark says its row opens onto it
  // (`threads.fileWrites`). A row stored projected keeps the mark it has.
  const written = callRecord(data);
  const changedFiles =
    payload.itemType === "file_change"
      ? filesChanged(callInput === null ? data : { ...data, input: callInput }, written)
      : [];
  if (changedFiles.length > 0) {
    // The one list of the files a call changed: the client reads it, and nothing else.
    projectedData.files = changedFiles.map((path) => ({ path }));
  }
  if (data.wrote === true || (written !== null && hasFileWrites(written))) {
    projectedData.wrote = true;
  }
  if (written === null) Object.assign(projectedData, printedMark(data, call));

  if ("toolCallId" in data) {
    projectedData.toolCallId = data.toolCallId;
  }
  if ("kind" in data) {
    projectedData.kind = data.kind;
  }
  if ("toolName" in data) {
    projectedData.toolName = data.toolName;
  } else if (toolName !== undefined) {
    projectedData.toolName = toolName;
  }

  const rawOutput =
    projectRawOutput(data.rawOutput) ??
    projectAcpContent(data.content) ??
    (payload.itemType === "command_execution" ? summarizeMcpResult(data.result) : undefined);
  if (rawOutput) {
    projectedData.rawOutput = rawOutput;
  }

  if (zerops !== undefined) {
    projectedData.zerops = zerops;
  }

  return {
    ...activity,
    payload: {
      ...projectedPayload,
      data: projectedData,
    },
  };
}
