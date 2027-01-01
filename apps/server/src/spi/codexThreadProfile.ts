// @effect-diagnostics nodeBuiltinImport:off -- Finds the folder of a program, as the shell would.
/**
 * codexThreadProfile — the Codex extension of the thread tool policy SPI.
 *
 * The third of the files the ported zone may import from `spi/`; like the
 * other two it imports nothing from `provider/**`. From a thread's profile
 * it builds what the Codex driver runs that thread with. The gate is Codex's
 * own approval request: every command and file change it asks about is
 * answered by the profile's `decideTool`, whose refusal the model hears
 * through the thread's hooks (`codexGateHook`). A read-only thread
 * runs in Codex's read-only sandbox and asks only for what that sandbox would
 * not hold, so its plain commands read without asking and can write nothing
 * (`codexThreadSetup`). zcp's MCP server starts behind the gate
 * (`gatedMcpServer`), so each call of it is judged as any other driver's, and
 * the profile's tools are served as an MCP server of the thread's own. Codex
 * calls both unasked: the gate answers for the first, and the crew allows its
 * own tools to every crewmate. A thread with no profile runs as
 * the person set it, plus the policy's tools for it, served the same way.
 *
 * @module codexThreadProfile
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ModelSelection, ProviderInstanceId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import type * as EffectCodexSchema from "effect-codex-app-server/schema";

import { DECIDE_TOOL_TIMEOUT } from "./claudeThreadProfile.ts";
import {
  type CodexHookConfig,
  type CodexPermissionAsk,
  codexGateHookCommand,
  codexHookAnswer,
  codexThreadHooks,
} from "./codexGateHook.ts";
import { serveGatedMcp } from "./gatedMcpServer.ts";
import { serveLoopbackLines } from "./loopbackLines.ts";
import { THREAD_TOOLS_SERVER } from "./mcpToolTitle.ts";
import {
  type InstallSlot,
  projectGuidanceFor,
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
export type CodexFileChange = EffectCodexSchema.V2FileUpdateChange;

/** zcp's MCP server, as `zcp init` registers it in Codex's `config.toml`. */
const ZCP_MCP_SERVER = "zerops";

/** What `zcp run` on a leased container writes: the pool's use mark and its lock. */
const ZCP_RUN_STATE = [".zcp/state/pools", ".zcp/state/locks"];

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

interface GatedCall {
  readonly toolName: string;
  readonly input: Record<string, unknown>;
  readonly toolUseId: string;
}

/**
 * The words for a call the gate allows in another form. They name no command:
 * Codex escapes a refusal twice, so the model would read back other quoting.
 */
const OTHER_FORM =
  "This is allowed, but only in the exact form your instructions give for it. Write it in that form and run it again.";

/** The gate's answer to a call: a failing or silent gate refuses. */
const decisionOf = (profile: ThreadToolProfile, call: GatedCall): Effect.Effect<ToolDecision> =>
  profile.decideTool(call).pipe(
    Effect.catchCause(() => Effect.succeed(deny("The tool gate failed."))),
    Effect.timeoutOrElse({
      duration: DECIDE_TOOL_TIMEOUT,
      orElse: () => Effect.succeed(deny("The tool gate gave no decision in time.")),
    }),
  );

/**
 * Why the gate refuses a call Codex asks about, or undefined when it may run
 * as it is. An allow that rewrites the call refuses too: Codex would run what
 * it asked, not what the gate allowed.
 */
const refusalOf = (
  profile: ThreadToolProfile,
  call: GatedCall,
): Effect.Effect<string | undefined> =>
  Effect.map(decisionOf(profile, call), (decision) => {
    if (decision.kind === "deny") return decision.reason;
    const { updatedInput } = decision;
    if (updatedInput === undefined || sameInput(call.input, updatedInput)) return undefined;
    return OTHER_FORM;
  });

/**
 * The gate's answer to an approval request. The hook asked it first and told
 * the model a refusal, so one that is still refused here went untold: its
 * words go to `unheard`, for the thread's next prompt.
 */
const gate = (
  profile: ThreadToolProfile,
  unheard: (words: string) => Effect.Effect<void>,
  call: GatedCall,
): Effect.Effect<CodexGateDecision> =>
  Effect.flatMap(refusalOf(profile, call), (refusal) =>
    refusal === undefined
      ? Effect.succeed("accept" as const)
      : Effect.as(unheard(`${call.toolName}: ${refusal}`), "decline" as const),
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
  change: Pick<CodexFileChange, "path" | "kind">,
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

/** The files a patch names, from its `*** <verb> File:` and `*** Move to:` lines. */
const patchChanges = (patch: string): ReadonlyArray<Pick<CodexFileChange, "path" | "kind">> => {
  const changes: Array<Pick<CodexFileChange, "path" | "kind">> = [];
  for (const line of patch.split("\n")) {
    const [, verb, path] =
      /^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/u.exec(line.trim()) ?? [];
    if (verb === undefined || path === undefined) continue;
    if (verb === "Add File") changes.push({ path, kind: { type: "add" } });
    else if (verb === "Delete File") changes.push({ path, kind: { type: "delete" } });
    else if (verb === "Update File") changes.push({ path, kind: { type: "update" } });
    else {
      const moved = changes.pop();
      if (moved !== undefined) {
        changes.push({ path: moved.path, kind: { type: "update", move_path: path } });
      }
    }
  }
  return changes;
};

/**
 * What the thread's hook tells the model: the gate's first refusal of what is
 * asked, as the approval request would judge it.
 */
export const codexGateRefusal =
  (profile: ThreadToolProfile) =>
  ({ tool, command, cwd }: CodexPermissionAsk): Effect.Effect<string | undefined> => {
    const calls =
      tool === "Bash"
        ? [{ toolName: "Bash", input: { command } }]
        : tool === "apply_patch"
          ? patchChanges(command)
              .flatMap((change) => fileChangeCalls(change, cwd))
              .map(({ toolName, path }) => ({ toolName, input: { file_path: path } }))
          : [];
    return Effect.gen(function* () {
      for (const call of calls) {
        const refusal = yield* refusalOf(profile, { ...call, toolUseId: "permission-request" });
        if (refusal !== undefined) return refusal;
      }
      return undefined;
    });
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

/** How zcp's tools are named to the gate, as every driver names them. */
const ZCP_TOOL_PREFIX = `mcp__${ZCP_MCP_SERVER}__`;

/** zcp's MCP server behind the thread's gate, for the session. */
const serveGatedZcp = (profile: ThreadToolProfile) =>
  serveGatedMcp(["zcp", "serve"], ({ name, input, id }) =>
    decisionOf(profile, { toolName: `${ZCP_TOOL_PREFIX}${name}`, input, toolUseId: `zcp-${id}` }),
  );

/**
 * That server over the one `zcp init` registers, whose variables and limits stay. The gate answers
 * for its calls, so Codex asks none; what the gate always refuses is not listed.
 */
const gatedZcpServer = (
  { command, args, env }: Effect.Success<ReturnType<typeof serveGatedZcp>>,
  unlisted: ReadonlyArray<string>,
) => {
  const setting = `mcp_servers.${ZCP_MCP_SERVER}`;
  return {
    [`${setting}.enabled`]: true,
    [`${setting}.command`]: command,
    [`${setting}.args`]: [...args],
    [`${setting}.env`]: { ...env },
    [`${setting}.default_tools_approval_mode`]: "approve",
    [`${setting}.disabled_tools`]: unlisted.flatMap((tool) =>
      tool.startsWith(ZCP_TOOL_PREFIX) ? [tool.slice(ZCP_TOOL_PREFIX.length)] : [],
    ),
  };
};

/** The program a Codex session is started with: its command and the variables it is found by. */
export interface CodexProgram {
  readonly binaryPath: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
}

/** The folder that program is in, its npm packages together; nothing where it is not found. */
const programFolder = ({ binaryPath, environment }: CodexProgram): string | undefined => {
  const found = binaryPath.includes("/")
    ? binaryPath
    : (environment.PATH ?? "")
        .split(NodePath.delimiter)
        .map((folder) => NodePath.join(folder, binaryPath))
        .find((file) => NodeFS.existsSync(file));
  if (found === undefined || !NodeFS.existsSync(found)) return undefined;
  const real = NodeFS.realpathSync(found);
  const packages = "/node_modules/@openai";
  const npm = real.indexOf(`${packages}/`);
  return npm < 0 ? NodePath.dirname(real) : real.slice(0, npm + packages.length);
};

/** A closed path as it is closed while the program runs: one that holds the program is closed around it. */
const closedAround = (path: string, program: string | undefined): ReadonlyArray<string> => {
  if (path === program) return [];
  if (program === undefined || !program.startsWith(`${path}/`)) return [path];
  return NodeFS.readdirSync(path).flatMap((name) => closedAround(`${path}/${name}`, program));
};

/** The name of the permissions a thread that only reads runs with. */
const READS = "mate-reads";

/**
 * A closed path as the sandbox closes it. A link is closed where it leads, for nothing can be put over
 * the link itself: bwrap follows it, and where it leads into another closed folder nothing is there
 * to cover, so no thread of the session starts. What it leads to outside the open folders is not open.
 */
const closedAt = (
  path: string,
  { under, never }: NonNullable<ThreadToolProfile["reads"]>,
): ReadonlyArray<string> => {
  if (NodeFS.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() !== true) return [path];
  if (!NodeFS.existsSync(path)) return [];
  const real = NodeFS.realpathSync(path);
  const within = (folders: ReadonlyArray<string>) =>
    folders.some((folder) => real === folder || real.startsWith(`${folder}/`));
  return within(under) && !within(never) ? [real] : [];
};

/**
 * A reading thread's sandbox by Codex's permissions, which alone can close a read: the system's own
 * files, the folders it reads in and none of what is closed in them, nothing to write and no network.
 * `program` is the folder Codex itself is in, which starts each command from inside the sandbox too.
 * Every closed path is named: on Linux a pattern becomes an argument for each file it matches, and a
 * home holds thousands.
 */
const readsOnly = (
  reads: NonNullable<ThreadToolProfile["reads"]>,
  program: string | undefined,
): Record<string, Schema.Json> => ({
  default_permissions: READS,
  [`permissions.${READS}.filesystem`]: {
    ":minimal": "read",
    ...Object.fromEntries(reads.under.map((folder) => [folder, "read"])),
    ...Object.fromEntries(
      reads.never
        .flatMap((path) => closedAround(path, program))
        .flatMap((path) => closedAt(path, reads))
        .map((path) => [path, "deny"]),
    ),
    ...(program === undefined ? {} : { [program]: "read" }),
  },
});

/**
 * What a thread with this profile runs with on Codex: an approval policy
 * that sends commands and file changes to the gate (the reviewer stated,
 * since an omitted one stays as the thread last had it), zcp's MCP server
 * behind it, the profile's tools as served for this session, and the context
 * window as the compaction limit, for this thread alone, the session
 * context as the thread's developer instructions, after the project's
 * guidance when Codex would not read it itself.
 *
 * A writer runs `untrusted`: Codex asks before every command and file change,
 * a sub-agent's too, and an accepted command runs in the workspace sandbox and
 * is never retried outside it. A crew writer's one command is `zcp run` on its
 * lease's host, so the sandbox has the network, and may write the two folders
 * of zcp's state that call writes (`ZCP_RUN_STATE`). The rest of zcp's state,
 * the lease records too, stays read-only to it. What may use the network is
 * the gate's to say, since nothing runs unasked, a plain read neither:
 * `scripts/tryAgents.ts` asks it of the newest Codex every night.
 *
 * A thread that only reads runs in Codex's read-only sandbox, where a command
 * reads what the profile names (`reads`) and writes nothing, with network off. Under `on-request` a
 * plain command runs there unasked and is never retried outside it; Codex
 * asks only for a command that wants out of the sandbox, a file change or a
 * dangerous command, and the gate refuses those to a thread that only reads.
 * `scripts/tryAgents.ts` asks it of the newest Codex every night.
 */
export function codexThreadSetup(
  profile: ThreadToolProfile,
  unheard: (words: string) => Effect.Effect<void>,
  zcp: Effect.Success<ReturnType<typeof serveGatedZcp>>,
  projectGuidance?: string,
  tools?: ThreadToolsStdioServer,
  hooks?: CodexHookConfig,
  program?: string,
): CodexThreadSetup {
  const approvalPolicy = profile.readOnly ? "on-request" : "untrusted";
  const reads = profile.readOnly ? profile.reads : undefined;
  return {
    thread: {
      approvalPolicy,
      approvalsReviewer: "user",
      // Any sandbox named here or in a turn is taken over the permissions.
      sandbox: reads !== undefined ? null : profile.readOnly ? "read-only" : "workspace-write",
      developerInstructions: [projectGuidance, profile.sessionContext, profile.exactCallsContext]
        .filter(Boolean)
        .join("\n\n"),
      config: {
        ...gatedZcpServer(zcp, profile.unlistedTools ?? []),
        ...(tools === undefined ? {} : unaskedMcpServer(tools)),
        ...hooks,
        ...(reads === undefined ? {} : readsOnly(reads, program)),
        ...(profile.contextWindow === undefined
          ? {}
          : { model_auto_compact_token_limit: profile.contextWindow }),
      },
    },
    turn: {
      approvalPolicy,
      approvalsReviewer: "user",
      sandboxPolicy:
        reads !== undefined
          ? null
          : profile.readOnly
            ? { type: "readOnly" }
            : {
                type: "workspaceWrite",
                networkAccess: true,
                writableRoots:
                  profile.projectRoot === undefined
                    ? []
                    : ZCP_RUN_STATE.map((folder) => `${profile.projectRoot}/${folder}`),
              },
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
 * What a session starts with, in the session's scope: no setup and the thread's own model unless
 * it has a profile, whose tools are served for the session. A thread with no profile gets the
 * policy's tools for it as `tools`, laid over its thread's start and resume.
 */
export const codexThreadStart = (
  policies: Option.Option<ThreadToolPolicies>,
  thread: ThreadRef,
  selection: ModelSelection | undefined,
  program: CodexProgram,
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
    const guidance = yield* projectGuidanceFor(profile, { rules: false });
    const served = profile?.tools ?? (yield* threadToolsFor(policies, thread));
    const tools =
      served.length === 0 ? undefined : yield* serveThreadTools(THREAD_TOOLS_SERVER, served);
    const hooks =
      profile &&
      codexThreadHooks(
        codexGateHookCommand(
          yield* serveLoopbackLines((line) =>
            codexHookAnswer(line, {
              refusal: codexGateRefusal(profile),
              onSessionStart: profile.onSessionStart,
            }),
          ),
        ),
      );
    const zcp = profile && (yield* serveGatedZcp(profile));
    return {
      setup:
        profile && zcp && Option.isSome(policies)
          ? codexThreadSetup(
              profile,
              (words) => policies.value.unheard.note(thread.threadId, words),
              zcp,
              guidance,
              tools,
              hooks,
              programFolder(program),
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
