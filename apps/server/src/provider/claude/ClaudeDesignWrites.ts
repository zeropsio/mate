// @effect-diagnostics nodeBuiltinImport:off - the hook reads the file as Claude Code is about to write it, outside the Effect platform.
/**
 * Claude's writes of a design's page, held against what a person changed since: Claude Code keeps
 * one record of what was read for an agent and the helpers it starts, so a helper that never read a
 * page writes it whole over a person's words with no word of hers in its context. Here each agent
 * (the session's own and each helper apart) keeps the page as it last read or wrote it, and a Write
 * or Edit that would put away a person's change since is refused before it is made, as Claude Code
 * refuses a file changed since it was read, with what she changed (`DesignWriteGuard`). What is not
 * known (a helper whose start was not seen, a resumed session, a restart) goes through.
 */
import * as NodeFS from "node:fs";

import type {
  HookCallbackMatcher,
  HookEvent,
  HookInput,
  HookJSONOutput,
} from "@anthropic-ai/claude-agent-sdk";
import type * as Effect from "effect/Effect";

import type { DesignWriteCheck } from "../../spi/designWriteGuard.ts";
import type { ClaudeTaskAgentState } from "./ClaudeSessionState.ts";

/**
 * Refusals of one agent's writes of one page in a row, while somebody keeps working on it: past
 * this its write goes through (it read the page again this many times and was told each time).
 */
export const REFUSED_IN_A_ROW = 3;

const WRITES = new Set(["Write", "Edit", "MultiEdit"]);
const READS = new Set(["Read", ...WRITES]);

/** What the agent would leave in the file: a Write's text, an Edit's on the text there now. */
export const writtenBy = (
  tool: string,
  input: Record<string, unknown>,
  now: string | null,
): string | undefined => {
  if (tool === "Write") return typeof input.content === "string" ? input.content : undefined;
  if (now === null) return undefined;
  const edits =
    tool === "MultiEdit"
      ? Array.isArray(input.edits)
        ? input.edits
        : []
      : tool === "Edit"
        ? [input]
        : [];
  let text = now;
  for (const edit of edits as ReadonlyArray<Record<string, unknown>>) {
    const [from, to] = [edit.old_string, edit.new_string];
    if (typeof from !== "string" || typeof to !== "string" || !text.includes(from))
      return undefined;
    text = edit.replace_all === true ? text.replaceAll(from, to) : text.replace(from, to);
  }
  return edits.length === 0 ? undefined : text;
};

const readText = (path: string): string | null => {
  try {
    return NodeFS.readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

/** One session's design-write hooks; none while no designs answer. */
export const makeClaudeDesignWrites = (input: {
  readonly check: () => Promise<DesignWriteCheck | undefined>;
  readonly taskAgents: ReadonlyMap<string, ClaudeTaskAgentState>;
  readonly runPromise: <A>(effect: Effect.Effect<A>) => Promise<A>;
}): Partial<Record<HookEvent, HookCallbackMatcher[]>> => {
  /** By agent ("" the session's own) and path: the text it last read or wrote. */
  const seen = new Map<string, string>();
  const refused = new Map<string, number>();
  const keyOf = (agent: string, path: string) => `${agent}\n${path}`;
  /**
   * The page as this agent last read or wrote it; a helper that did neither has what the agent
   * that started it had (as Claude Code gives it), up its chain; undefined where not known.
   */
  const seenBy = (agent: string, path: string): string | undefined => {
    let at: string | undefined = agent;
    for (let depth = 0; at !== undefined && depth < 8; depth += 1) {
      const text = seen.get(keyOf(at, path));
      if (text !== undefined || at === "") return text;
      const task = input.taskAgents.get(at);
      at = task === undefined ? undefined : (task.owningAgentId ?? "");
    }
    return undefined;
  };
  const toolOf = (hook: HookInput) =>
    "tool_name" in hook &&
    "tool_input" in hook &&
    typeof hook.tool_input === "object" &&
    hook.tool_input !== null
      ? {
          tool: hook.tool_name,
          args: hook.tool_input as Record<string, unknown>,
          agent: hook.agent_id ?? "",
        }
      : undefined;
  const pathOf = (args: Record<string, unknown>) =>
    typeof args.file_path === "string" ? args.file_path : undefined;

  const before = async (hook: HookInput): Promise<HookJSONOutput> => {
    const call = toolOf(hook);
    const path = call === undefined ? undefined : pathOf(call.args);
    if (call === undefined || path === undefined || !WRITES.has(call.tool)) return {};
    const check = await input.check();
    if (check === undefined || !check.holds(path)) return {};
    const key = keyOf(call.agent, path);
    const was = seenBy(call.agent, path);
    const now = readText(path);
    const after = writtenBy(call.tool, call.args, now);
    if (was === undefined || now === null || after === undefined || was === now) return {};
    if ((refused.get(key) ?? 0) >= REFUSED_IN_A_ROW) return {};
    const said = await input.runPromise(check.refusal(path, was, after));
    if (said === undefined) return {};
    refused.set(key, (refused.get(key) ?? 0) + 1);
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: said,
      },
    };
  };
  const after = async (hook: HookInput): Promise<HookJSONOutput> => {
    const call = toolOf(hook);
    const path = call === undefined ? undefined : pathOf(call.args);
    if (call === undefined || path === undefined || !READS.has(call.tool)) return {};
    const check = await input.check();
    if (check === undefined || !check.holds(path)) return {};
    const text = readText(path);
    if (text === null) return {};
    const key = keyOf(call.agent, path);
    seen.set(key, text);
    if (WRITES.has(call.tool)) refused.delete(key);
    return {};
  };
  return {
    PreToolUse: [{ matcher: "Write|Edit|MultiEdit", hooks: [(hook) => before(hook)] }],
    PostToolUse: [{ matcher: "Read|Write|Edit|MultiEdit", hooks: [(hook) => after(hook)] }],
  };
};
