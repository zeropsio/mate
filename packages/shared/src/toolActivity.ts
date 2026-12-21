import type { ToolLifecycleItemType, ToolPresentation } from "@t3tools/contracts";

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asTrimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * A skill call, whichever agent made it: the skill it loads and the arguments it passes, if any.
 * Claude's `Skill` names it at `skill`; OpenCode's `skill` at `name`.
 */
export function skillInvocation(
  toolName: string | null | undefined,
  input: unknown,
): { readonly name: string; readonly args: string | undefined } | undefined {
  const record = asRecord(input);
  const name =
    toolName === "Skill"
      ? asTrimmedString(record?.skill)
      : toolName === "skill"
        ? (asTrimmedString(record?.name) ?? asTrimmedString(record?.skill))
        : undefined;
  return name === undefined ? undefined : { name, args: asTrimmedString(record?.args) };
}

function normalizeCommandValue(value: unknown): string | undefined {
  const direct = asTrimmedString(value);
  if (direct) {
    return direct;
  }
  if (!Array.isArray(value)) {
    return undefined;
  }
  const parts: string[] = [];
  for (const entry of value) {
    const part = asTrimmedString(entry);
    if (part !== undefined) {
      parts.push(part);
    }
  }
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function stripTrailingExitCode(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  // The marker is found from the end, not by a pattern over the whole output: a lazy pattern
  // with a whitespace run before the marker took time quadratic in a long output's length. It
  // holds one "<", so it starts at the last one; the output itself is never case-folded, which
  // can change its length ("İ").
  const start = trimmed.lastIndexOf("<");
  const output =
    start >= 0 && EXIT_CODE_PATTERN.test(trimmed.slice(start))
      ? trimmed.slice(0, start).trim()
      : trimmed;
  return output.length > 0 ? output : undefined;
}

const EXIT_CODE_PATTERN = /^<exited with exit code \d+>$/iu;

function extractCommandFromTitle(title: string | undefined): string | undefined {
  if (!title) {
    return undefined;
  }
  const backtickMatch = /`([^`]+)`/u.exec(title);
  return backtickMatch?.[1]?.trim() || undefined;
}

function extractToolCommand(data: Record<string, unknown> | undefined, title: string | undefined) {
  const item = asRecord(data?.item);
  const itemInput = asRecord(item?.input);
  const itemResult = asRecord(item?.result);
  const rawInput = asRecord(data?.rawInput);
  const candidates = [
    normalizeCommandValue(item?.command),
    normalizeCommandValue(itemInput?.command),
    normalizeCommandValue(itemResult?.command),
    normalizeCommandValue(data?.command),
    normalizeCommandValue(rawInput?.command),
  ];
  const direct = candidates.find((candidate) => candidate !== undefined);
  if (direct) {
    return direct;
  }
  const executable = asTrimmedString(rawInput?.executable);
  const args = normalizeCommandValue(rawInput?.args);
  if (executable && args) {
    return `${executable} ${args}`;
  }
  if (executable) {
    return executable;
  }
  return extractCommandFromTitle(title);
}

function maybePathLike(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  if (
    value.includes("/") ||
    value.includes("\\") ||
    value.startsWith(".") ||
    /\.(?:[a-z0-9]{1,12})$/iu.test(value)
  ) {
    return value;
  }
  return undefined;
}

function collectPaths(value: unknown, paths: string[], seen: Set<string>, depth: number): void {
  if (depth > 4 || paths.length >= 8) {
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectPaths(entry, paths, seen, depth + 1);
      if (paths.length >= 8) {
        return;
      }
    }
    return;
  }
  const record = asRecord(value);
  if (!record) {
    return;
  }
  for (const key of ["path", "filePath", "relativePath", "filename", "newPath", "oldPath"]) {
    const candidate = maybePathLike(asTrimmedString(record[key]));
    if (!candidate || seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);
    paths.push(candidate);
    if (paths.length >= 8) {
      return;
    }
  }
  for (const nestedKey of ["locations", "item", "input", "result", "rawInput", "data", "changes"]) {
    if (!(nestedKey in record)) {
      continue;
    }
    collectPaths(record[nestedKey], paths, seen, depth + 1);
    if (paths.length >= 8) {
      return;
    }
  }
}

function extractPrimaryPath(data: Record<string, unknown> | undefined): string | undefined {
  const paths: string[] = [];
  collectPaths(data, paths, new Set<string>(), 0);
  return paths[0];
}

function normalizeEquivalentValue(value: string | undefined): string | undefined {
  const trimmed = asTrimmedString(value);
  if (!trimmed) {
    return undefined;
  }
  return trimmed
    .replace(/\s+/gu, " ")
    .replace(/\s+(?:complete|completed|started)\s*$/iu, "")
    .trim();
}

function isEquivalent(left: string | undefined, right: string | undefined): boolean {
  const normalizedLeft = normalizeEquivalentValue(left)?.toLowerCase();
  const normalizedRight = normalizeEquivalentValue(right)?.toLowerCase();
  return normalizedLeft !== undefined && normalizedLeft === normalizedRight;
}

function classifyToolAction(input: {
  readonly itemType?: ToolLifecycleItemType | null | undefined;
  readonly title?: string | undefined;
  readonly data?: Record<string, unknown> | undefined;
}): "command" | "read" | "file_change" | "search" | "other" {
  const itemType = input.itemType ?? undefined;
  const kind = asTrimmedString(input.data?.kind)?.toLowerCase();
  const title = asTrimmedString(input.title)?.toLowerCase();
  if (itemType === "command_execution" || kind === "execute" || title === "terminal") {
    return "command";
  }
  if (kind === "read" || title === "read file") {
    return "read";
  }
  if (
    itemType === "file_change" ||
    kind === "edit" ||
    kind === "move" ||
    kind === "delete" ||
    kind === "write"
  ) {
    return "file_change";
  }
  if (itemType === "web_search" || kind === "search" || title === "find" || title === "grep") {
    return "search";
  }
  return "other";
}

export interface ToolActivityPresentationInput {
  readonly itemType?: ToolLifecycleItemType | null | undefined;
  readonly title?: string | null | undefined;
  readonly detail?: string | null | undefined;
  readonly data?: unknown;
  readonly fallbackSummary?: string | null | undefined;
}

export interface ToolActivityPresentation {
  readonly summary: string;
  readonly detail?: string | undefined;
}

export function deriveToolActivityPresentation(
  input: ToolActivityPresentationInput,
): ToolActivityPresentation {
  const title = asTrimmedString(input.title);
  const detail = stripTrailingExitCode(asTrimmedString(input.detail));
  const fallbackSummary = asTrimmedString(input.fallbackSummary) ?? "Tool";
  const data = asRecord(input.data);
  const command = extractToolCommand(data, title);
  const primaryPath = extractPrimaryPath(data);
  const action = classifyToolAction({
    itemType: input.itemType,
    title,
    data,
  });

  if (action === "command") {
    return {
      summary: "Ran command",
      ...(command ? { detail: command } : {}),
    };
  }

  if (action === "read") {
    if (primaryPath) {
      return {
        summary: "Read file",
        detail: primaryPath,
      };
    }
    return {
      summary: "Read file",
    };
  }

  if (action === "file_change") {
    return {
      summary: "Changed files",
      ...(primaryPath ? { detail: primaryPath } : {}),
    };
  }

  if (action === "search") {
    const query =
      asTrimmedString(asRecord(data?.rawInput)?.query) ??
      asTrimmedString(asRecord(data?.rawInput)?.pattern) ??
      asTrimmedString(asRecord(data?.rawInput)?.searchTerm);
    return {
      summary: "Searched files",
      ...(query ? { detail: query } : {}),
    };
  }

  if (detail && !isEquivalent(detail, title) && !isEquivalent(detail, fallbackSummary)) {
    return {
      summary: title ?? fallbackSummary,
      detail,
    };
  }

  return {
    summary: title ?? fallbackSummary,
  };
}

/** Agent-supplied words for display: one line, bounded, or nothing. */
export function normalizeMcpText(value: unknown, maxLength = 160): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim().replace(/\s+/gu, " ");
  return text.length > 0 && text.length <= maxLength ? text : undefined;
}

/** An agent-supplied address a client may load: http(s) only, bounded, or nothing. */
export function normalizeMcpHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 4096) return undefined;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.href.length <= 4096
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * How an MCP call presents itself, whichever agent made it: its own title (the agent's, else its
 * name in words) and the server it comes from, by the server's display name and icon. A call
 * that names no server — `mcp__<server>__<tool>`, or a server given apart — is no MCP call and
 * presents nothing.
 */
export function mcpToolPresentation(input: {
  readonly toolName?: unknown;
  readonly serverName?: unknown;
  readonly title?: unknown;
  readonly serverDisplayName?: unknown;
  readonly iconUrl?: unknown;
  readonly iconUrlDark?: unknown;
}): ToolPresentation | undefined {
  const qualified =
    typeof input.toolName === "string" ? /^mcp__(.+?)__(.+)$/iu.exec(input.toolName) : null;
  const server = normalizeMcpText(input.serverName ?? qualified?.[1]);
  const tool = normalizeMcpText(qualified?.[2] ?? input.toolName);
  if (server === undefined || tool === undefined) return undefined;
  const title = normalizeMcpText(input.title) ?? normalizeMcpText(tool.replace(/[_-]+/gu, " "));
  const iconUrl = normalizeMcpHttpUrl(input.iconUrl);
  const iconUrlDark = normalizeMcpHttpUrl(input.iconUrlDark);
  return {
    ...(title === undefined ? {} : { title }),
    source: {
      key: `mcp:${server.toLowerCase()}`,
      name: normalizeMcpText(input.serverDisplayName) ?? server,
      ...(iconUrl === undefined ? {} : { iconUrl }),
      ...(iconUrlDark === undefined ? {} : { iconUrlDark }),
    },
  };
}

/** What Claude Code says of one call: its own label, its server's name and icon. */
export interface ClaudeToolUseMeta {
  readonly title?: string;
  readonly serverDisplayName?: string;
  readonly iconUrl?: string;
}

/**
 * Claude Code's `tool_use_meta` on an assistant frame, by call id: the label it shows for each
 * call (an MCP tool's title, or its name in words) and the server's name and icon. The SDK's
 * types do not declare it yet, so it is read as unknown.
 */
export function claudeToolUseMeta(message: unknown): ReadonlyMap<string, ClaudeToolUseMeta> {
  const byId = new Map<string, ClaudeToolUseMeta>();
  const frame = asRecord(message);
  const entries = frame?.type === "assistant" ? frame.tool_use_meta : undefined;
  if (!Array.isArray(entries)) return byId;
  for (const value of entries) {
    const entry = asRecord(value);
    const id = normalizeMcpText(entry?.id, 512);
    if (entry === undefined || id === undefined) continue;
    const title = normalizeMcpText(entry.display_name);
    const serverDisplayName = normalizeMcpText(entry.server_display_name);
    const iconUrl = normalizeMcpHttpUrl(entry.icon_url);
    byId.set(id, {
      ...(title === undefined ? {} : { title }),
      ...(serverDisplayName === undefined ? {} : { serverDisplayName }),
      ...(iconUrl === undefined ? {} : { iconUrl }),
    });
  }
  return byId;
}
