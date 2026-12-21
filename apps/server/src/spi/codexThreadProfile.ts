// @effect-diagnostics nodeBuiltinImport:off - the driver's requirements stay as they are, so the project's AGENTS.md is read directly.
/**
 * codexThreadProfile — the Codex extension of the thread tool policy SPI.
 *
 * The third of the files the ported zone may import from `spi/`; like the
 * other two it imports nothing from `provider/**`. From a thread's profile
 * it builds what the Codex driver runs that thread with. Codex has no hook,
 * so the gate is Codex's own approval request: every command and file change
 * it asks about is answered by the profile's `decideTool`. A read-only thread
 * runs in Codex's read-only sandbox and asks only for what that sandbox would
 * not hold, so its plain commands read without asking and can write nothing
 * (`codexThreadSetup`). zcp's MCP server stays off, as
 * this file answers no MCP approval, and the profile's tools are served as
 * an MCP server of the thread's own, which Codex calls unasked: the crew
 * allows its own tools to every crewmate. A thread with no profile runs as
 * the person set it, plus the policy's tools for it, served the same way.
 *
 * @module codexThreadProfile
 */
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { ModelSelection, ProviderInstanceId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import type * as EffectCodexSchema from "effect-codex-app-server/schema";

import { expandHomePath } from "../pathExpansion.ts";
import { readTomlServers } from "../zerops/mcp/mcpToml.ts";
import { DECIDE_TOOL_TIMEOUT } from "./claudeThreadProfile.ts";
import { THREAD_TOOLS_SERVER } from "./mcpToolTitle.ts";
import {
  type InstallSlot,
  threadProfileFor,
  threadToolsFor,
  type ThreadToolPolicies,
  type ThreadToolPolicy,
  ThreadToolPolicyRegistry,
  type ThreadToolProfile,
  type ToolDecision,
} from "./threadToolPolicy.ts";
import { serveThreadTools, type ThreadToolsStdioServer } from "./threadToolsMcp.ts";

/** Codex's answer to an approval request of a gated thread. */
type CodexGateDecision = "accept" | "decline";

/** One file of a `fileChange` item, as `item/started` lists it. */
export type CodexFileChange = EffectCodexSchema.V2ItemStartedNotification__FileUpdateChange;

/** zcp's MCP server, as `zcp init` registers it in Codex's `config.toml`. */
const ZCP_MCP_SERVER = "zerops";

/** The home a session's Codex runs in, as `CodexSessionRuntime` gives it `CODEX_HOME`. */
const codexHomeOf = (codex: {
  readonly homePath: string | undefined;
  readonly environment: NodeJS.ProcessEnv | undefined;
}): string =>
  codex.homePath
    ? expandHomePath(codex.homePath)
    : ((codex.environment ?? process.env).CODEX_HOME ?? NodePath.join(NodeOS.homedir(), ".codex"));

/**
 * zcp's server told where the thread's serving file is (`ZCP_SERVING_FILE`, mateServing.ts), as a
 * setting laid over the thread's start: Codex hands a server only the environment its config names,
 * and zcp's config names none of the server's own, so the variable is set there for this thread.
 * Only where the Codex home's `config.toml` has zcp's server: laid over a home without it, the
 * setting is a server with no command, and Codex refuses the thread's start (codex-cli 0.179.0).
 */
export const codexServingConfig = (
  codex: {
    readonly homePath: string | undefined;
    readonly environment: NodeJS.ProcessEnv | undefined;
  },
  file: string,
): Effect.Effect<Record<string, string> | undefined> =>
  Effect.promise(() =>
    NodeFSP.readFile(NodePath.join(codexHomeOf(codex), "config.toml"), "utf8").then(
      (text) =>
        ZCP_MCP_SERVER in readTomlServers(text, "mcp_servers")
          ? { [`mcp_servers.${ZCP_MCP_SERVER}.env.ZCP_SERVING_FILE`]: file }
          : undefined,
      () => undefined,
    ),
  );

export interface CodexThreadSetup {
  /** Laid over `thread/start` and `thread/resume`. */
  readonly thread: Pick<
    EffectCodexSchema.V2ThreadStartParams,
    "approvalPolicy" | "approvalsReviewer" | "sandbox" | "developerInstructions" | "config"
  >;
  /** Laid over every `turn/start`, which would otherwise restore the runtime mode's. */
  readonly turn: Pick<
    EffectCodexSchema.V2TurnStartParams,
    "approvalPolicy" | "approvalsReviewer" | "sandboxPolicy"
  >;
  /** A command approval request: its item and the command Codex would run. */
  readonly decideCommand: (request: {
    readonly itemId: string;
    readonly command: string | null | undefined;
  }) => Effect.Effect<CodexGateDecision>;
  /**
   * A file change approval request. Its params name no file, so the driver
   * passes the changes its `fileChange` item listed when it started, and
   * the session's cwd for a relative path.
   */
  readonly decideFileChange: (request: {
    readonly itemId: string;
    readonly cwd: string;
    readonly changes: ReadonlyArray<CodexFileChange> | undefined;
  }) => Effect.Effect<CodexGateDecision>;
}

const deny = (reason: string): ToolDecision => ({ kind: "deny", reason });

/** Same keys, same values: an allow that changes nothing about the call. */
const sameInput = (input: Record<string, unknown>, updated: Record<string, unknown>): boolean => {
  const keys = Object.keys(updated);
  return (
    keys.length === Object.keys(input).length && keys.every((key) => updated[key] === input[key])
  );
};

/**
 * One call through the gate. A failing or silent gate denies, and so does an
 * allow that rewrites the call: Codex's answer carries a decision only, so
 * it would run what it asked, not what the gate allowed, and a decline's
 * words go to `unheard`, for the thread's next prompt.
 */
const gate = (
  profile: ThreadToolProfile,
  unheard: (words: string) => Effect.Effect<void>,
  call: {
    readonly toolName: string;
    readonly input: Record<string, unknown>;
    readonly toolUseId: string;
  },
): Effect.Effect<CodexGateDecision> =>
  profile.decideTool(call).pipe(
    Effect.catchCause(() => Effect.succeed(deny("The tool gate failed."))),
    Effect.timeoutOrElse({
      duration: DECIDE_TOOL_TIMEOUT,
      orElse: () => Effect.succeed(deny("The tool gate gave no decision in time.")),
    }),
    Effect.flatMap((decision) => {
      if (decision.kind === "deny") {
        return Effect.as(unheard(`${call.toolName}: ${decision.reason}`), "decline" as const);
      }
      return decision.updatedInput === undefined || sameInput(call.input, decision.updatedInput)
        ? Effect.succeed("accept" as const)
        : Effect.as(
            unheard(`${call.toolName}: run the call exactly as the crew's instructions give it.`),
            "decline" as const,
          );
    }),
  );

/**
 * A command's words as a POSIX shell splits them, or undefined when it is
 * more than words and quotes. Codex names the argv it runs as one string,
 * each word quoted for sh, so this reads that argv back.
 */
const commandWords = (command: string): ReadonlyArray<string> | undefined => {
  const words: Array<string> = [];
  let current = "";
  let inWord = false;
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index]!;
    if (char === "'") {
      const end = command.indexOf("'", index + 1);
      if (end < 0) return undefined;
      current += command.slice(index + 1, end);
      index = end;
      inWord = true;
    } else if (char === '"') {
      index += 1;
      while (index < command.length && command[index] !== '"') {
        if (command[index] === "\\" && '$`"\\\n'.includes(command[index + 1] ?? "")) index += 1;
        current += command[index];
        index += 1;
      }
      if (index >= command.length) return undefined;
      inWord = true;
    } else if (char === "\\") {
      if (index + 1 >= command.length) return undefined;
      index += 1;
      current += command[index];
      inWord = true;
    } else if (/\s/u.test(char)) {
      if (inWord) words.push(current);
      current = "";
      inWord = false;
    } else if (";&|<>()`$*?[]{}~#!".includes(char)) {
      return undefined;
    } else {
      current += char;
      inWord = true;
    }
  }
  if (inWord) words.push(current);
  return words;
};

/** The shells Codex runs a command in. */
const COMMAND_SHELLS = new Set(["sh", "bash", "zsh"]);

/**
 * What a command runs: Codex runs the model's command as `<shell> -lc
 * <command>` (or `-c`), so the gate judges the command inside. Anything
 * else is judged as it is.
 */
export const shellCommand = (command: string): string => {
  const words = commandWords(command);
  if (words?.length !== 3) return command;
  const [shell, flag, inner] = words as [string, string, string];
  return COMMAND_SHELLS.has(shell.slice(shell.lastIndexOf("/") + 1)) &&
    (flag === "-lc" || flag === "-c")
    ? inner
    : command;
};

const absoluteIn = (cwd: string, path: string): string =>
  path.startsWith("/") ? path : `${cwd.replace(/\/+$/u, "")}/${path}`;

/**
 * The calls one file change makes, shaped as Claude's file tools so the
 * gate applies unchanged: a new file is a `Write`, an update or a deletion
 * an `Edit`, and a move also a `Write` of its target.
 */
const fileChangeCalls = (
  change: CodexFileChange,
  cwd: string,
): ReadonlyArray<{ readonly toolName: string; readonly path: string }> => {
  const path = absoluteIn(cwd, change.path);
  if (change.kind.type === "add") return [{ toolName: "Write", path }];
  const target = change.kind.type === "update" ? change.kind.move_path : undefined;
  return [
    { toolName: "Edit", path },
    ...(target ? [{ toolName: "Write", path: absoluteIn(cwd, target) }] : []),
  ];
};

/** Every call must be accepted; the first decline ends the walk. */
const acceptAll = (
  checks: ReadonlyArray<Effect.Effect<CodexGateDecision>>,
): Effect.Effect<CodexGateDecision> =>
  Effect.gen(function* () {
    if (checks.length === 0) return "decline";
    for (const check of checks) {
      if ((yield* check) === "decline") return "decline";
    }
    return "accept";
  });

/** Codex's effort option (`ModelSelection.options`), the one a profile's effort sets. */
const EFFORT_OPTION = "reasoningEffort";

/**
 * The model selection a profiled thread runs with: the profile's model and
 * effort over the thread's own choice, the thread's other options (its
 * service tier) kept. Effort needs a model, so an effort-only profile on a
 * thread with no selection changes nothing.
 */
export function codexProfileModelSelection(
  profile: ThreadToolProfile | undefined,
  instanceId: ProviderInstanceId,
  selection: ModelSelection | undefined,
): ModelSelection | undefined {
  const model = profile?.model ?? selection?.model;
  if (!profile || !model || (profile.model === undefined && profile.effort === undefined)) {
    return selection;
  }
  const kept = (selection?.options ?? []).filter(
    (option) => profile.effort === undefined || option.id !== EFFORT_OPTION,
  );
  const options =
    profile.effort === undefined ? kept : [...kept, { id: EFFORT_OPTION, value: profile.effort }];
  return { instanceId, model, ...(options.length > 0 ? { options } : {}) };
}

/** A served tools server as Codex's config names an MCP server, called with no approval asked. */
const unaskedMcpServer = (
  server: ThreadToolsStdioServer,
): Record<string, string | Array<string> | Record<string, string>> => ({
  [`mcp_servers.${server.name}.command`]: server.command,
  [`mcp_servers.${server.name}.args`]: [...server.args],
  [`mcp_servers.${server.name}.env`]: Object.fromEntries(
    server.env.map(({ name, value }) => [name, value]),
  ),
  [`mcp_servers.${server.name}.default_tools_approval_mode`]: "approve",
});

/**
 * What a thread with this profile runs with on Codex: an approval policy
 * that sends commands and file changes to the gate (the reviewer stated,
 * since an omitted one stays as the thread last had it), zcp's MCP server
 * off, the profile's tools as served for this session, and the context
 * window as the compaction limit, for this thread alone, the session
 * context as the thread's developer instructions, after the project's
 * guidance when Codex would not read it itself.
 *
 * A thread that only reads runs in Codex's read-only sandbox, where a command
 * reads anything and writes nothing, with network off. Under `untrusted`
 * every command asks, and once the gate accepts one Codex retries it outside
 * the sandbox when the sandbox refuses it, without asking again, so the gate
 * alone would decide what may write. Under `on-request` a plain command runs
 * in the sandbox unasked and is never retried outside it; Codex asks only for
 * a command that wants out of the sandbox, a file change or a dangerous
 * command, and the gate refuses those to a thread that only reads. Measured
 * on a Mate's container (codex-cli 0.172.0): reads, `git log` included, ran
 * in the read-only sandbox and a write failed on a read-only file system.
 */
export function codexThreadSetup(
  profile: ThreadToolProfile,
  unheard: (words: string) => Effect.Effect<void>,
  projectGuidance?: string,
  tools?: ThreadToolsStdioServer,
): CodexThreadSetup {
  const approvalPolicy = profile.readOnly ? "on-request" : "untrusted";
  return {
    thread: {
      approvalPolicy,
      approvalsReviewer: "user",
      sandbox: profile.readOnly ? "read-only" : "workspace-write",
      developerInstructions: [projectGuidance, profile.sessionContext, profile.exactCallsContext]
        .filter(Boolean)
        .join("\n\n"),
      config: {
        [`mcp_servers.${ZCP_MCP_SERVER}.enabled`]: false,
        ...(tools === undefined ? {} : unaskedMcpServer(tools)),
        model_auto_compact_token_limit: profile.contextWindow,
      },
    },
    turn: {
      approvalPolicy,
      approvalsReviewer: "user",
      sandboxPolicy: { type: profile.readOnly ? "readOnly" : "workspaceWrite" },
    },
    decideCommand: ({ itemId, command }) =>
      command
        ? gate(profile, unheard, {
            toolName: "Bash",
            input: { command: shellCommand(command) },
            toolUseId: itemId,
          })
        : Effect.succeed("decline"),
    decideFileChange: ({ itemId, cwd, changes }) =>
      acceptAll(
        (changes ?? [])
          .flatMap((change) => fileChangeCalls(change, cwd))
          .map(({ toolName, path }) =>
            gate(profile, unheard, { toolName, input: { file_path: path }, toolUseId: itemId }),
          ),
      ),
  };
}

/**
 * Read once, when the adapter is built. Optional on purpose, so neither the
 * Codex driver's requirements nor its tests' change: without the registry
 * every thread simply has no profile.
 */
export const readCodexThreadPolicies: Effect.Effect<Option.Option<ThreadToolPolicies>> =
  Effect.serviceOption(ThreadToolPolicyRegistry);

type ThreadRef = Parameters<ThreadToolPolicy["profileFor"]>[0];

/**
 * The project's AGENTS.md as Codex itself words one it loads, for a thread in
 * a git repository below the project: Codex reads AGENTS.md only from the git
 * root down, so it never reaches the project's there. None without the file.
 */
const readProjectGuidance = (
  profile: ThreadToolProfile | undefined,
): Effect.Effect<string | undefined> => {
  const root = profile?.projectRoot;
  if (root === undefined) return Effect.succeed(undefined);
  return Effect.promise(() =>
    NodeFSP.readFile(NodePath.join(root, "AGENTS.md"), "utf8").then(
      (text) => `# AGENTS.md instructions for ${root}\n\n<INSTRUCTIONS>\n${text}\n</INSTRUCTIONS>`,
      () => undefined,
    ),
  );
};

/**
 * What a session starts with, in the session's scope: no setup and the thread's own model unless
 * it has a profile, whose tools are served for the session. A thread with no profile gets the
 * policy's tools for it as `tools`, laid over its thread's start and resume.
 */
export const codexThreadStart = (
  policies: Option.Option<ThreadToolPolicies>,
  thread: ThreadRef,
  selection: ModelSelection | undefined,
): Effect.Effect<
  {
    readonly setup: CodexThreadSetup | undefined;
    readonly tools: CodexThreadSetup["thread"] | undefined;
    readonly modelSelection: ModelSelection | undefined;
  },
  never,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const profile = yield* threadProfileFor(policies, thread);
    const guidance = yield* readProjectGuidance(profile);
    const served = profile?.tools ?? (yield* threadToolsFor(policies, thread));
    const tools =
      served.length === 0 ? undefined : yield* serveThreadTools(THREAD_TOOLS_SERVER, served);
    return {
      setup:
        profile && Option.isSome(policies)
          ? codexThreadSetup(
              profile,
              (words) => policies.value.unheard.note(thread.threadId, words),
              guidance,
              tools,
            )
          : undefined,
      tools:
        profile === undefined && tools !== undefined
          ? { config: unaskedMcpServer(tools) }
          : undefined,
      modelSelection: codexProfileModelSelection(profile, thread.instanceId, selection),
    };
  });

/**
 * A turn's model selection: the profile is asked again at every turn, so a
 * changed model or effort applies from the thread's next turn on, in the
 * same conversation.
 */
export const codexTurnModelSelection = (
  policies: Option.Option<InstallSlot<ThreadToolPolicy>>,
  thread: ThreadRef,
  selection: ModelSelection | undefined,
): Effect.Effect<ModelSelection | undefined> =>
  Effect.map(threadProfileFor(policies, thread), (profile) =>
    codexProfileModelSelection(profile, thread.instanceId, selection),
  );
