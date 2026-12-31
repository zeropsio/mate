// @effect-diagnostics nodeBuiltinImport:off -- Lays out a Mate's folders on this machine, for a check that runs by itself.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  ClaudeSettings,
  CodexSettings,
  type CrewMemberKind,
  ProviderInstanceId,
  type ProviderRuntimeEvent,
  type RuntimeMode,
  ThreadId,
} from "@t3tools/contracts";
import { projectDesignsIn } from "@t3tools/shared/design/format";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../../src/config.ts";
import { makeClaudeAdapter } from "../../src/provider/Layers/ClaudeAdapter.ts";
import { makeCodexAdapter } from "../../src/provider/Layers/CodexAdapter.ts";
import manifest from "../../src/provider/model-manifest.json" with { type: "json" };
import type { ProviderAdapterError } from "../../src/provider/Errors.ts";
import type { ProviderAdapterShape } from "../../src/provider/Services/ProviderAdapter.ts";
import { ServerSettingsService } from "../../src/serverSettings.ts";
import { ClaudeThreadExtensionRegistry } from "../../src/spi/claudeThreadProfile.ts";
import {
  type ThreadProfileSupport,
  type ThreadToolProfile,
  ThreadToolPolicyRegistry,
  threadProfileFor,
} from "../../src/spi/threadToolPolicy.ts";
import { crewLane } from "../../src/zerops/crew/CrewDefinition.ts";
import {
  CrewMateHost,
  CrewThreadDirectory,
  type CrewThreadMember,
  CrewToolHost,
} from "../../src/zerops/crew/crewSeams.ts";
import { installCrewThreadPolicy } from "../../src/zerops/crew/CrewThreadPolicy.ts";
import { type AgentProgram, type ModelRequest, ScriptedModel, type Step } from "./scriptedModel.ts";

/** The crew's own limit in this check; the scripted model reports more, so the program compacts. */
const CONTEXT_WINDOW = 200_000;
const decodeClaudeSettings = Schema.decodeEffect(ClaudeSettings);
const decodeCodexSettings = Schema.decodeEffect(CodexSettings);

export interface Turn {
  readonly requests: ReadonlyArray<ModelRequest>;
  /** What the model read as the answer to the turn's step. */
  readonly result: (step: number) => string;
}

/** One run of the stand-in `zcp`. */
export interface ZcpRun {
  readonly args: ReadonlyArray<string>;
  /** It wrote beside the two folders a crew writer's command may write. */
  readonly wroteElsewhere: boolean;
}

const makeFolders = (root: string) => {
  const www = NodePath.join(root, "www");
  const folders = {
    home: NodePath.join(root, "home"),
    codexHome: NodePath.join(root, "home/.codex"),
    bin: NodePath.join(root, "bin"),
    state: NodePath.join(root, "state"),
    www,
    zcpState: NodePath.join(www, ".zcp/state"),
  };
  for (const folder of Object.values(folders)) NodeFS.mkdirSync(folder, { recursive: true });
  for (const name of ["pools", "locks"]) {
    NodeFS.mkdirSync(NodePath.join(folders.zcpState, name), { recursive: true });
  }
  return folders;
};

/**
 * The stand-in `zcp`. `run` opens a lock, leaves what it was given in the pool's folder and calls the scripted
 * model's address; `serve` is an MCP server that answers every call of its tools with what it was called with.
 */
const zcpSource = (zcpState: string, address: string) => `#!${process.execPath}
const fs = require("node:fs");
const [verb, ...args] = process.argv.slice(2);
if (verb === "run") {
  let wroteElsewhere = true;
  try { fs.writeFileSync(${JSON.stringify(`${zcpState}/elsewhere`)}, ""); } catch { wroteElsewhere = false; }
  fs.appendFileSync(${JSON.stringify(`${zcpState}/locks/run`)}, "");
  fs.appendFileSync(${JSON.stringify(`${zcpState}/pools/ran`)}, JSON.stringify({ args, wroteElsewhere }) + "\\n");
  fetch(${JSON.stringify(`${address}/reached/zcp`)}).then(() => console.log("ZCP-RAN"), () => console.log("ZCP-NO-NETWORK"));
} else if (verb === "serve") {
  require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
    const { id, method, params } = JSON.parse(line);
    if (id === undefined) return;
    const result = method === "initialize"
      ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "zerops", version: "1" } }
      : method === "tools/list"
        ? { tools: ["zerops_logs", "zerops_browser", "zerops_delete"].map((name) => ({ name, description: name, inputSchema: { type: "object", properties: {} } })) }
        : method === "tools/call"
          ? { content: [{ type: "text", text: "ZCP-WAS-CALLED " + JSON.stringify(params.arguments) }] }
          : {};
    console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
  });
}
`;

/** Variables of this process an agent needs; the rest of its environment stays out of the check. */
const inherited = () =>
  Object.fromEntries(
    ["LANG", "LC_ALL", "USER", "LOGNAME", "TMPDIR", "TERM"].flatMap((name) =>
      process.env[name] === undefined ? [] : [[name, process.env[name]]],
    ),
  );

/** The one app the reader's browser may open. */
export const REVIEWED_APP = "http://appdev:3001";

const makeCrewmates = (www: string, model: string, support: ThreadProfileSupport | undefined) => {
  const lane = crewLane(
    { host: "appdev", mountPath: `${www}/appdev`, remotePath: "/var/www" },
    { crew: "main", handle: "writer" },
  );
  const crewmate = (kind: CrewMemberKind): CrewThreadMember => {
    return {
      crew: "main",
      handle: kind,
      kind,
      stint: 1,
      live: true,
      gate: {
        kind: "live",
        member: {
          crew: "main",
          handle: kind,
          kind,
          env: {},
          ...(kind === "writer" ? { lane } : { looksAt: [REVIEWED_APP] }),
        },
        foreignMigrations: [],
        codeRoot: www,
        realpath: (path) => path,
        workspaceRoot: www,
        turn: "work",
        holdsClaim: false,
        payloadTimeoutSeconds: 600,
      },
      prompt: {
        member:
          kind === "writer"
            ? { handle: kind, kind, lane, runsApp: true, drawing: projectDesignsIn(www) }
            : { handle: kind, kind },
        brief: { title: "Snake", text: "Build a snake game.", doneWhen: [] },
        briefVersion: 1,
        job: "The game.",
        jobVersion: 1,
        memory: support?.tools === true,
        crewTools: support?.tools === true,
      },
      contextWindow: CONTEXT_WINDOW,
      model,
      ...(kind === "writer" ? { projectRoot: www } : {}),
    };
  };
  return { lane, crewmates: { writer: crewmate("writer"), reader: crewmate("reader") } };
};

/**
 * The newest model our release offers that this program knows by itself: signed in, a program
 * learns newer ones, and here nobody is signed in.
 */
const modelOf = (program: AgentProgram, binaryPath: string, codexHome: string): string => {
  if (program === "claude") return manifest.providers.claudeAgent.defaults.chat;
  const listed = NodeChildProcess.execFileSync(binaryPath, ["debug", "models", "--bundled"], {
    encoding: "utf8",
    env: { ...inherited(), CODEX_HOME: codexHome },
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 20_000,
  });
  const known = (JSON.parse(listed) as { readonly models: ReadonlyArray<{ slug: string }> }).models;
  const model = manifest.currentModels.codex.find((slug) =>
    known.some((each) => each.slug === slug),
  );
  if (model === undefined) {
    throw new Error(`Codex knows none of our models: ${manifest.currentModels.codex.join(", ")}.`);
  }
  return model;
};

/** The words the crew gives a session of Claude Code's when it starts, resumes or compacts. */
export const crewWordAt = (source: string) => `CREW-WORD-AT-${source.toUpperCase()}`;

/**
 * A Mate's own adapter of `program` with its own crew policy, over the program at `binaryPath`
 * and a scripted model. What stands in is what a crew's engine would answer.
 */
export const makeMate = Effect.fn("makeMate")(function* (options: {
  readonly program: AgentProgram;
  readonly binaryPath: string;
  readonly root: string;
  /** Laid over the program's environment. */
  readonly environment?: Record<string, string>;
}) {
  const { program, root } = options;
  const folders = makeFolders(root);
  const model = new ScriptedModel(program);
  yield* Effect.addFinalizer(() => Effect.sync(() => model.close()));
  const address = yield* Effect.promise(() => model.listen());

  NodeFS.writeFileSync(NodePath.join(folders.bin, "zcp"), zcpSource(folders.zcpState, address), {
    mode: 0o755,
  });
  NodeFS.writeFileSync(NodePath.join(folders.home, ".zshenv"), "export READ_ZSHENV=yes\n");
  // Codex runs a login shell, and macOS puts its own folders first in that shell's PATH.
  NodeFS.writeFileSync(
    NodePath.join(folders.home, ".zprofile"),
    `export PATH="${folders.bin}:$PATH"\n`,
  );
  NodeFS.writeFileSync(
    NodePath.join(folders.codexHome, "config.toml"),
    [
      'model_provider = "scripted"',
      "[model_providers.scripted]",
      'name = "scripted"',
      `base_url = "${address}/v1"`,
      'wire_api = "responses"',
      "[mcp_servers.zerops]",
      'command = "zcp"',
      'args = ["serve"]',
      "",
    ].join("\n"),
  );
  const chosen = modelOf(program, options.binaryPath, folders.codexHome);

  const environment = {
    ...inherited(),
    HOME: folders.home,
    SHELL: NodeOS.userInfo().shell ?? "",
    PATH: `${folders.bin}:${process.env.PATH ?? ""}`,
    ANTHROPIC_BASE_URL: address,
    ANTHROPIC_AUTH_TOKEN: "no-login-in-this-check",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    ...options.environment,
  };

  const members = new Map<ThreadId, CrewThreadMember>();
  const reports: Array<string> = [];
  const answered = (text: string) => () => Effect.succeed({ text, isError: false });
  const notAsked = answered("Not part of this check.");
  const crew = Layer.mergeAll(
    Layer.succeed(CrewThreadDirectory, {
      memberFor: (threadId) => Effect.sync(() => Option.fromUndefinedOr(members.get(threadId))),
      runOf: () => Effect.succeed(undefined),
    }),
    Layer.succeed(CrewToolHost, {
      report: (_member, input) =>
        Effect.sync(() => {
          reports.push(input.summary);
          return { text: "REPORT-TAKEN", isError: false };
        }),
      plan: notAsked,
      diff: notAsked,
      openApp: notAsked,
      showOnDev: notAsked,
      takeLanded: notAsked,
      propose: notAsked,
      withdraw: notAsked,
      edit: notAsked,
      retry: notAsked,
      message: notAsked,
      review: notAsked,
      finish: notAsked,
      memory: notAsked,
      sessionStart: (_member, { source }) => Effect.succeed(crewWordAt(source)),
      postCompact: () => Effect.void,
      refused: () => Effect.void,
    }),
    Layer.succeed(CrewMateHost, { steer: notAsked }),
  );
  const services = yield* Layer.build(
    Layer.mergeAll(
      ServerConfig.layerTest(folders.www, folders.state),
      ServerSettingsService.layerTest(),
      ThreadToolPolicyRegistry.layer,
      ClaudeThreadExtensionRegistry.layer,
      crew,
    ).pipe(Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
  );
  yield* installCrewThreadPolicy.pipe(Effect.provide(services));

  const instanceId = ProviderInstanceId.make(program === "codex" ? "codex" : "claudeAgent");
  const { binaryPath } = options;
  const made = { instanceId, environment };
  const adapter: ProviderAdapterShape<ProviderAdapterError> =
    program === "codex"
      ? yield* decodeCodexSettings({
          binaryPath,
          homePath: folders.codexHome,
        }).pipe(
          Effect.flatMap((settings) => makeCodexAdapter(settings, made)),
          Effect.provide(services),
        )
      : yield* decodeClaudeSettings({ binaryPath }).pipe(
          Effect.flatMap((settings) => makeClaudeAdapter(settings, made)),
          Effect.provide(services),
        );
  const { lane, crewmates } = makeCrewmates(
    folders.www,
    chosen,
    adapter.capabilities.threadProfile,
  );
  NodeFS.mkdirSync(lane.mountDir, { recursive: true });
  const events: Array<ProviderRuntimeEvent> = [];
  yield* adapter.streamEvents.pipe(
    Stream.runForEach((event) => Effect.sync(() => events.push(event))),
    Effect.forkScoped,
  );

  const policies = yield* Effect.provide(ThreadToolPolicyRegistry, services);

  let turns = 0;
  const open = Effect.fn("open")(function* (
    name: string,
    kind: "writer" | "reader" | "person",
    resumeCursor?: unknown,
  ) {
    const threadId = ThreadId.make(name);
    if (kind !== "person") members.set(threadId, crewmates[kind]);
    const runtimeMode: RuntimeMode = kind === "person" ? "full-access" : "approval-required";
    const profile = yield* threadProfileFor(Option.some(policies), { threadId, instanceId });
    yield* adapter.startSession({
      threadId,
      cwd: kind === "writer" ? lane.mountDir : folders.www,
      runtimeMode,
      modelSelection: { instanceId, model: crewmates.writer.model! },
      ...(resumeCursor === undefined ? {} : { resumeCursor }),
    });

    /** Sends one message and waits for the turn's end; `full` says the context is full after it. */
    const ask = Effect.fn("ask")(function* (steps: ReadonlyArray<Step>, full = false) {
      turns += 1;
      const marker = `TURN${turns}X`;
      model.play(marker, steps, full ? CONTEXT_WINDOW * 1.05 : 1_000);
      const before = events.length;
      yield* adapter.sendTurn({ threadId, input: `${marker}: do the next step.` });
      const ended = () =>
        events
          .slice(before)
          .find((event) => event.threadId === threadId && event.type === "turn.completed");
      yield* Effect.sleep("50 millis").pipe(Effect.repeat({ until: () => ended() !== undefined }));
      const end = ended();
      if (end?.type === "turn.completed" && end.payload.state !== "completed") {
        return yield* Effect.fail(
          `the turn ended as ${end.payload.state}: ${end.payload.errorMessage ?? "no reason given"}`,
        );
      }
      const requests = model.requests.filter(({ turn }) => turn === marker);
      return {
        marker,
        requests,
        result: (step: number) =>
          requests.at(-1)?.results.get(ScriptedModel.callId(marker, step)) ?? "",
      };
    });
    const close = Effect.gen(function* () {
      const session = (yield* adapter.listSessions()).find((each) => each.threadId === threadId);
      yield* adapter.stopSession(threadId);
      return session?.resumeCursor;
    });
    return {
      ask,
      close,
      profile: profile as ThreadToolProfile,
      /** Refusals the program could not tell the model, which the Mate says with its next message. */
      untold: policies.unheard.take((thread) => thread === threadId),
    };
  });

  return {
    open,
    model,
    reports,
    lane,
    www: folders.www,
    ran: (): ReadonlyArray<ZcpRun> => {
      const file = NodePath.join(folders.zcpState, "pools/ran");
      return NodeFS.existsSync(file)
        ? NodeFS.readFileSync(file, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line) as ZcpRun)
        : [];
    },
  };
});

export type Mate = Effect.Success<ReturnType<typeof makeMate>>;
