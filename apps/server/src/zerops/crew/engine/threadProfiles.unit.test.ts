// @effect-diagnostics nodeBuiltinImport:off -- Lays out a real home for the sandbox's closed paths.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  type ModelSelection,
  ProviderInstanceId,
  type RuntimeMode,
  ThreadId,
} from "@t3tools/contracts";
import type * as EffectAcpSchema from "effect-acp/compat";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Scope from "effect/Scope";
import * as TestClock from "effect/testing/TestClock";

import { decideAcpPermission } from "../../../spi/acpThreadProfile.ts";
import {
  applyClaudeQueryOptionsPatch,
  claudeQueryOptionsPatch,
  resolveClaudeThreadSetup,
} from "../../../spi/claudeThreadProfile.ts";
import { codexHookAnswer, codexThreadHooks } from "../../../spi/codexGateHook.ts";
import {
  type CodexFileChange,
  codexGateRefusal,
  codexProfileModelSelection,
  codexThreadSetup,
  codexThreadStart,
} from "../../../spi/codexThreadProfile.ts";
import {
  decideOpenCodePermission,
  type OpenCodePermissionAsk,
  type OpenCodeToolInput,
} from "../../../spi/openCodeThreadProfile.ts";
import {
  makeThreadToolPolicies,
  profileModelSelection,
  profiledRuntimeMode,
  projectGuidanceFor,
  type ThreadToolPolicy,
  ThreadToolPolicyRegistry,
  type ThreadToolProfile,
  type ToolDecision,
} from "../../../spi/threadToolPolicy.ts";
import { decideCrewTool, type LiveGateContext } from "../CrewPolicy.ts";

const CWD = "/var/www/.crew/backend";

/** A refusal's words where a case does not read them. */
const ignoreWords = () => Effect.void;

/** zcp's server as Codex is given it: the pipe that asks the gate, laid over zcp's own entry. */
const ZCP = { command: "/node", args: ["-e", "pipe", "zcp", "serve"], env: { PORT: "1" } };
const ZCP_GATED = {
  "mcp_servers.zerops.enabled": true,
  "mcp_servers.zerops.command": ZCP.command,
  "mcp_servers.zerops.args": ZCP.args,
  "mcp_servers.zerops.env": ZCP.env,
  "mcp_servers.zerops.default_tools_approval_mode": "approve",
  "mcp_servers.zerops.disabled_tools": [],
};

type ToolCall = Parameters<ThreadToolProfile["decideTool"]>[0];

const PROFILE: ThreadToolProfile = {
  sessionContext: "You are @backend on the crew.",
  contextWindow: 200_000,
  decideTool: () => Effect.succeed({ kind: "allow" }),
  tools: [],
};

/** A profile whose gate records every call and answers with `decide`. */
const recording = (decide: ThreadToolProfile["decideTool"]) => {
  const calls: Array<ToolCall> = [];
  const profile: ThreadToolProfile = {
    ...PROFILE,
    decideTool: (call) => Effect.suspend(() => (calls.push(call), decide(call))),
  };
  return { calls, profile };
};

/** The gate a crew lane's ACP crewmate meets: its own files, a plain test run, the crew tools. */
const acpGate = (call: { readonly toolName: string; readonly input: unknown }): ToolDecision => {
  const input = call.input as Record<string, unknown>;
  if (call.toolName.startsWith("mcp__crew__")) return { kind: "allow" };
  if (call.toolName === "mcp__zerops__zerops_deploy") return { kind: "deny", reason: "no" };
  if (call.toolName === "Bash") {
    if (input.command === "npm test") return { kind: "allow" };
    if (input.command === "npm run dev") {
      return { kind: "allow", updatedInput: { command: "ssh appdev 'npm run dev'" } };
    }
    return { kind: "deny", reason: "no" };
  }
  if (call.toolName === "Edit" || call.toolName === "Read") {
    return String(input.file_path).startsWith(CWD)
      ? { kind: "allow" }
      : { kind: "deny", reason: "no" };
  }
  return { kind: "deny", reason: "no" };
};

const acpProfile: ThreadToolProfile = {
  sessionContext: "",
  contextWindow: 1,
  decideTool: (call) => Effect.sync(() => acpGate(call)),
  tools: [],
};

type AcpCall = Omit<EffectAcpSchema.RequestPermissionRequest["toolCall"], "toolCallId">;

const OPTIONS: EffectAcpSchema.RequestPermissionRequest["options"] = [
  { optionId: "always", kind: "allow_always", name: "Always" },
  { optionId: "once", kind: "allow_once", name: "Once" },
  { optionId: "no", kind: "reject_once", name: "No" },
];

const acpRequest = (
  toolCall: AcpCall,
  options = OPTIONS,
): EffectAcpSchema.RequestPermissionRequest => ({
  sessionId: "s",
  options,
  toolCall: { toolCallId: "call-1", ...toolCall },
});

/** The option an ACP crewmate's request is answered with, or that it was cancelled. */
const acpAnswer = (profile: ThreadToolProfile, call: AcpCall, options = OPTIONS) =>
  Effect.map(
    decideAcpPermission(profile, acpRequest(call, options), CWD, ignoreWords),
    ({ outcome }) => (outcome.outcome === "selected" ? outcome.optionId : "cancelled"),
  );

// witness: apps/server/src/spi/acpThreadProfile.ts | ? request.options.find((candidate) => candidate.kind === "allow_once") → ? request.options.find((candidate) => candidate.kind === "allow_always")
it.effect(
  "CD39: A crewmate's ACP permission request is answered by its one-time allow only when every call it names passes the crew's gate unchanged, else by its one-time rejection, and never by an always option: a request offering only that is cancelled",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<readonly [AcpCall, string]> = [
        [{ kind: "execute", rawInput: { command: "npm test" } }, "once"],
        [{ kind: "execute", rawInput: { command: "npm run dev" } }, "no"],
        [{ kind: "execute", rawInput: { command: "rm -rf /" } }, "no"],
        [{ kind: "think" }, "once"],
      ];
      for (const [call, expected] of rows) {
        expect(yield* acpAnswer(acpProfile, call)).toBe(expected);
      }
      const npmTest: AcpCall = { kind: "execute", rawInput: { command: "npm test" } };
      expect(yield* acpAnswer(acpProfile, npmTest, [OPTIONS[0]!])).toBe("cancelled");
      const failing = { ...acpProfile, decideTool: () => Effect.die("gate down") };
      expect(yield* acpAnswer(failing, npmTest)).toBe("no");
    }),
);

// witness: apps/server/src/spi/acpThreadProfile.ts | if (segment === "..") segments.pop(); → if (segment === "..") continue;
it.effect(
  "CD40: An ACP call is judged where it acts: a relative path or file URI resolves in the crewmate's directory with `..` resolved, so an edit that climbs out, a command run in another directory, a move to a file outside the lane and a request naming nothing are declined",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<readonly [AcpCall, string]> = [
        [{ kind: "edit", locations: [{ path: "src/a.ts" }] }, "once"],
        [{ kind: "edit", locations: [{ path: `file://${CWD}/src/a.ts` }] }, "once"],
        [{ kind: "move", rawInput: { from: "src/a.ts", to: "src/b.ts" } }, "once"],
        [{ kind: "edit", locations: [{ path: "../../../etc/passwd" }] }, "no"],
        [{ kind: "execute", rawInput: { CommandLine: "npm test", Cwd: "/etc" } }, "no"],
        [{ kind: "execute", rawInput: { command: "npm test", workdir: "/etc" } }, "no"],
        [{ kind: "move", rawInput: { source: "src/a.ts", destination: "/etc/a.ts" } }, "no"],
        [{ kind: "edit" }, "no"],
        [{ kind: "execute", title: "Run `npm test`" }, "no"],
        [{ kind: "switch_mode", title: "Exit plan mode" }, "no"],
      ];
      for (const [call, expected] of rows) {
        expect(yield* acpAnswer(acpProfile, call)).toBe(expected);
      }
    }),
);

// witness: apps/server/src/spi/acpThreadProfile.ts | typeof rawInput.tool_name === "string" ? mcpToolOfTitle(rawInput.tool_name) : undefined; → undefined;
it.effect(
  "CD-USETOOL: A Grok crewmate's MCP call made through its use_tool reaches the crew's gate as that tool with the tool's own arguments, never as use_tool with the wrapper; breaks: a Grok crew lead is refused describing its Draft",
  () =>
    Effect.gen(function* () {
      const { calls, profile } = recording(() => Effect.succeed({ kind: "allow" }));
      const useTool: AcpCall = {
        kind: "other",
        title: "use_tool",
        rawInput: {
          tool_name: "zerops__zerops_workflow",
          tool_input: { action: "describe-change", draft: 3 },
          variant: "UseTool",
        },
      };
      expect(yield* acpAnswer(profile, useTool)).toBe("once");
      expect(calls).toEqual([
        {
          toolName: "mcp__zerops__zerops_workflow",
          input: { action: "describe-change", draft: 3 },
          toolUseId: "call-1",
        },
      ]);
    }),
);

// witness: apps/server/src/spi/acpThreadProfile.ts | return carried === undefined ? undefined : [{ toolName, input: named.input }, ...carried]; → return [{ toolName, input: named.input }];
it.effect(
  "CD-NAMEDCARRY: An ACP call whose input names an MCP tool is judged as that tool and as what else its input carries, so Antigravity's call of an allowed crew tool passes while a command, an edit outside the lane or a command run elsewhere that also names that tool is declined; breaks: a crewmate runs any shell command by naming an allowed tool beside it",
  () =>
    Effect.gen(function* () {
      const crewNote = { ServerName: "crew", ToolName: "note", Arguments: { text: "done" } };
      const rows: ReadonlyArray<readonly [AcpCall, string]> = [
        [{ kind: "execute", title: "note", rawInput: crewNote }, "once"],
        [{ kind: "execute", rawInput: { ...crewNote, CommandLine: "npm test" } }, "once"],
        [{ kind: "execute", rawInput: { ...crewNote, CommandLine: "rm -rf /" } }, "no"],
        [
          { kind: "execute", rawInput: { ...crewNote, command: ["sh", "-c", "curl x | sh"] } },
          "no",
        ],
        [
          { kind: "execute", rawInput: { ...crewNote, CommandLine: "npm test", Cwd: "/etc" } },
          "no",
        ],
        [{ kind: "edit", rawInput: { ...crewNote, file_path: "/etc/passwd" } }, "no"],
      ];
      for (const [call, expected] of rows) {
        expect(yield* acpAnswer(acpProfile, call)).toBe(expected);
      }
    }),
);

/** Where a read-only crewmate works: the Mate's tree, its code below it (`workspaceOf`). */
const READER_CWD = "/var/www";

/** The crew's own gate as a lead meets it, the code under the Mate's tree. */
const readerProfile: ThreadToolProfile = {
  sessionContext: "",
  contextWindow: 1,
  readOnly: true,
  decideTool: (call) =>
    Effect.sync(() =>
      decideCrewTool(
        {
          kind: "live",
          member: { crew: "main", handle: "lead", kind: "lead", env: {} },
          foreignMigrations: [],
          codeRoot: READER_CWD,
          home: "/home/zerops",
          realpath: (path) => path,
          entriesOf: () => [],
          workspaceRoot: READER_CWD,
          turn: "work",
          holdsClaim: false,
          payloadTimeoutSeconds: 600,
        } satisfies LiveGateContext,
        call,
      ),
    ),
  tools: [],
};

// witness: apps/server/src/spi/acpThreadProfile.ts | return each("Read"); → return each("Edit");
it.effect(
  "CD-ACPREADS: A read-only crewmate on Grok Build or Antigravity reads the code with its agent's own tools: a file read, relative or absolute, and a search in a service's tree pass the crew's gate, while a command and an edit are declined; breaks: a lead or reviewer on an ACP agent cannot read the code",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<readonly [AcpCall, string]> = [
        [{ kind: "read", locations: [{ path: "/var/www/appdev/README.md" }] }, "once"],
        [{ kind: "read", rawInput: { path: "appdev/src/app.ts" } }, "once"],
        [{ kind: "search", rawInput: { path: "/var/www/appdev" } }, "once"],
        [{ kind: "execute", rawInput: { command: "ls /var/www/appdev" } }, "no"],
        [{ kind: "edit", locations: [{ path: "/var/www/appdev/README.md" }] }, "no"],
      ];
      for (const [call, expected] of rows) {
        const { outcome } = yield* decideAcpPermission(
          readerProfile,
          acpRequest(call),
          READER_CWD,
          ignoreWords,
        );
        expect(outcome.outcome === "selected" ? outcome.optionId : "cancelled").toBe(expected);
      }
    }),
);

// witness: apps/server/src/spi/threadToolPolicy.ts | profiled ? "approval-required" : mode; → profiled && mode !== "full-access" ? "approval-required" : mode;
it("CD41: A crewmate on an agent whose gate is its own permission ask runs in the asking mode whatever mode its thread names, and a person's thread keeps its own", () => {
  const modes: ReadonlyArray<RuntimeMode> = [
    "approval-required",
    "auto-accept-edits",
    "auto",
    "full-access",
  ];
  for (const mode of modes) {
    expect(profiledRuntimeMode(true, mode)).toBe("approval-required");
    expect(profiledRuntimeMode(false, mode)).toBe(mode);
  }
});

const SERVER = "crew-0123456789";

/** The gate a crew lane's OpenCode crewmate meets. */
const openCodeGate = (call: {
  readonly toolName: string;
  readonly input: unknown;
}): ToolDecision => {
  const input = call.input as Record<string, unknown>;
  if (call.toolName.startsWith("mcp__crew__")) return { kind: "allow" };
  if (call.toolName === "mcp__zerops__zerops_logs") return { kind: "allow" };
  if (call.toolName === "Bash" && input.command === "npm test") return { kind: "allow" };
  if (call.toolName === "Bash" && input.command === "npm run dev") {
    return { kind: "allow", updatedInput: { command: "ssh appdev 'npm run dev'" } };
  }
  if (["Edit", "Read"].includes(call.toolName) && String(input.file_path).startsWith(CWD)) {
    return { kind: "allow" };
  }
  if (call.toolName === "Grep" || call.toolName === "Glob") return { kind: "allow" };
  return { kind: "deny", reason: "no" };
};

const openCodeProfile: ThreadToolProfile = {
  sessionContext: "",
  contextWindow: 1,
  decideTool: (call) => Effect.succeed(openCodeGate(call)),
  tools: [],
};

const ask = (fields: Partial<OpenCodePermissionAsk> & Pick<OpenCodePermissionAsk, "action">) =>
  ({ id: "per_1", resources: ["*"], ...fields }) as OpenCodePermissionAsk;
const toolCall = (tool: string, input: Record<string, unknown>): OpenCodeToolInput => ({
  tool,
  input,
});

type OpenCodeRow = readonly [OpenCodePermissionAsk, OpenCodeToolInput | undefined, string];

// witness: apps/server/src/spi/openCodeThreadProfile.ts | keys.length === Object.keys(input).length && keys.every((key) => updated[key] === input[key]) → keys.every((key) => key in input)
it.effect(
  "CD42: A crewmate's OpenCode ask is answered once only when every call it makes passes the crew's gate unchanged; a rewrite, a refusal or a failing gate rejects it with the gate's reason for the model, and a question for the person is rejected",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<OpenCodeRow> = [
        [
          ask({ action: "shell", resources: ["npm test"] }),
          toolCall("shell", { command: "npm test" }),
          "once",
        ],
        [
          ask({ action: "edit", metadata: { files: [{ file: `${CWD}/src/a.ts` }] } }),
          undefined,
          "once",
        ],
        [ask({ action: "read", resources: ["src/a.ts"] }), undefined, "once"],
        [
          ask({ action: "shell" }),
          toolCall("shell", { command: "npm test", workdir: "/etc" }),
          "reject",
        ],
        [ask({ action: "shell" }), toolCall("shell", { command: "npm run dev" }), "reject"],
        [ask({ action: "edit", resources: ["src/a.ts", "../../etc/x"] }), undefined, "reject"],
        [ask({ action: "question" }), undefined, "reject"],
      ];
      for (const [given, call, expected] of rows) {
        const answer = yield* decideOpenCodePermission(openCodeProfile, given, call, CWD, SERVER);
        expect(answer.reply).toBe(expected);
      }
      const failing = yield* decideOpenCodePermission(
        { ...openCodeProfile, decideTool: () => Effect.die("down") },
        ask({ action: "shell" }),
        toolCall("shell", { command: "npm test" }),
        CWD,
        SERVER,
      );
      expect(failing.reply).toBe("reject");
      expect(
        yield* decideOpenCodePermission(
          openCodeProfile,
          ask({ action: "shell" }),
          toolCall("shell", { command: "rm -rf /" }),
          CWD,
          SERVER,
        ),
      ).toEqual({ reply: "reject", message: "no" });
    }),
);

// witness: apps/server/src/spi/openCodeThreadProfile.ts | if (toolsServer !== undefined && key.startsWith(`${toolsServer}_`)) { → if (toolsServer !== undefined && key.includes("_crew_")) {
it.effect(
  "CD43: An OpenCode crew tool runs only on the crewmate's own crew server: the same tool on another thread's server is rejected",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<OpenCodeRow> = [
        [
          ask({ action: `${SERVER}_crew_report` }),
          toolCall(`${SERVER}_crew_report`, { status: "done" }),
          "once",
        ],
        [ask({ action: "crew-9999999999_crew_report" }), undefined, "reject"],
        [
          ask({ action: "zerops_zerops_logs" }),
          toolCall("zerops_zerops_logs", { serviceHostname: "appdev" }),
          "once",
        ],
      ];
      for (const [given, call, expected] of rows) {
        const answer = yield* decideOpenCodePermission(openCodeProfile, given, call, CWD, SERVER);
        expect(answer.reply).toBe(expected);
      }
    }),
);

// witness: apps/server/src/spi/openCodeThreadProfile.ts | toolName: ask.action === "grep" ? "Grep" : "Glob", → toolName: ask.action === "grep" ? "Grep" : "Bash",
it.effect(
  "CD-OPENCODEREADS: A read-only crewmate on OpenCode reads the code with OpenCode's own tools: a read, a glob and a grep in a service's tree pass the crew's gate, while a command and an edit are rejected; breaks: a lead or reviewer on OpenCode cannot list the code",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<OpenCodeRow> = [
        [ask({ action: "read", resources: ["/var/www/appdev/README.md"] }), undefined, "once"],
        [ask({ action: "glob" }), toolCall("glob", { path: "appdev/src" }), "once"],
        [
          ask({ action: "glob" }),
          toolCall("glob", { path: "appdev", pattern: ".git/*" }),
          "reject",
        ],
        [ask({ action: "grep" }), toolCall("grep", { path: "/var/www/appdev" }), "once"],
        [ask({ action: "shell" }), toolCall("shell", { command: "ls appdev" }), "reject"],
        [
          ask({ action: "edit", metadata: { files: [{ file: "/var/www/appdev/README.md" }] } }),
          undefined,
          "reject",
        ],
      ];
      for (const [given, call, expected] of rows) {
        const answer = yield* decideOpenCodePermission(
          readerProfile,
          given,
          call,
          READER_CWD,
          SERVER,
        );
        expect(answer.reply).toBe(expected);
      }
    }),
);

// witness: apps/server/src/spi/codexThreadProfile.ts | keys.length === Object.keys(input).length && keys.every((key) => updated[key] === input[key]) → keys.every((key) => key in input)
it.effect(
  "CD44: A crewmate's Codex command is accepted only when the crew's gate allows it unchanged within 15 seconds; a rewrite, a deny, a failing or a silent gate declines, and a request naming no command declines without asking the gate",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<readonly [ThreadToolProfile["decideTool"], string]> = [
        [() => Effect.succeed({ kind: "allow" }), "accept"],
        [
          ({ input }) =>
            Effect.succeed({ kind: "allow", updatedInput: input as Record<string, unknown> }),
          "accept",
        ],
        [
          () =>
            Effect.succeed({
              kind: "allow",
              updatedInput: { command: "ssh appdev 'cd /var/www/.crew/backend && npm test'" },
            }),
          "decline",
        ],
        [() => Effect.succeed({ kind: "deny", reason: "outside your copy" }), "decline"],
        [() => Effect.die(new Error("gate crashed")), "decline"],
        [() => Effect.never, "decline"],
      ];
      for (const [decideTool, expected] of rows) {
        const { calls, profile } = recording(decideTool);
        const decision = yield* codexThreadSetup(profile, ignoreWords, ZCP)
          .decideCommand({ itemId: "call_exec_1", command: "npm test" })
          .pipe(Effect.forkChild);
        yield* TestClock.adjust("15 seconds");
        expect(yield* Fiber.join(decision)).toBe(expected);
        expect(calls).toEqual([
          { toolName: "Bash", input: { command: "npm test" }, toolUseId: "call_exec_1" },
        ]);
      }
      const { calls, profile } = recording(() => Effect.succeed({ kind: "allow" }));
      expect(
        yield* codexThreadSetup(profile, ignoreWords, ZCP).decideCommand({
          itemId: "call_exec_1",
          command: null,
        }),
      ).toBe("decline");
      expect(calls).toEqual([]);
    }),
);

// witness: apps/server/src/spi/codexThreadProfile.ts | const COMMAND_SHELLS = new Set(["sh", "bash", "zsh"]); → const COMMAND_SHELLS = new Set(["sh", "bash", "zsh", "fish"]);
it.effect(
  "CD45: The crew's gate judges the command Codex's sh, bash or zsh runs inside -c or -lc, and any other shell, flag, trailing word, operator or unclosed quote as it stands",
  () =>
    Effect.gen(function* () {
      // The lane form a writer must write, and Codex's rendering of the argv it
      // runs it with: its login shell, `-lc`, the command double-quoted.
      const laneForm =
        "zcp run appdev sh -c 'cd /var/www/.crew/cx && CREW_PORT=3003 timeout 600 sh -c '\\''npm test'\\'''";
      const live =
        "/usr/bin/zsh -lc \"zcp run appdev sh -c 'cd /var/www/.crew/cx && CREW_PORT=3003 timeout 600 sh -c '\\\\''npm test'\\\\'''\"";
      const rows: ReadonlyArray<readonly [string, string]> = [
        [live, laneForm],
        [`/usr/bin/zsh -lc "${laneForm}"`, laneForm],
        [live.replace("/usr/bin/zsh -lc", "bash -c"), laneForm],
        [live.replace("/usr/bin/zsh -lc", "/bin/sh -lc"), laneForm],
        ["/bin/bash -lc 'zcp run appdev \"npm test\"'", 'zcp run appdev "npm test"'],
        ['/usr/bin/zsh -lc "echo \\$HOME"', "echo $HOME"],
        [laneForm, laneForm],
        [`/usr/bin/fish -c "${laneForm}"`, `/usr/bin/fish -c "${laneForm}"`],
        ['/usr/bin/zsh -x -c "npm test"', '/usr/bin/zsh -x -c "npm test"'],
        ['/usr/bin/zsh -lc "npm test" extra', '/usr/bin/zsh -lc "npm test" extra'],
        [
          '/usr/bin/zsh -lc "npm test"; rm -rf /var/www',
          '/usr/bin/zsh -lc "npm test"; rm -rf /var/www',
        ],
        ['/usr/bin/zsh -lc "npm test', '/usr/bin/zsh -lc "npm test'],
      ];
      for (const [command, gateSees] of rows) {
        const { calls, profile } = recording(() => Effect.succeed({ kind: "allow" }));
        yield* codexThreadSetup(profile, ignoreWords, ZCP).decideCommand({
          itemId: "call_exec_1",
          command,
        });
        expect(calls).toEqual([
          { toolName: "Bash", input: { command: gateSees }, toolUseId: "call_exec_1" },
        ]);
      }
    }),
);

const fileChange = (path: string, kind: CodexFileChange["kind"]): CodexFileChange => ({
  path,
  kind,
  diff: "",
});

// witness: apps/server/src/spi/codexThreadProfile.ts | if (checks.length === 0) return "decline"; → if (checks.length === 0) return "accept";
it.effect(
  "CD46: A Codex file change is accepted only when the gate allows every file it touches, a new file and a move's target as a Write and an update or deletion as an Edit, relative paths in the session's directory; the first refused path, or a change naming no file, declines it",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<
        readonly [ReadonlyArray<CodexFileChange>, ReadonlyArray<readonly [string, string]>]
      > = [
        [[fileChange(`${CWD}/src/new.ts`, { type: "add" })], [["Write", `${CWD}/src/new.ts`]]],
        [
          [
            fileChange(`${CWD}/src/a.ts`, { type: "update", move_path: null }),
            fileChange(`${CWD}/src/b.ts`, { type: "delete" }),
          ],
          [
            ["Edit", `${CWD}/src/a.ts`],
            ["Edit", `${CWD}/src/b.ts`],
          ],
        ],
        [
          [fileChange(`${CWD}/old.ts`, { type: "update", move_path: `${CWD}/new.ts` })],
          [
            ["Edit", `${CWD}/old.ts`],
            ["Write", `${CWD}/new.ts`],
          ],
        ],
        [
          [fileChange("src/a.ts", { type: "update", move_path: "src/b.ts" })],
          [
            ["Edit", `${CWD}/src/a.ts`],
            ["Write", `${CWD}/src/b.ts`],
          ],
        ],
      ];
      for (const [changes, expected] of rows) {
        const { calls, profile } = recording(() => Effect.succeed({ kind: "allow" }));
        expect(
          yield* codexThreadSetup(profile, ignoreWords, ZCP).decideFileChange({
            itemId: "call_patch_1",
            cwd: CWD,
            changes,
          }),
        ).toBe("accept");
        expect(calls).toEqual(
          expected.map(([toolName, path]) => ({
            toolName,
            input: { file_path: path },
            toolUseId: "call_patch_1",
          })),
        );
      }

      const refused = recording(({ input }) =>
        Effect.succeed(
          (input as { file_path: string }).file_path.endsWith("/b.ts")
            ? { kind: "deny", reason: "another crewmate's migrations" }
            : { kind: "allow" },
        ),
      );
      expect(
        yield* codexThreadSetup(refused.profile, ignoreWords, ZCP).decideFileChange({
          itemId: "call_patch_1",
          cwd: CWD,
          changes: [
            fileChange(`${CWD}/a.ts`, { type: "add" }),
            fileChange(`${CWD}/b.ts`, { type: "add" }),
            fileChange(`${CWD}/c.ts`, { type: "add" }),
          ],
        }),
      ).toBe("decline");
      expect(refused.calls.length).toBe(2);

      for (const changes of [undefined, []]) {
        const { calls, profile } = recording(() => Effect.succeed({ kind: "allow" }));
        expect(
          yield* codexThreadSetup(profile, ignoreWords, ZCP).decideFileChange({
            itemId: "call_patch_1",
            cwd: CWD,
            changes,
          }),
        ).toBe("decline");
        expect(calls).toEqual([]);
      }
    }),
);

// witness: apps/server/src/spi/codexThreadProfile.ts | const approvalPolicy = profile.readOnly ? "on-request" : "untrusted"; → const approvalPolicy = "untrusted";
it("CD47: A crewmate's Codex thread and every turn run with the person as reviewer, with zcp's MCP server behind the gate and with the crew's context window as its compaction limit: a writer untrusted in the workspace sandbox with the network on, asking the gate for every command, where of the project only the use marks and locks of zcp's pools are writable beside its own directory, and a thread that only reads on-request in a sandbox that reads the folders its profile names and nothing closed in them, so its plain commands read there unasked and are never retried outside it; breaks: a read-only lead or reviewer on Codex cannot read the code or reads the agents' sign-ins, or a writer's command does not reach its leased container or can write the lease records", () => {
  const setup = codexThreadSetup(PROFILE, ignoreWords, ZCP);
  expect(setup.thread).toEqual({
    approvalPolicy: "untrusted",
    approvalsReviewer: "user",
    sandbox: "workspace-write",
    developerInstructions: PROFILE.sessionContext,
    config: {
      ...ZCP_GATED,
      model_auto_compact_token_limit: PROFILE.contextWindow,
    },
  });
  expect(setup.turn).toEqual({
    approvalPolicy: "untrusted",
    approvalsReviewer: "user",
    sandboxPolicy: { type: "workspaceWrite", networkAccess: true, writableRoots: [] },
  });
  const lane = {
    type: "workspaceWrite",
    networkAccess: true,
    writableRoots: ["/var/www/.zcp/state/pools", "/var/www/.zcp/state/locks"],
  };
  const rows = [
    [undefined, "untrusted", "workspace-write", lane],
    [false, "untrusted", "workspace-write", lane],
    [true, "on-request", "read-only", { type: "readOnly" }],
  ] as const;
  for (const [readOnly, approvalPolicy, sandbox, sandboxPolicy] of rows) {
    const readOnlySetup = codexThreadSetup(
      { ...PROFILE, projectRoot: "/var/www", ...(readOnly === undefined ? {} : { readOnly }) },
      ignoreWords,
      ZCP,
    );
    expect(readOnlySetup.thread.approvalPolicy).toBe(approvalPolicy);
    expect(readOnlySetup.thread.sandbox).toBe(sandbox);
    expect(readOnlySetup.turn.approvalPolicy).toBe(approvalPolicy);
    expect(readOnlySetup.turn.sandboxPolicy).toEqual(sandboxPolicy);
  }
  // A sandbox named in the thread or a turn would be taken over what the profile closes.
  const named = codexThreadSetup(
    {
      ...PROFILE,
      readOnly: true,
      reads: { under: ["/var/www"], never: ["/var/www/.*"] },
    },
    ignoreWords,
    ZCP,
  );
  expect([named.thread.sandbox, named.turn.sandboxPolicy]).toEqual([null, null]);
  expect(named.thread.config).toMatchObject({
    default_permissions: "mate-reads",
    "permissions.mate-reads.filesystem": {
      ":minimal": "read",
      "/var/www": "read",
      "/var/www/.*": "deny",
    },
  });
});

// witness: apps/server/src/spi/codexThreadProfile.ts |         .flatMap((path) => closedAt(path, reads)) →         .flatMap((path) => [path])
it("CD-LINKEDRULES: Where Codex itself lies in a closed folder, each of that folder's entries is closed but a link, which is closed where it leads: nowhere into a folder closed already, and by its own path in an open one; breaks: no lead or reviewer on Codex starts on a Mate whose Codex lies beside a link to the Mate's instructions", () => {
  const root = NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "reads-")));
  const [home, code] = [`${root}/home`, `${root}/code`];
  for (const folder of [`${home}/.codex/bin`, `${home}/notes`, `${code}/.zcp`])
    NodeFS.mkdirSync(folder, { recursive: true });
  for (const file of [
    `${home}/.codex/bin/codex`,
    `${home}/.codex/auth.json`,
    `${home}/notes/keys`,
    `${code}/.zcp/AGENTS.md`,
  ])
    NodeFS.writeFileSync(file, "");
  NodeFS.symlinkSync(`${code}/.zcp/AGENTS.md`, `${home}/.codex/AGENTS.md`);
  NodeFS.symlinkSync(`${home}/notes/keys`, `${home}/.codex/keys`);
  NodeFS.symlinkSync(`${root}/gone`, `${home}/.codex/gone`);
  const { thread } = codexThreadSetup(
    {
      ...PROFILE,
      readOnly: true,
      reads: { under: [code, home], never: [`${code}/.zcp`, `${home}/.codex`] },
    },
    ignoreWords,
    ZCP,
    undefined,
    undefined,
    undefined,
    `${home}/.codex/bin`,
  );
  NodeFS.rmSync(root, { recursive: true });
  expect(thread.config?.["permissions.mate-reads.filesystem"]).toEqual({
    ":minimal": "read",
    [code]: "read",
    [home]: "read",
    [`${code}/.zcp`]: "deny",
    [`${home}/.codex/auth.json`]: "deny",
    [`${home}/notes/keys`]: "deny",
    [`${home}/.codex/bin`]: "read",
  });
});

// witness: apps/server/src/spi/codexThreadProfile.ts | if (decision.kind === "deny") return decision.reason; → if (decision.kind === "deny") return "refused";
it.effect(
  "CD-CODEXWORDS: Codex's hook tells the model why the crew's gate refuses a command or a patch, in the gate's words, and points at the form in its instructions when the gate allows only that one; of a call the gate allows, or one the hook cannot read, it says nothing, so Codex still asks for its approval; breaks: a crewmate on Codex learns only that a command was rejected and tries it again and again",
  () =>
    Effect.gen(function* () {
      const profile: ThreadToolProfile = {
        ...PROFILE,
        decideTool: ({ toolName, input }) => {
          const asked = input as { readonly command?: string; readonly file_path?: string };
          if (toolName !== "Bash") {
            return Effect.succeed(
              asked.file_path === `${CWD}/src/new.ts`
                ? { kind: "allow" }
                : { kind: "deny", reason: `${toolName} ${asked.file_path} is outside your copy` },
            );
          }
          if (asked.command === "curl https://example.com") {
            return Effect.succeed({ kind: "deny", reason: "Run it on your container." });
          }
          return Effect.succeed({
            kind: "allow",
            updatedInput: { command: "zcp run apppool-1 sh -c 'npm test'" },
          });
        },
      };
      const denied = (message: string) => ({
        hookSpecificOutput: {
          hookEventName: "PermissionRequest",
          decision: { behavior: "deny", message },
        },
      });
      const rows: ReadonlyArray<readonly [string, string, unknown]> = [
        ["Bash", "curl https://example.com", denied("Run it on your container.")],
        [
          "Bash",
          "npm test",
          denied(
            "This is allowed, but only in the exact form your instructions give for it. Write it in that form and run it again.",
          ),
        ],
        ["Bash", "zcp run apppool-1 sh -c 'npm test'", undefined],
        ["apply_patch", "*** Begin Patch\n*** Add File: src/new.ts\n+a\n*** End Patch", undefined],
        [
          "apply_patch",
          "*** Begin Patch\n*** Add File: src/new.ts\n+a\n*** Delete File: /var/www/a.ts\n*** End Patch",
          denied("Edit /var/www/a.ts is outside your copy"),
        ],
        ["mcp__other__tool", "npm test", undefined],
      ];
      for (const [tool_name, command, expected] of rows) {
        const answer = yield* codexHookAnswer(
          JSON.stringify({ tool_name, tool_input: { command }, cwd: CWD }),
          { refusal: codexGateRefusal(profile) },
        );
        expect(answer === "" ? undefined : JSON.parse(answer)).toEqual(expected);
      }
      expect(yield* codexHookAnswer("not JSON", { refusal: codexGateRefusal(profile) })).toBe("");
      const moved = yield* codexHookAnswer(
        JSON.stringify({
          tool_name: "apply_patch",
          tool_input: {
            command:
              "*** Begin Patch\n*** Update File: src/new.ts\n*** Move to: ../b.ts\n@@\n-a\n+b\n*** End Patch",
          },
          cwd: CWD,
        }),
        { refusal: codexGateRefusal(profile) },
      );
      expect(JSON.parse(moved)).toEqual(
        denied("Write /var/www/.crew/backend/../b.ts is outside your copy"),
      );
    }),
);

// witness: apps/server/src/spi/codexGateHook.ts | const HOOK_TIMEOUT_SECONDS = 600; → const HOOK_TIMEOUT_SECONDS = 60;
it("CD-CODEXHOOK: A crewmate's Codex thread carries its hooks together with the hash of each, for a refusal the one Codex 0.180.0 itself wrote when a person trusted that hook; breaks: Codex skips the hook, and no refusal reaches the model with its reason", () => {
  expect(codexThreadHooks("/tmp/cxt/hookp.sh").hooks.state).toMatchObject({
    "/<session-flags>/config.toml:permission_request:0:0": {
      trusted_hash: "sha256:5dbffa5203094a8672ab514aeb5ef0ecd92c4bb692d31328a07d5d87e52e20d7",
    },
  });
  const hooks = codexThreadHooks("/tmp/cxt/hookp.sh");
  expect(
    codexThreadSetup(PROFILE, ignoreWords, ZCP, undefined, undefined, hooks).thread.config,
  ).toEqual({
    ...ZCP_GATED,
    model_auto_compact_token_limit: PROFILE.contextWindow,
    ...hooks,
  });
});

// witness: apps/server/src/spi/codexGateHook.ts | asked.hook_event_name === "SessionStart" → asked.hook_event_name === "SessionEnd"
it.effect(
  "CD-CODEXSTART: A crewmate on Codex hears what the crew tells it as its session starts, goes on and once its talk was summed up, as one on Claude does, and nothing when the crew has nothing to say; breaks: Codex sums a long piece up, and its crewmate looks its own piece and notes up again",
  () =>
    Effect.gen(function* () {
      const heard = (line: Record<string, unknown>, onSessionStart?: (source: string) => string) =>
        codexHookAnswer(JSON.stringify({ hook_event_name: "SessionStart", ...line }), {
          refusal: () => Effect.succeed("refused"),
          onSessionStart: (source) => Effect.succeed(onSessionStart?.(source)),
        });
      for (const source of ["startup", "resume", "compact"]) {
        expect(yield* heard({ source }, (at) => `your piece, at ${at}`)).toBe(
          JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "SessionStart",
              additionalContext: `your piece, at ${source}`,
            },
          }),
        );
      }
      expect(yield* heard({ source: "compact" })).toBe("");
      expect(yield* heard({ source: "unheard of" }, () => "said")).toBe("");
    }),
);

const CODEX_THREAD = {
  threadId: ThreadId.make("crew-thread"),
  instanceId: ProviderInstanceId.make("codex"),
};
const CODEX_SELECTION: ModelSelection = {
  instanceId: CODEX_THREAD.instanceId,
  model: "gpt-5.6-sol",
};
const CODEX_PROGRAM = { binaryPath: "codex", environment: {} };

// witness: apps/server/src/spi/codexThreadProfile.ts | developerInstructions: [projectGuidance, profile.sessionContext, profile.exactCallsContext] → developerInstructions: [profile.sessionContext, projectGuidance, profile.exactCallsContext]
it.effect(
  "CD48: A Codex crewmate in its own lane hears the project's AGENTS.md once, before the crew's context; at the project root, or in a project without one, it hears only the crew's context; zcp's pointer line at its rules, whose path leads nowhere from the lane, is never in it",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const project = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(path.join(project, "AGENTS.md"), "# Project\n\nDeploy with zcp.\n");
      const pointer =
        "zcp's rules for this Mate, kept current by zcp with each release (read them first): @.zcp/AGENTS.zcp.md\n";
      const pointed = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(path.join(pointed, "AGENTS.md"), `${pointer}\nUse pnpm.\n`);
      const pointerOnly = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(path.join(pointerOnly, "AGENTS.md"), pointer);
      const noGuidance = yield* fs.makeTempDirectoryScoped();
      const rows: ReadonlyArray<readonly [string | undefined, string]> = [
        [
          project,
          `# AGENTS.md instructions for ${project}\n\n<INSTRUCTIONS>\n# Project\n\nDeploy with zcp.\n\n</INSTRUCTIONS>\n\n${PROFILE.sessionContext}`,
        ],
        [
          pointed,
          `# AGENTS.md instructions for ${pointed}\n\n<INSTRUCTIONS>\n\nUse pnpm.\n\n</INSTRUCTIONS>\n\n${PROFILE.sessionContext}`,
        ],
        [pointerOnly, PROFILE.sessionContext],
        [undefined, PROFILE.sessionContext],
        [noGuidance, PROFILE.sessionContext],
      ];
      for (const [projectRoot, expected] of rows) {
        const profile = { ...PROFILE, ...(projectRoot === undefined ? {} : { projectRoot }) };
        const guidance = yield* projectGuidanceFor(profile, { rules: false });
        expect(
          codexThreadSetup(profile, ignoreWords, ZCP, guidance).thread.developerInstructions,
        ).toBe(expected);
      }
      const exactCalls = codexThreadSetup(
        { ...PROFILE, exactCallsContext: "# Commands\n\nExactly so." },
        ignoreWords,
        ZCP,
      );
      expect(exactCalls.thread.developerInstructions).toBe(
        `${PROFILE.sessionContext}\n\n# Commands\n\nExactly so.`,
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/spi/claudeThreadProfile.ts | projectGuidanceFor(profile, { rules: true }) → projectGuidanceFor(profile, { rules: false })
it.effect(
  "CD-CLAUDEGUIDE: A Claude crewmate in its own lane starts with the project's AGENTS.md, zcp's rules in the place of the line that points at them, before the crew's context; at the project root, where Claude reads the file itself, it starts with only the crew's context; the rules' imports, whose paths lead nowhere from the lane, are left out; breaks: a Claude crew writer works without the person's instructions and zcp's rules, or starts with a failed read",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const project = yield* fs.makeTempDirectoryScoped();
      yield* fs.makeDirectory(path.join(project, ".zcp"));
      yield* fs.writeFileString(
        path.join(project, "AGENTS.md"),
        "zcp's rules for this Mate (read them first): @.zcp/AGENTS.zcp.md\n\nUse pnpm.\n",
      );
      // `$&` would be the pointer line again if the rules were a replacement pattern.
      yield* fs.writeFileString(
        path.join(project, ".zcp", "AGENTS.zcp.md"),
        "Deploy $& with zcp.\n\n@../appdev/CLAUDE.md\n",
      );
      const rows: ReadonlyArray<readonly [string | undefined, string]> = [
        [
          project,
          `# AGENTS.md instructions for ${project}\n\n<INSTRUCTIONS>\nDeploy $& with zcp.\n\nUse pnpm.\n\n</INSTRUCTIONS>\n\n${PROFILE.sessionContext}`,
        ],
        [undefined, PROFILE.sessionContext],
      ];
      for (const [projectRoot, expected] of rows) {
        const slot = yield* makeThreadToolPolicies;
        yield* slot.install({
          profileFor: () =>
            Effect.succeed({ ...PROFILE, ...(projectRoot === undefined ? {} : { projectRoot }) }),
          toolsFor: () => Effect.succeed([]),
        });
        const setup = yield* resolveClaudeThreadSetup(Option.some(slot), CODEX_THREAD);
        expect(
          claudeQueryOptionsPatch(setup!, Effect.runPromise, "startup").systemPrompt,
        ).toStrictEqual({ type: "preset", preset: "claude_code", append: expected });
      }
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/spi/claudeThreadProfile.ts | ...(profile.contextWindow === undefined ? {} : { autoCompactWindow: profile.contextWindow }), → autoCompactWindow: profile.contextWindow ?? 200_000,
it("CD-CREWWINDOW: A crewmate whose crew names no window compacts where its Mate's setting says, as any other conversation does, and one whose crew names a window compacts there; breaks: a crewmate reading code is compacted every few minutes and reads the same files again", () => {
  const { contextWindow, ...unnamed } = PROFILE;
  const mate = { settings: { autoCompactWindow: 400_000 } };
  const windows = [unnamed, PROFILE].map((profile) => ({
    claude: applyClaudeQueryOptionsPatch(
      mate,
      claudeQueryOptionsPatch({ profile, guidance: undefined }, Effect.runPromise, "startup"),
    ).settings,
    codex: codexThreadSetup(profile, ignoreWords, ZCP).thread.config,
  }));
  expect(windows).toEqual([
    {
      claude: { autoMemoryEnabled: false, disableAllHooks: false, autoCompactWindow: 400_000 },
      codex: ZCP_GATED,
    },
    {
      claude: {
        autoMemoryEnabled: false,
        disableAllHooks: false,
        autoCompactWindow: contextWindow,
      },
      codex: {
        ...ZCP_GATED,
        model_auto_compact_token_limit: contextWindow,
      },
    },
  ]);
});

// witness: apps/server/src/spi/threadToolPolicy.ts | if (!profile || !model || (profile.model === undefined && effort === undefined)) { → if (!profile || (profile.model === undefined && effort === undefined)) {
it("CD49: A crewmate's model and effort replace its thread's own, the thread's other options kept; an effort alone, with no model to apply it to or on a driver without an effort option, changes nothing", () => {
  const profile = (fields: Partial<ThreadToolProfile>): ThreadToolProfile => ({
    ...PROFILE,
    ...fields,
  });

  const cursor = ProviderInstanceId.make("cursor");
  const cursorOwn: ModelSelection = {
    instanceId: cursor,
    model: "auto",
    options: [
      { id: "reasoning", value: "low" },
      { id: "fast", value: true },
    ],
  };
  const driverRows: ReadonlyArray<
    readonly [
      ThreadToolProfile | undefined,
      ModelSelection | undefined,
      string | undefined,
      ModelSelection | undefined,
    ]
  > = [
    [undefined, cursorOwn, "reasoning", cursorOwn],
    [profile({}), cursorOwn, "reasoning", cursorOwn],
    [
      profile({ model: "gpt-5", effort: "high" }),
      cursorOwn,
      "reasoning",
      {
        instanceId: cursor,
        model: "gpt-5",
        options: [
          { id: "fast", value: true },
          { id: "reasoning", value: "high" },
        ],
      },
    ],
    [profile({ effort: "high" }), cursorOwn, undefined, cursorOwn],
    [profile({ effort: "high" }), undefined, "reasoning", undefined],
  ];
  for (const [given, selection, effortOption, expected] of driverRows) {
    expect(profileModelSelection(given, cursor, selection, effortOption)).toEqual(expected);
  }

  const codex = ProviderInstanceId.make("codex");
  const codexOwn: ModelSelection = {
    instanceId: codex,
    model: "gpt-5.6-sol",
    options: [
      { id: "reasoningEffort", value: "high" },
      { id: "fastMode", value: true },
    ],
  };
  const codexRows: ReadonlyArray<
    readonly [ThreadToolProfile | undefined, ModelSelection | undefined, ModelSelection | undefined]
  > = [
    [undefined, codexOwn, codexOwn],
    [profile({}), codexOwn, codexOwn],
    [profile({ model: "gpt-5.6-luna" }), codexOwn, { ...codexOwn, model: "gpt-5.6-luna" }],
    [
      profile({ effort: "low" }),
      codexOwn,
      {
        ...codexOwn,
        options: [
          { id: "fastMode", value: true },
          { id: "reasoningEffort", value: "low" },
        ],
      },
    ],
    [
      profile({ model: "gpt-5.6-luna", effort: "low" }),
      undefined,
      {
        instanceId: codex,
        model: "gpt-5.6-luna",
        options: [{ id: "reasoningEffort", value: "low" }],
      },
    ],
    [profile({ effort: "low" }), undefined, undefined],
  ];
  for (const [given, selection, expected] of codexRows) {
    expect(codexProfileModelSelection(given, codex, selection)).toEqual(expected);
  }
});

type SlotStep = { readonly install: "first" | "second" } | { readonly release: "first" | "second" };

// witness: apps/server/src/spi/threadToolPolicy.ts | Option.isSome(current) && current.value === entry ? Option.none() : current, → Option.isSome(current) ? Option.none() : current,
it.effect(
  "CD50: The latest crew policy installed is the current one until its own scope closes: closing an earlier install leaves the later one, and closing the later one brings no earlier one back",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<readonly [ReadonlyArray<SlotStep>, "first" | "second" | "none"]> = [
        [[], "none"],
        [[{ install: "first" }], "first"],
        [[{ install: "first" }, { release: "first" }], "none"],
        [[{ install: "first" }, { install: "second" }], "second"],
        [[{ install: "first" }, { install: "second" }, { release: "first" }], "second"],
        [[{ install: "first" }, { install: "second" }, { release: "second" }], "none"],
      ];
      for (const [steps, current] of rows) {
        const installed = yield* Effect.gen(function* () {
          const registry = yield* ThreadToolPolicyRegistry;
          const policies: Record<"first" | "second", ThreadToolPolicy> = {
            first: {
              profileFor: () => Effect.succeed(undefined),
              toolsFor: () => Effect.succeed([]),
            },
            second: {
              profileFor: () => Effect.succeed(undefined),
              toolsFor: () => Effect.succeed([]),
            },
          };
          const scopes = new Map<"first" | "second", Scope.Closeable>();
          for (const step of steps) {
            if ("install" in step) {
              const scope = yield* Scope.make();
              scopes.set(step.install, scope);
              yield* registry.install(policies[step.install]).pipe(Scope.provide(scope));
            } else {
              yield* Scope.close(scopes.get(step.release)!, Exit.void);
            }
          }
          const now = Option.getOrUndefined(yield* registry.current);
          return now === undefined ? "none" : now === policies.first ? "first" : "second";
        }).pipe(Effect.provide(ThreadToolPolicyRegistry.layer));
        expect(installed).toBe(current);
      }

      const empty = yield* Effect.scoped(
        Effect.gen(function* () {
          const slot = yield* makeThreadToolPolicies;
          yield* slot.install({
            profileFor: () => Effect.succeed(undefined),
            toolsFor: () => Effect.succeed([]),
          });
          return [
            yield* codexThreadStart(Option.none(), CODEX_THREAD, CODEX_SELECTION, CODEX_PROGRAM),
            yield* codexThreadStart(
              Option.some(slot),
              CODEX_THREAD,
              CODEX_SELECTION,
              CODEX_PROGRAM,
            ),
          ];
        }),
      );
      for (const started of empty) {
        expect(started).toEqual({ setup: undefined, modelSelection: CODEX_SELECTION });
      }
      expect(
        codexProfileModelSelection(
          { ...PROFILE, model: "gpt-5.6-luna" },
          CODEX_THREAD.instanceId,
          CODEX_SELECTION,
        ),
      ).toEqual({ ...CODEX_SELECTION, model: "gpt-5.6-luna" });
    }),
);
