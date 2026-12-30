/**
 * openCodeThreadProfile — OpenCode's extension of the thread tool policy SPI.
 *
 * From a thread's profile it builds what the OpenCode driver runs that
 * thread with. OpenCode asks before a tool runs when the session's ruleset
 * says `ask`, so a profiled session asks for everything and every ask is
 * answered by the profile's `decideTool`, never parked for a person: the ask
 * names its action (`shell`, `edit`, `read`, an MCP tool's key) and the call
 * it belongs to, whose input the driver saw called. The profile's
 * tools are an MCP server the session's OpenCode starts
 * (`threadToolsMcp.ts`), its context rides on every prompt's `system`, and
 * its model and effort (`variant`) override the thread's. A thread with no
 * profile asks as the person set it and gets the policy's tools for it,
 * served the same way.
 *
 * One of the inbound SPI files (`spi.md` §1a): it imports nothing from
 * `provider/**`.
 *
 * @module openCodeThreadProfile
 */
import { sha256 } from "@noble/hashes/sha2";
import * as Hex from "effect/encoding/Hex";

import type { ModelSelection } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as Scope from "effect/Scope";

import { resolvePosixPath } from "./acpThreadProfile.ts";
import { DECIDE_TOOL_TIMEOUT } from "./claudeThreadProfile.ts";
import { shellCommand } from "./codexThreadProfile.ts";
import {
  type InstallSlot,
  profileModelSelection,
  threadProfileFor,
  threadToolsFor,
  type ThreadToolPolicy,
  type ThreadTool,
  ThreadToolPolicyRegistry,
  type ThreadToolProfile,
  type ToolDecision,
} from "./threadToolPolicy.ts";
import { serveThreadTools } from "./threadToolsMcp.ts";

/** OpenCode's permission ask, as its `permission.asked` event carries it. */
export interface OpenCodePermissionAsk {
  readonly id: string;
  readonly action: string;
  readonly resources: ReadonlyArray<string>;
  readonly metadata?: Readonly<Record<string, unknown>>;
  /** The tool call that asks: its assistant message and call id. */
  readonly source?: { readonly messageID: string; readonly id: string };
}

/** What a tool call was asked to do, as its `session.tool.called` event showed it. */
export interface OpenCodeToolInput {
  readonly tool: string;
  readonly input: Readonly<Record<string, unknown>>;
}

/** One call the crew's gate judges, shaped as Claude's tools. */
interface OpenCodeGateCall {
  readonly toolName: string;
  readonly input: Record<string, unknown>;
}

/**
 * A profiled session's ruleset: every tool asks, and the gate answers. Code Mode is denied, which
 * lists its tools directly, so the gate sees each call rather than the script that makes them.
 */
const PROFILED_PERMISSION_RULES: ReadonlyArray<{
  readonly action: string;
  readonly resource: string;
  readonly effect: "ask" | "deny";
}> = [
  { action: "*", resource: "*", effect: "ask" },
  { action: "execute", resource: "*", effect: "deny" },
];

/** OpenCode's model option a profile's effort sets. */
const OPENCODE_EFFORT_OPTION = "variant";

/** A path as the gate reads it: absolute, against the session for a relative one, `..` resolved. */
const absoluteIn = (cwd: string, path: string): string => resolvePosixPath(cwd, path);

const within = (cwd: string, path: string): boolean => {
  const root = cwd.replace(/\/+$/u, "");
  const normalized = path.replace(/\/+$/u, "");
  return normalized === root || normalized.startsWith(`${root}/`);
};

/** A glob's directory: `/a/b/*` is `/a/b`. */
const globDirectory = (pattern: string): string => pattern.replace(/\/\*+$/u, "");

const stringOf = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;

/**
 * The MCP server the profile's tools are served as for one thread: its own
 * name, since a session's OpenCode may serve another thread in the same
 * directory, and an MCP tool's key is that name, `_`, the tool.
 */
const threadToolsServerName = (threadId: string): string =>
  `crew-${Hex.encode(sha256(new TextEncoder().encode(threadId))).slice(0, 10)}`;

/**
 * The calls one ask makes, shaped as Claude's tools so the crew's gate
 * applies unchanged; `undefined` declines it.
 */
const openCodeGateCalls = (
  ask: OpenCodePermissionAsk,
  call: OpenCodeToolInput | undefined,
  cwd: string,
  toolsServer: string | undefined,
): ReadonlyArray<OpenCodeGateCall> | undefined => {
  const input = call?.input ?? {};
  const metadata = ask.metadata ?? {};
  const resources = ask.resources.filter((resource) => resource !== "*");
  const paths = (values: ReadonlyArray<string>) => values.map((value) => absoluteIn(cwd, value));
  switch (ask.action) {
    case "shell": {
      // A machine path (`gpu:~/project`) or another directory runs elsewhere than the session.
      const workdir = stringOf(input.workdir);
      if (workdir !== undefined && !within(cwd, absoluteIn(cwd, workdir))) return undefined;
      const command = stringOf(input.command);
      return command === undefined
        ? undefined
        : [{ toolName: "Bash", input: { command: shellCommand(command) } }];
    }
    case "edit": {
      const listed = Array.isArray(metadata.files)
        ? metadata.files.flatMap((entry: unknown) => {
            const file =
              typeof entry === "object" && entry !== null
                ? stringOf((entry as { readonly file?: unknown }).file)
                : undefined;
            return file === undefined ? [] : [file];
          })
        : [];
      const files = paths(listed.length > 0 ? listed : resources);
      return files.length === 0
        ? undefined
        : files.map((file) => ({ toolName: "Edit", input: { file_path: file } }));
    }
    case "read":
      return resources.length === 0
        ? undefined
        : paths(resources).map((file) => ({ toolName: "Read", input: { file_path: file } }));
    case "glob":
    case "grep":
      return [
        {
          toolName: ask.action === "grep" ? "Grep" : "Glob",
          input: {
            ...(ask.action === "glob" ? { pattern: input.pattern ?? metadata.pattern } : {}),
            path: absoluteIn(cwd, stringOf(input.path) ?? stringOf(metadata.root) ?? cwd),
          },
        },
      ];
    case "external_directory": {
      // Reaching outside the session's directory: allowed where the gate lets it read.
      const directories = resources.map(globDirectory).filter((dir) => dir.length > 0);
      return directories.length === 0
        ? undefined
        : paths(directories).map((dir) => ({ toolName: "Read", input: { file_path: dir } }));
    }
    case "webfetch":
      return [
        {
          toolName: "WebFetch",
          input: { url: stringOf(input.url) ?? stringOf(ask.resources[0]) ?? "" },
        },
      ];
    case "question":
      return [{ toolName: "AskUserQuestion", input: {} }];
    default: {
      const key = ask.action;
      if (toolsServer !== undefined && key.startsWith(`${toolsServer}_`)) {
        return [
          { toolName: `mcp__crew__${key.slice(toolsServer.length + 1)}`, input: { ...input } },
        ];
      }
      if (key.startsWith("zerops_zerops_")) {
        return [{ toolName: `mcp__zerops__${key.slice("zerops_".length)}`, input: { ...input } }];
      }
      return [{ toolName: key, input: { ...input } }];
    }
  }
};

const deny = (reason: string): ToolDecision => ({ kind: "deny", reason });

const sameInput = (input: Record<string, unknown>, updated: Record<string, unknown>): boolean => {
  const keys = Object.keys(updated);
  return (
    keys.length === Object.keys(input).length && keys.every((key) => updated[key] === input[key])
  );
};

/**
 * One call through the gate: `undefined` when it passes, else why not. A
 * failing or silent gate denies, and so does an allow that rewrites the
 * call: OpenCode's reply is once or reject, so it would run what it asked,
 * not what the gate allowed.
 */
const refusalOf = (profile: ThreadToolProfile, call: OpenCodeGateCall, toolUseId: string) =>
  profile.decideTool({ ...call, toolUseId }).pipe(
    Effect.catchCause(() => Effect.succeed(deny("The tool gate failed."))),
    Effect.timeoutOrElse({
      duration: DECIDE_TOOL_TIMEOUT,
      orElse: () => Effect.succeed(deny("The tool gate gave no decision in time.")),
    }),
    Effect.map((decision): string | undefined =>
      decision.kind === "deny"
        ? decision.reason
        : decision.updatedInput === undefined || sameInput(call.input, decision.updatedInput)
          ? undefined
          : "Run the call exactly as the crew's instructions give it.",
    ),
  );

/** The reply to one ask, with the gate's reason for a rejection, which the model reads. */
export interface OpenCodePermissionReply {
  readonly reply: "once" | "reject";
  readonly message?: string;
}

/** `once` when every call passes the gate, else `reject` with why. Never `always`. */
export const decideOpenCodePermission = (
  profile: ThreadToolProfile,
  ask: OpenCodePermissionAsk,
  call: OpenCodeToolInput | undefined,
  cwd: string,
  toolsServer: string | undefined,
): Effect.Effect<OpenCodePermissionReply> =>
  Effect.gen(function* () {
    const calls = openCodeGateCalls(ask, call, cwd, toolsServer);
    if (calls === undefined || calls.length === 0) {
      return { reply: "reject", message: `${ask.action} is not available to a crewmate.` };
    }
    for (const gateCall of calls) {
      const refusal = yield* refusalOf(profile, gateCall, ask.source?.id ?? ask.id);
      if (refusal !== undefined) return { reply: "reject", message: refusal };
    }
    return { reply: "once" };
  });

/** What a profiled thread's session starts with on OpenCode. */
export interface OpenCodeThreadSetup {
  readonly permission: typeof PROFILED_PERMISSION_RULES;
  /** The MCP server to add to the session's OpenCode, when the profile has tools. */
  readonly mcp:
    | {
        readonly name: string;
        readonly config: {
          readonly type: "local";
          readonly command: Array<string>;
          readonly environment: Record<string, string>;
          readonly codemode: false;
        };
      }
    | undefined;
  readonly decidePermission: (
    ask: OpenCodePermissionAsk,
    call: OpenCodeToolInput | undefined,
  ) => Effect.Effect<OpenCodePermissionReply>;
}

/**
 * Read once, when the adapter is built. Optional on purpose, so neither the
 * driver's requirements nor its tests' change.
 */
export const readOpenCodeThreadPolicies: Effect.Effect<
  Option.Option<InstallSlot<ThreadToolPolicy>>
> = Effect.serviceOption(ThreadToolPolicyRegistry);

type ThreadRef = Parameters<ThreadToolPolicy["profileFor"]>[0];

/**
 * A session's setup, in the session's scope; `undefined` for a thread with no
 * profile, which runs as it would without this file.
 */
export const openCodeThreadSetup = (
  policies: Option.Option<InstallSlot<ThreadToolPolicy>>,
  thread: ThreadRef & { readonly cwd: string },
): Effect.Effect<OpenCodeThreadSetup | undefined, never, Scope.Scope> =>
  Effect.gen(function* () {
    const profile = yield* threadProfileFor(policies, thread);
    if (profile === undefined) return undefined;
    const mcp = yield* servedMcp(thread.threadId, profile.tools);
    return {
      permission: PROFILED_PERMISSION_RULES,
      mcp,
      decidePermission: (ask, call) =>
        decideOpenCodePermission(profile, ask, call, thread.cwd, mcp?.name),
    };
  });

/** Tools served for one thread's session, as the MCP server its OpenCode adds; none without tools. */
const servedMcp = (
  threadId: string,
  tools: ReadonlyArray<ThreadTool>,
): Effect.Effect<OpenCodeThreadSetup["mcp"], never, Scope.Scope> =>
  Effect.gen(function* () {
    if (tools.length === 0) return undefined;
    const name = threadToolsServerName(threadId);
    const served = yield* serveThreadTools(name, tools);
    return {
      name,
      config: {
        type: "local" as const,
        command: [served.command, ...served.args],
        environment: Object.fromEntries(
          served.env.map((variable) => [variable.name, variable.value]),
        ),
        // Called as its own tools, never from inside a code-mode script: a crew answer is read
        // from the call of its tool.
        codemode: false as const,
      },
    };
  });

/**
 * The MCP server a session adds, in its scope: a profiled thread's own, or the policy's tools for
 * a thread with none, asked under the person's own rules.
 */
export const openCodeThreadToolsMcp = (
  setup: OpenCodeThreadSetup | undefined,
  policies: Option.Option<InstallSlot<ThreadToolPolicy>>,
  thread: ThreadRef,
): Effect.Effect<OpenCodeThreadSetup["mcp"], never, Scope.Scope> =>
  setup !== undefined
    ? Effect.succeed(setup.mcp)
    : Effect.flatMap(threadToolsFor(policies, thread), (tools) =>
        servedMcp(thread.threadId, tools),
      );

/**
 * A prompt's profile, asked again at every turn: the text to add to the
 * prompt's `system`, and the model selection to run it with.
 */
export const openCodeTurnProfile = (
  policies: Option.Option<InstallSlot<ThreadToolPolicy>>,
  thread: ThreadRef,
  selection: ModelSelection | undefined,
): Effect.Effect<{
  /** A crewmate's thread: it takes no persona. */
  readonly profiled: boolean;
  readonly instructions: string | undefined;
  readonly modelSelection: ModelSelection | undefined;
}> =>
  Effect.map(threadProfileFor(policies, thread), (profile) => ({
    profiled: profile !== undefined,
    instructions:
      profile === undefined
        ? undefined
        : [profile.sessionContext, profile.exactCallsContext].filter(Boolean).join("\n\n"),
    modelSelection: profileModelSelection(
      profile,
      thread.instanceId,
      selection,
      OPENCODE_EFFORT_OPTION,
    ),
  }));
