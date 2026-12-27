// Pure normalization of activity evidence for the work-log projections.

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function trimMatchingOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    const unquoted = trimmed.slice(1, -1).trim();
    return unquoted.length > 0 ? unquoted : trimmed;
  }
  return trimmed;
}

function executableBasename(value: string): string | null {
  const trimmed = trimMatchingOuterQuotes(value);
  if (trimmed.length === 0) {
    return null;
  }
  const normalized = trimmed.replace(/\\/g, "/");
  const segments = normalized.split("/");
  const last = segments.at(-1)?.trim() ?? "";
  return last.length > 0 ? last.toLowerCase() : null;
}

function splitExecutableAndRest(value: string): { executable: string; rest: string } | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    const quote = trimmed.charAt(0);
    const closeIndex = trimmed.indexOf(quote, 1);
    if (closeIndex <= 0) {
      return null;
    }
    return {
      executable: trimmed.slice(0, closeIndex + 1),
      rest: trimmed.slice(closeIndex + 1).trim(),
    };
  }

  const firstWhitespace = trimmed.search(/\s/);
  if (firstWhitespace < 0) {
    return {
      executable: trimmed,
      rest: "",
    };
  }

  return {
    executable: trimmed.slice(0, firstWhitespace),
    rest: trimmed.slice(firstWhitespace).trim(),
  };
}

const SHELL_WRAPPER_SPECS = [
  {
    executables: ["pwsh", "pwsh.exe", "powershell", "powershell.exe"],
    wrapperFlagPattern: /(?:^|\s)-command\s+/i,
  },
  {
    executables: ["cmd", "cmd.exe"],
    wrapperFlagPattern: /(?:^|\s)\/c\s+/i,
  },
  {
    executables: ["bash", "sh", "zsh"],
    wrapperFlagPattern: /(?:^|\s)-(?:l)?c\s+/i,
  },
] as const;

function findShellWrapperSpec(shell: string) {
  return SHELL_WRAPPER_SPECS.find((spec) =>
    (spec.executables as ReadonlyArray<string>).includes(shell),
  );
}

function unwrapCommandRemainder(value: string, wrapperFlagPattern: RegExp): string | null {
  const match = wrapperFlagPattern.exec(value);
  if (!match) {
    return null;
  }

  const command = value.slice(match.index + match[0].length).trim();
  if (command.length === 0) {
    return null;
  }

  const openingQuote = command[0];
  if ((openingQuote === "'" || openingQuote === '"') && !command.endsWith(openingQuote)) {
    return null;
  }

  const unwrapped = trimMatchingOuterQuotes(command);
  return unwrapped.length > 0 ? unwrapped : null;
}

function unwrapKnownShellCommandWrapper(value: string): string {
  const split = splitExecutableAndRest(value);
  if (!split || split.rest.length === 0) {
    return value;
  }

  const shell = executableBasename(split.executable);
  if (!shell) {
    return value;
  }

  const spec = findShellWrapperSpec(shell);
  if (!spec) {
    return value;
  }

  return unwrapCommandRemainder(split.rest, spec.wrapperFlagPattern) ?? value;
}

function formatCommandArrayPart(value: string): string {
  return /[\s"'`]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;
}

export function formatCommandValue(value: unknown): string | null {
  const direct = asTrimmedString(value);
  if (direct) {
    return direct;
  }
  if (!Array.isArray(value)) {
    return null;
  }
  const parts: Array<string> = [];
  for (const entry of value) {
    const part = asTrimmedString(entry);
    if (part !== null) {
      parts.push(part);
    }
  }
  if (parts.length === 0) {
    return null;
  }
  return parts.map((part) => formatCommandArrayPart(part)).join(" ");
}

/**
 * A command's detail without its tool's name before it: Claude's detail reads `Bash: ssh …`, and
 * the command is what follows (a now line read "Bash: ssh appdev '…'").
 */
function withoutToolName(value: string | null, toolName: string | null): string | null {
  if (value === null || toolName === null || !value.startsWith(`${toolName}: `)) return value;
  return value.slice(toolName.length + 2).trim() || null;
}

export function extractToolCommand(payload: Record<string, unknown> | null): {
  command: string | null;
  rawCommand: string | null;
} {
  const data = asRecord(payload?.data);
  const item = asRecord(data?.item);
  const itemResult = asRecord(item?.result);
  const itemInput = asRecord(item?.input);
  const itemType = asTrimmedString(payload?.itemType);
  const detail = asTrimmedString(payload?.detail);
  const candidates: unknown[] = [
    item?.command,
    itemInput?.command,
    itemResult?.command,
    data?.command,
    itemType === "command_execution" && detail
      ? withoutToolName(stripTrailingExitCode(detail).output, asTrimmedString(data?.toolName))
      : null,
  ];

  for (const candidate of candidates) {
    const formatted = formatCommandValue(candidate);
    if (!formatted) {
      continue;
    }
    const command = unwrapKnownShellCommandWrapper(formatted);
    return {
      command,
      rawCommand: formatted === command ? null : formatted,
    };
  }

  return {
    command: null,
    rawCommand: null,
  };
}

export function stripTrailingExitCode(value: string): {
  output: string | null;
  exitCode?: number | undefined;
} {
  const trimmed = value.trim();
  const match = /^(?<output>[\s\S]*?)(?:\s*<exited with exit code (?<code>\d+)>)\s*$/i.exec(
    trimmed,
  );
  if (!match?.groups) {
    return {
      output: trimmed.length > 0 ? trimmed : null,
    };
  }
  const exitCode = Number.parseInt(match.groups.code ?? "", 10);
  const normalizedOutput = match.groups.output?.trim() ?? "";
  return {
    output: normalizedOutput.length > 0 ? normalizedOutput : null,
    ...(Number.isInteger(exitCode) ? { exitCode } : {}),
  };
}

export type WorkLogToolLifecycleStatus =
  | "inProgress"
  | "completed"
  | "failed"
  | "declined"
  | "lost"
  | "stopped";

export function extractWorkLogToolLifecycleStatus(
  payload: Record<string, unknown> | null,
): WorkLogToolLifecycleStatus | undefined {
  const status = payload?.status;
  // The parent turn ended, so batch tracking is inactive. The detail explains
  // that child status is unavailable; do not retain the earlier running marker.
  if (status === "idle" && payload?.taskType === "subagent_batch") return "stopped";
  if (status === "pending" || status === "running" || status === "waiting") return "inProgress";
  if (status === "cancelled" || status === "interrupted") return "stopped";
  if (
    status === "inProgress" ||
    status === "completed" ||
    status === "failed" ||
    status === "declined" ||
    status === "lost" ||
    status === "stopped"
  ) {
    return status;
  }
  return undefined;
}

declare const taskEnd: unique symbol;
type EndWord = "not-known" | "lost" | "stopped" | "failed" | "done";
export type TaskEnd = {
  [W in EndWord]: {
    readonly word: W;
    readonly report: string | undefined;
    readonly reason: "time-limit" | undefined;
    readonly [taskEnd]: W;
  };
}[EndWord];

export interface WorkLogTaskEntry {
  readonly id: string;
  readonly sourceActivityKind?: string;
  readonly toolLifecycleStatus?: WorkLogToolLifecycleStatus;
  readonly tone: string;
  readonly detail?: string;
  readonly label: string;
  readonly toolTitle?: string;
  readonly agentRole?: string;
}

export function taskEntryOf(activity: {
  readonly id: string;
  readonly kind: string;
  readonly tone: string;
  readonly summary: string;
  readonly payload: unknown;
}): WorkLogTaskEntry | undefined {
  const { kind } = activity;
  if (kind !== "task.started" && kind !== "task.progress" && kind !== "task.completed") {
    return undefined;
  }
  const payload = asRecord(activity.payload);
  const summary = typeof payload?.summary === "string" ? payload.summary : "";
  const report = typeof payload?.detail === "string" ? payload.detail : "";
  const detail = summary && report ? stripTrailingExitCode(report).output : null;
  const title = asTrimmedString(payload?.title);
  const role = typeof payload?.role === "string" ? payload.role : "";
  const status = extractWorkLogToolLifecycleStatus(payload);
  return {
    id: activity.id,
    sourceActivityKind: kind,
    tone: activity.tone,
    label: summary || report || activity.summary,
    ...(detail ? { detail } : {}),
    ...(title ? { toolTitle: title } : {}),
    ...(role ? { agentRole: role } : {}),
    ...(status ? { toolLifecycleStatus: status } : {}),
  };
}

export function taskEndOf(task: WorkLogTaskEntry | undefined): TaskEnd {
  // The work log uses the report as the label when the task has no separate summary.
  const report =
    task?.detail ?? (task && /^Background command\b/u.test(task.label) ? task.label : undefined);
  const end = (word: EndWord, reason?: "time-limit") => ({ word, report, reason }) as TaskEnd;
  if (task?.sourceActivityKind !== "task.completed") return end("not-known");
  const status = task.toolLifecycleStatus;
  if (status === "lost") return end("lost");
  if (status === "stopped") return end("stopped");
  // Claude reports a command that reached the limit set by `timeout` as a failure.
  if (/^Background command\b.*\bexit code 124\W*$/su.test(report ?? "")) {
    return end("stopped", "time-limit");
  }
  if (status === "failed" || task.tone === "error") return end("failed");
  return end(status === "completed" ? "done" : "not-known");
}

/**
 * The files a call changed, as the server names them (`data.files`): only a file-changing call
 * has any. A path elsewhere in a call's data is one it read, searched or opened.
 */
export function extractChangedFiles(payload: Record<string, unknown> | null): string[] {
  const files = asRecord(payload?.data)?.files;
  if (!Array.isArray(files)) return [];
  const changedFiles: string[] = [];
  for (const file of files) {
    const path = asTrimmedString(asRecord(file)?.path);
    if (path !== null && !changedFiles.includes(path)) changedFiles.push(path);
  }
  return changedFiles;
}
