/**
 * Owned SPI enrichment: what a tool call did with files, read once out of each driver's
 * own `payload.data` into one form (`SpiFileUse`), so owned code never learns a driver's keys.
 *
 * - Claude: `{toolName, input}`. `Bash` runs in one shell per thread, so a command that names no
 *   folder begins where the last one left it (`carried`); `Read` with `offset` or `limit` shows a
 *   range; `Edit`, `MultiEdit` and `NotebookEdit` change a file where it stands, `Write` writes it
 *   whole; `Grep` that prints lines shows a part.
 * - Codex: `{item}`. A `commandExecution`'s `command` is its shell's `<shell> -lc "…"`, run in the
 *   item's `cwd`; its `commandActions` say which files a command reads. A `fileChange`'s `changes`
 *   add, delete or update files.
 * - OpenCode: `{tool, state: {input}}`, inputs named `filePath`, a patch's files inside its
 *   `patchText`; each `bash` call begins in its `workdir`, or where the session began, unknown here.
 * - ACP (Cursor, Grok Build, Antigravity): `{kind, rawInput, locations, content, command, cwd}`,
 *   each agent naming its inputs its own way (Antigravity's `CommandLine`, `Cwd`, `AbsolutePath`,
 *   `TargetFile`); a diff in the content names the file it changes.
 *
 * A tool item of a driver with no reader here, or one whose call names no command or file where
 * its kind needs one, is `unrecognized`: the bus logs it once, so a new driver or a changed shape
 * is learnt from the log.
 *
 * @module fileUse
 */
import { unwrapShell } from "@t3tools/shared/shellCommand";
import {
  isToolLifecycleItemType,
  type CanonicalItemType,
  type ItemLifecyclePayload,
  type ProviderRuntimeEvent,
  type SpiFileUse,
} from "@t3tools/contracts";

export type FileUseReadResult =
  | { readonly kind: "fileUse"; readonly use: SpiFileUse }
  | { readonly kind: "none" }
  | {
      readonly kind: "unrecognized";
      readonly itemType: CanonicalItemType;
      readonly reason: string;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value : undefined;

/** The first of `keys` that holds a text. */
const first = (from: Record<string, unknown>, keys: ReadonlyArray<string>) =>
  keys.map((key) => text(from[key])).find((value) => value !== undefined);

const NONE: FileUseReadResult = { kind: "none" };

/**
 * How a driver says it cut a call's answer before its agent saw it: Claude Code's own marks
 * (2.1.357: `... [N characters truncated] ...`, a persisted or too large output, a read over its
 * token cap), and any bracketed "truncated" another driver writes.
 */
const CUT_SAID =
  /\[\d+ (?:characters|lines) truncated\]|<persisted-output>|<truncated-output>|^Output too large|\(output truncated|exceeds maximum allowed tokens|\[[^\]\n]{0,99}truncated[^\]\n]{0,99}\]/mu;

/**
 * Codex 0.142.5 gives its agent at most `max_output_tokens` of a command's output, 10 000 tokens
 * unless the agent asks for fewer, and its item carries the whole output: one longer than this many
 * characters may have been cut. A smaller budget the agent asked for is not told.
 */
const CODEX_UNCUT_CHARS = 10_000;

/** The text of an answer, from a string or content blocks. */
const answerText = (value: unknown): string =>
  typeof value === "string"
    ? value
    : Array.isArray(value)
      ? value
          .map((block) => (isRecord(block) ? answerText(block.text ?? block.content) : ""))
          .join("")
      : isRecord(value)
        ? answerText(value.content ?? value.text)
        : "";

/** The use, cut where its answer says so. */
const cutWhere = (result: FileUseReadResult, answer: string): FileUseReadResult =>
  result.kind === "fileUse" && CUT_SAID.test(answer)
    ? { kind: "fileUse", use: { ...result.use, cut: true } }
    : result;

const filesOf = (shape: Partial<SpiFileUse>): FileUseReadResult => ({
  kind: "fileUse",
  use: { read: [], edited: [], written: [], ...shape },
});

const unread = (payload: ItemLifecyclePayload, reason: string): FileUseReadResult =>
  isToolLifecycleItemType(payload.itemType)
    ? { kind: "unrecognized", itemType: payload.itemType, reason }
    : NONE;

/** A read tool's input that names lines asks for a range of the file. */
const RANGE_KEYS = [
  "offset",
  "limit",
  "StartLine",
  "EndLine",
  "start_line",
  "end_line",
  "startLine",
  "endLine",
];
const ranged = (input: Record<string, unknown>) =>
  RANGE_KEYS.some((key) => input[key] !== undefined && input[key] !== null);

/** The files a patch in the `*** Begin Patch` form adds, changes, deletes or moves to. */
const patchFiles = (patch: string) => {
  const edited: Array<string> = [];
  const written: Array<string> = [];
  const removed: Array<string> = [];
  for (const [, verb, path] of patch.matchAll(
    /^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/gmu,
  )) {
    if (verb === "Update File") edited.push(path!.trim());
    else if (verb === "Delete File") removed.push(path!.trim());
    else written.push(path!.trim());
  }
  return { edited, written, removed };
};

const readClaude = (payload: ItemLifecyclePayload): FileUseReadResult => {
  const data = payload.data;
  return isRecord(data) ? cutWhere(readClaudeCall(payload, data), answerText(data.result)) : NONE;
};

const readClaudeCall = (
  payload: ItemLifecyclePayload,
  data: Record<string, unknown>,
): FileUseReadResult => {
  if (!isRecord(data.input)) return NONE;
  const input = data.input;
  const file = first(input, ["file_path", "notebook_path"]);
  switch (data.toolName) {
    case "Bash": {
      const shell = text(input.command);
      return shell === undefined
        ? unread(payload, "Bash call has no command")
        : filesOf({ shell, carried: true });
    }
    case "Read":
      return file === undefined
        ? unread(payload, "Read call has no file_path")
        : filesOf({ read: [{ path: file, whole: !ranged(input) }] });
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return file === undefined
        ? unread(payload, "edit call has no file")
        : filesOf({ edited: [file] });
    case "Write":
      return file === undefined
        ? unread(payload, "Write call has no file_path")
        : filesOf({ written: [file] });
    case "Grep": {
      const path = text(input.path);
      return input.output_mode === "content" && path !== undefined
        ? filesOf({ read: [{ path, whole: false }] })
        : NONE;
    }
    default:
      return NONE;
  }
};

const readCodex = (payload: ItemLifecyclePayload): FileUseReadResult => {
  const data = payload.data;
  const item = isRecord(data) && isRecord(data.item) ? data.item : undefined;
  if (item === undefined) return NONE;
  if (item.type === "commandExecution") {
    const command = text(item.command);
    if (command === undefined) return unread(payload, "commandExecution has no command");
    const cwd = text(item.cwd);
    const actions = Array.isArray(item.commandActions) ? item.commandActions : [];
    // Codex says a command reads a file, never how much of it: the command's own text says that.
    const read = actions.flatMap((action) =>
      isRecord(action) && action.type === "read" && text(action.path) !== undefined
        ? [{ path: text(action.path)!, whole: false }]
        : [],
    );
    const output = text(item.aggregatedOutput) ?? "";
    return cutWhere(
      filesOf({
        shell: unwrapShell(command),
        ...(cwd === undefined ? {} : { cwd }),
        read,
        ...(output.length > CODEX_UNCUT_CHARS ? { cut: true as const } : {}),
      }),
      output,
    );
  }
  if (item.type === "fileChange") {
    const changes = Array.isArray(item.changes) ? item.changes.filter(isRecord) : [];
    const edited: Array<string> = [];
    const written: Array<string> = [];
    const removed: Array<string> = [];
    for (const change of changes) {
      const path = text(change.path);
      const kind = isRecord(change.kind) ? change.kind : {};
      if (path !== undefined)
        (kind.type === "add" ? written : kind.type === "delete" ? removed : edited).push(path);
      const moved = text(kind.move_path);
      if (moved !== undefined) written.push(moved);
    }
    return edited.length + written.length + removed.length === 0
      ? unread(payload, "fileChange names no file")
      : filesOf({ edited, written, removed });
  }
  return NONE;
};

const readOpenCode = (payload: ItemLifecyclePayload): FileUseReadResult => {
  const data = payload.data;
  return isRecord(data) && isRecord(data.state)
    ? cutWhere(readOpenCodeCall(payload, data, data.state), answerText(data.state.output))
    : NONE;
};

const readOpenCodeCall = (
  payload: ItemLifecyclePayload,
  data: Record<string, unknown>,
  state: Record<string, unknown>,
): FileUseReadResult => {
  if (!isRecord(state.input)) return NONE;
  const input = state.input;
  const file = text(input.filePath);
  switch (data.tool) {
    case "bash": {
      const shell = text(input.command);
      const cwd = text(input.workdir);
      return shell === undefined
        ? unread(payload, "bash call has no command")
        : filesOf({ shell, ...(cwd === undefined ? {} : { cwd }) });
    }
    case "read":
      return file === undefined
        ? unread(payload, "read call has no filePath")
        : filesOf({ read: [{ path: file, whole: !ranged(input) }] });
    case "edit":
    case "multiedit":
      return file === undefined
        ? unread(payload, "edit call has no filePath")
        : filesOf({ edited: [file] });
    case "write":
      return file === undefined
        ? unread(payload, "write call has no filePath")
        : filesOf({ written: [file] });
    case "patch":
    case "apply_patch": {
      const patch = text(input.patchText);
      const files = patch === undefined ? undefined : patchFiles(patch);
      return files === undefined ||
        files.edited.length + files.written.length + files.removed.length === 0
        ? unread(payload, "patch names no file")
        : filesOf(files);
    }
    case "grep": {
      const path = text(input.path);
      return path === undefined ? NONE : filesOf({ read: [{ path, whole: false }] });
    }
    default:
      return NONE;
  }
};

/** Where ACP agents name the file a call is on, each its own way. */
const ACP_PATH_KEYS = [
  "file_path",
  "filePath",
  "path",
  "AbsolutePath",
  "absolute_path",
  "TargetFile",
  "target_file",
];

const readAcp = (payload: ItemLifecyclePayload): FileUseReadResult => {
  const data = payload.data;
  return isRecord(data)
    ? cutWhere(readAcpCall(payload, data), answerText(data.rawOutput) + answerText(data.content))
    : NONE;
};

const readAcpCall = (
  payload: ItemLifecyclePayload,
  data: Record<string, unknown>,
): FileUseReadResult => {
  const input = isRecord(data.rawInput) ? data.rawInput : {};
  const located = (Array.isArray(data.locations) ? data.locations : []).flatMap((location) =>
    isRecord(location) && text(location.path) !== undefined ? [text(location.path)!] : [],
  );
  const diffs = (Array.isArray(data.content) ? data.content : []).filter(
    (block): block is Record<string, unknown> =>
      isRecord(block) && block.type === "diff" && text(block.path) !== undefined,
  );
  const named = first(input, ACP_PATH_KEYS);
  const files = [...new Set([...(named === undefined ? [] : [named]), ...located])];
  switch (data.kind) {
    case "execute": {
      const raw = Array.isArray(input.command)
        ? input.command.filter((one) => typeof one === "string").join(" ")
        : undefined;
      const shell =
        text(data.command) ??
        raw ??
        first(input, ["command", "CommandLine", "command_line", "commandLine"]);
      const cwd =
        first(input, ["cwd", "Cwd", "WorkingDirectory", "working_dir", "workingDir"]) ??
        text(data.cwd);
      return shell === undefined
        ? unread(payload, "execute call names no command")
        : filesOf({ shell, ...(cwd === undefined ? {} : { cwd }) });
    }
    case "read":
      return files.length === 0
        ? unread(payload, "read call names no file")
        : filesOf({ read: files.map((path) => ({ path, whole: !ranged(input) })) });
    case "delete":
      return files.length === 0
        ? unread(payload, "delete call names no file")
        : filesOf({ removed: files });
    case "edit":
    case "move": {
      const written = diffs.flatMap((block) => (block.oldText == null ? [text(block.path)!] : []));
      const edited = [
        ...new Set([
          ...files,
          ...diffs.flatMap((block) => (block.oldText == null ? [] : [text(block.path)!])),
        ]),
      ].filter((path) => !written.includes(path));
      return edited.length + written.length === 0
        ? unread(payload, `${data.kind} call names no file`)
        : filesOf({ edited, written });
    }
    case "search":
      return files.length === 0 || first(input, ["pattern", "query"]) === undefined
        ? NONE
        : filesOf({ read: files.map((path) => ({ path, whole: false })) });
    default:
      return NONE;
  }
};

const READERS: Partial<Record<string, (payload: ItemLifecyclePayload) => FileUseReadResult>> = {
  claudeAgent: readClaude,
  codex: readCodex,
  opencode: readOpenCode,
  cursor: readAcp,
  grok: readAcp,
  antigravity: readAcp,
};

/**
 * What a tool call did with files once it completed, or will do as it starts, from what it was
 * given: at its start, or at an update that gives its input whole (Claude's and OpenCode's start
 * has none yet). A call that cannot be read yet there is none: its end says. Any other event: none.
 */
export const readFileUse = (event: ProviderRuntimeEvent): FileUseReadResult => {
  if (
    event.type !== "item.completed" &&
    event.type !== "item.started" &&
    event.type !== "item.updated"
  )
    return NONE;
  const reader = READERS[event.provider];
  const read =
    reader === undefined
      ? unread(event.payload, "no file-use reader for this driver")
      : reader(event.payload);
  return event.type !== "item.completed" && read.kind === "unrecognized" ? NONE : read;
};
