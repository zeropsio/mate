import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { ProviderInstanceId, type SpiEvent, ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";

import { ProviderService } from "../provider/Services/ProviderService.ts";
import { claudeThreadToolServers } from "./claudeThreadProfile.ts";
import { judgeLine } from "./gatedMcpServer.ts";
import { ProviderRuntimeEventBus, ProviderRuntimeEventBusLive } from "./ProviderRuntimeEventBus.ts";
import { makeInstallSlot, type ThreadTool, type ThreadToolPolicy } from "./threadToolPolicy.ts";
import { callPrinted } from "./callRecord.ts";
import { readToolCall } from "./toolCall.ts";

// witness: apps/server/src/spi/enrich.ts | ...(call.kind === "toolCall" ? { toolCall: call.call } : {}), → ...{},
it.effect(
  "SP1: A tool item the bus recognizes reaches its subscribers with the tool call's name and result text added, and every other event reaches them unaltered, in the order the provider published them",
  () =>
    Effect.gen(function* () {
      // A Claude `item.completed` for one MCP tool call.
      const toolItem = {
        eventId: "evt-1",
        provider: "claudeAgent",
        threadId: "thread-1",
        createdAt: "2026-08-29T00:00:00Z",
        type: "item.completed",
        itemId: "item-1",
        payload: {
          itemType: "mcp_tool_call",
          status: "completed",
          data: {
            toolName: "mcp__zerops__zerops_workflow",
            input: { action: "status" },
            result: {
              type: "tool_result",
              content: [{ type: "text", text: "## Status\nPhase: idle\n" }],
            },
          },
        },
      } as unknown as SpiEvent;
      const providerLayer = Layer.mock(ProviderService)({
        eventBarrier: undefined,
        streamEvents: Stream.make({ id: "evt-1" } as unknown as SpiEvent, toolItem, {
          id: "evt-2",
        } as unknown as SpiEvent),
      });

      const received = yield* Effect.gen(function* () {
        const bus = yield* ProviderRuntimeEventBus;
        return yield* Stream.runCollect(bus.events);
      }).pipe(Effect.provide(ProviderRuntimeEventBusLive.pipe(Layer.provide(providerLayer))));

      const [first, tool, last, ...rest] = Array.from(received);
      expect(rest).toEqual([]);
      expect(first).toStrictEqual({ id: "evt-1" });
      expect(tool?.eventId).toBe("evt-1");
      expect(tool?.toolCall?.name).toBe("zerops_workflow");
      expect(tool?.toolCall?.result?.text).toBe("## Status\nPhase: idle\n");
      expect(last).toStrictEqual({ id: "evt-2" });
    }),
);

// witness: apps/server/src/spi/ProviderRuntimeEventBus.ts | yield* PubSub.publish(failuresHub, failure); → if (!alreadyWarned) yield* PubSub.publish(failuresHub, failure);
it.effect(
  "SP2: A tool item whose data the bus cannot read still reaches its subscribers, without a tool call, and every occurrence is reported on the enrichment-failure stream with its event id, provider and item type",
  () =>
    Effect.gen(function* () {
      // A `command_execution` item without the `toolName` the Claude reader expects.
      const unreadableItem = (eventId: string) =>
        ({
          eventId,
          provider: "claudeAgent",
          threadId: "thread-1",
          createdAt: "2026-08-29T00:00:00Z",
          type: "item.completed",
          itemId: eventId,
          payload: {
            itemType: "command_execution",
            status: "completed",
            data: { command: "ls" },
          },
        }) as unknown as SpiEvent;
      const providerLayer = Layer.mock(ProviderService)({
        eventBarrier: undefined,
        streamEvents: Stream.make(
          unreadableItem("evt-bad-1"),
          unreadableItem("evt-bad-2"),
          unreadableItem("evt-bad-3"),
        ),
      });

      const { events, failures } = yield* Effect.gen(function* () {
        const bus = yield* ProviderRuntimeEventBus;
        const failuresRef = yield* Ref.make<
          ReadonlyArray<{
            readonly eventId: string;
            readonly provider: string;
            readonly itemType: string;
          }>
        >([]);
        // The failures consumer starts before the events run: the bus replays nothing.
        const failuresConsumer = yield* Stream.runForEach(bus.enrichmentFailures, (failure) =>
          Ref.update(failuresRef, (current) => [...current, failure]),
        ).pipe(Effect.forkChild);
        yield* TestClock.adjust("50 millis").pipe(Effect.andThen(Effect.yieldNow));

        const events = yield* Stream.runCollect(bus.events);
        yield* TestClock.adjust("50 millis").pipe(Effect.andThen(Effect.yieldNow));

        yield* Fiber.interrupt(failuresConsumer);
        const failures = yield* Ref.get(failuresRef);
        return { events, failures };
      }).pipe(Effect.provide(ProviderRuntimeEventBusLive.pipe(Layer.provide(providerLayer))));

      expect(
        Array.from(events).map((event) => ({ eventId: event.eventId, toolCall: event.toolCall })),
      ).toEqual([
        { eventId: "evt-bad-1", toolCall: undefined },
        { eventId: "evt-bad-2", toolCall: undefined },
        { eventId: "evt-bad-3", toolCall: undefined },
      ]);
      expect(failures).toHaveLength(3);
      expect(
        failures.map(({ eventId, provider, itemType }) => ({ eventId, provider, itemType })),
      ).toEqual([
        { eventId: "evt-bad-1", provider: "claudeAgent", itemType: "command_execution" },
        { eventId: "evt-bad-2", provider: "claudeAgent", itemType: "command_execution" },
        { eventId: "evt-bad-3", provider: "claudeAgent", itemType: "command_execution" },
      ]);
    }),
);

// witness: apps/server/src/spi/claudeThreadProfile.ts | setup !== undefined → setup === undefined
it.effect(
  "SP9: A person's Claude thread gets the policy's tools for it as a tool server of its own beside zcp's, and a crewmate's thread only the tools its profile carries",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const tool: ThreadTool = {
          name: "crew_stop_run",
          description: "Stop the crew's run.",
          inputSchema: { type: "object", properties: {} },
          run: () => Effect.succeed({ text: "stopped", isError: false }),
        };
        const profile = {
          sessionContext: "crew",
          contextWindow: 200_000,
          decideTool: () => Effect.succeed({ kind: "allow" as const }),
          tools: [],
        };
        const slot = yield* makeInstallSlot<ThreadToolPolicy>();
        yield* slot.install({
          profileFor: () => Effect.succeed(undefined),
          toolsFor: () => Effect.succeed([tool]),
        });
        const registries = { policies: Option.some(slot), extensions: Option.none() };
        const thread = {
          threadId: ThreadId.make("person-thread"),
          instanceId: ProviderInstanceId.make("claudeAgent"),
        };
        const person = yield* claudeThreadToolServers(
          registries,
          undefined,
          thread,
          Effect.runPromise,
        );
        expect(person.crew).toMatchObject({ type: "sdk", name: "crew" });
        expect(
          yield* claudeThreadToolServers(
            registries,
            { profile, extension: undefined, guidance: undefined },
            thread,
            Effect.runPromise,
          ),
        ).toEqual({});
      }),
    ),
);

/** What a tool server lists. */
const listedTools = async (server: McpSdkServerConfigWithInstance) => {
  const listed = Promise.withResolvers<unknown>();
  const transport = {
    onmessage: undefined as ((message: unknown) => void) | undefined,
    start: async () => {},
    close: async () => {},
    send: async (message: unknown) => listed.resolve(message),
  };
  await server.instance.connect(transport as never);
  transport.onmessage?.({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  const { result } = (await listed.promise) as {
    readonly result: { readonly tools: ReadonlyArray<{ readonly name: string; _meta?: unknown }> };
  };
  return result.tools.map(({ name, _meta }) => ({ name, _meta }));
};

// witness: apps/server/src/spi/claudeThreadProfile.ts | inEveryRequest === true ? → inEveryRequest === false ?
it.effect(
  "SP-UPFRONT: Claude gets a thread tool marked for every request whole, without searching for it, and the others by name until it needs one; breaks: Claude knows crew_card by its name alone, and nothing tells it when to propose a crew",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const tool = (name: string): ThreadTool => ({
          name,
          description: "A tool.",
          inputSchema: { type: "object", properties: {} },
          run: () => Effect.succeed({ text: "done", isError: false }),
        });
        const slot = yield* makeInstallSlot<ThreadToolPolicy>();
        yield* slot.install({
          profileFor: () => Effect.succeed(undefined),
          toolsFor: () =>
            Effect.succeed([tool("crew_stop_run"), { ...tool("crew_card"), inEveryRequest: true }]),
        });
        const { crew } = yield* claudeThreadToolServers(
          { policies: Option.some(slot), extensions: Option.none() },
          undefined,
          {
            threadId: ThreadId.make("person-thread"),
            instanceId: ProviderInstanceId.make("claudeAgent"),
          },
          Effect.runPromise,
        );
        expect(yield* Effect.promise(() => listedTools(crew!))).toEqual([
          { name: "crew_stop_run", _meta: undefined },
          { name: "crew_card", _meta: { "anthropic/alwaysLoad": true } },
        ]);
      }),
    ),
);

// witness: apps/server/src/spi/toolCall.ts | if (status !== "completed" && status !== "failed" && status !== "declined") { → if (status !== "completed" && status !== "failed") {
it("SP10: A declined ACP call carries the refusal's words its agent was told as a failed result; breaks: a refused call shows as declined with no words", () => {
  // A Cursor Web Fetch refused, as the adapter publishes it.
  const declined = {
    eventId: "evt-1",
    provider: "cursor",
    threadId: "thread-1",
    createdAt: "2026-11-27T13:08:07Z",
    type: "item.completed",
    itemId: "fetch-1",
    payload: {
      itemType: "web_search",
      status: "declined",
      title: "Web fetch",
      data: {
        toolCallId: "fetch-1",
        kind: "fetch",
        rawOutput: { rejected: true, reason: "User rejected" },
      },
    },
  } as unknown as SpiEvent;
  const read = readToolCall(declined);
  expect(read.kind === "toolCall" ? read.call.result : read.kind).toEqual({
    text: "User rejected",
    failed: true,
  });
});

// witness: apps/server/src/spi/toolCall.ts | if (item.result === undefined || item.result === null) { → if (item.result === undefined) {
it("SP-CODEXRUNS: A Codex tool call that still runs is read by its tool, server and arguments; breaks: a Codex Mate's running deploy is no deploy to the crew, which keeps writing on the service it replaces", () => {
  const read = readToolCall({
    eventId: "evt-codex",
    provider: "codex",
    threadId: "thread-1",
    createdAt: "2026-12-26T00:00:00Z",
    type: "item.started",
    itemId: "item-1",
    payload: {
      itemType: "mcp_tool_call",
      status: "inProgress",
      title: "zerops · zerops_deploy",
      data: {
        item: {
          type: "mcpToolCall",
          id: "call-1",
          server: "zerops",
          tool: "zerops_deploy",
          status: "inProgress",
          arguments: { targetService: "appdev" },
          result: null,
          error: null,
          durationMs: null,
        },
      },
    },
  } as unknown as SpiEvent);
  expect(read).toEqual({
    kind: "toolCall",
    call: {
      name: "zerops_deploy",
      rawName: "zerops_deploy",
      server: "zerops",
      arguments: { targetService: "appdev" },
    },
  });
});

// witness: apps/server/src/spi/toolCall.ts | const named = whole === undefined ? rawInput.arguments : (rawInput.Arguments ?? {}); → const named = rawInput.arguments;
it("SP11: An MCP call Antigravity names whole in its input is that server's tool, and its input is the tool's arguments alone; breaks: a Zerops call reaches the client wrapped in its server and tool names, so a Draft the Mate opens is never recognized and gets no card", () => {
  // Antigravity's `call_mcp_tool` for zcp's open-change, as the adapter publishes it.
  const opened = {
    eventId: "evt-1",
    provider: "antigravity",
    threadId: "thread-1",
    createdAt: "2026-12-08T10:01:12Z",
    type: "item.completed",
    itemId: "call-1",
    payload: {
      itemType: "command_execution",
      status: "completed",
      title: "zerops_workflow",
      data: {
        toolCallId: "call-1",
        kind: "execute",
        title: "zerops_workflow",
        rawInput: {
          ServerName: "zerops",
          ToolName: "zerops_workflow",
          Arguments: { action: "open-change", branch: "feat/hours", title: "Show opening hours" },
        },
      },
    },
  } as unknown as SpiEvent;
  const read = readToolCall(opened);
  expect(
    read.kind === "toolCall"
      ? { name: read.call.name, server: read.call.server, arguments: read.call.arguments }
      : read.kind,
  ).toEqual({
    name: "zerops_workflow",
    server: "zerops",
    arguments: { action: "open-change", branch: "feat/hours", title: "Show opening hours" },
  });
});

// witness: apps/server/src/spi/toolCall.ts | const keyed = mcpToolOfTitle(readString(rawInput.tool_name)); → const keyed = mcpToolOfTitle(readString(rawInput.toolName));
it("SP-USETOOL: An MCP call Grok makes through its use_tool, naming the tool by its catalog key server__tool, is that server's tool, and its input is the tool's arguments alone; breaks: a Draft a Grok Mate opens is never recognized, so its turn gets no Draft card", () => {
  // Grok's `use_tool` for zcp's open-change: `{tool_name, tool_input}` (grok 1.0.92's own
  // guide), tagged with its input's `variant` as Grok tags every call's input.
  const opened = {
    eventId: "evt-1",
    provider: "grok",
    threadId: "thread-1",
    createdAt: "2026-12-11T10:01:12Z",
    type: "item.completed",
    itemId: "call-1",
    payload: {
      itemType: "dynamic_tool_call",
      status: "completed",
      title: "use_tool",
      data: {
        toolCallId: "call-1",
        kind: "other",
        title: "use_tool",
        rawInput: {
          variant: "UseTool",
          tool_name: "zerops__zerops_workflow",
          tool_input: { action: "open-change", branch: "feat/hours", title: "Show opening hours" },
        },
      },
    },
  } as unknown as SpiEvent;
  const read = readToolCall(opened);
  expect(
    read.kind === "toolCall"
      ? { name: read.call.name, server: read.call.server, arguments: read.call.arguments }
      : read.kind,
  ).toEqual({
    name: "zerops_workflow",
    server: "zerops",
    arguments: { action: "open-change", branch: "feat/hours", title: "Show opening hours" },
  });
});

// witness: apps/server/src/spi/callRecord.ts | if (call.name.startsWith("zerops_")) return ""; → if (call.name.startsWith("zerops-")) return "";
it("SP-PRINTED: What a command printed is kept whole whichever agent ran it, past 16,000 characters as its start and its end with the lines between counted, and nothing is kept of a file a call read, of a Zerops tool's answer or of a print its row says in one line; breaks: a failed test's reason is lost past its first line, or a file's text or the platform's answer is stored a second time", () => {
  const printed = (provider: string, itemType: string, data: unknown) => {
    const payload = { itemType, status: "completed", data };
    const read = readToolCall({
      eventId: "evt-1",
      provider,
      threadId: "thread-1",
      createdAt: "2026-12-27T21:00:00Z",
      type: "item.completed",
      itemId: "call-1",
      payload,
    } as unknown as SpiEvent);
    return callPrinted(data, read.kind === "toolCall" ? read.call : undefined);
  };
  const claude = (toolName: string, text: string) => ({
    toolName,
    input: {},
    result: { type: "tool_result", content: [{ type: "text", text }] },
  });
  const red = `${String.fromCharCode(27)}[31m1 failing${String.fromCharCode(27)}[0m\n  expected 200, got 302\n`;
  const kept = { text: "1 failing\n  expected 200, got 302" };
  expect(printed("claudeAgent", "command_execution", claude("Bash", red))).toEqual(kept);
  expect(
    printed("codex", "command_execution", {
      item: { type: "commandExecution", command: "bun test", aggregatedOutput: red },
    }),
  ).toEqual(kept);
  expect(
    printed("opencode", "command_execution", {
      tool: "bash",
      state: { status: "completed", input: { command: "bun test" }, output: red },
    }),
  ).toEqual(kept);
  expect(
    printed("cursor", "command_execution", {
      toolCallId: "call-1",
      kind: "execute",
      title: "bun test",
      rawInput: { command: "bun test" },
      rawOutput: { exitCode: 1, stdout: "1 failing", stderr: "  expected 200, got 302" },
    }),
  ).toEqual(kept);

  const long = Array.from({ length: 4000 }, (_, line) => `line ${line + 1}`);
  const cut = printed("claudeAgent", "command_execution", claude("Bash", long.join("\n")));
  const start = cut?.text.split("\n") ?? [];
  const end = cut?.end?.text.split("\n") ?? [];
  expect(start[0]).toBe("line 1");
  expect(end.at(-1)).toBe("line 4000");
  expect(start.length + (cut?.end?.skippedLines ?? 0) + end.length).toBe(4000);
  expect(start.join("\n").length + end.join("\n").length).toBeLessThanOrEqual(16_000);

  expect(printed("claudeAgent", "dynamic_tool_call", claude("Read", red))).toBeNull();
  expect(
    printed("claudeAgent", "mcp_tool_call", claude("mcp__zerops__zerops_workflow", red)),
  ).toBeNull();
  expect(printed("claudeAgent", "command_execution", claude("Bash", "12 passed\n"))).toBeNull();
});

// witness: apps/server/src/spi/gatedMcpServer.ts | if (message.method !== "tools/call") return → if (message.id !== 7) return
it.effect(
  "SP-GATEDMCP: Behind a thread's gate another program's MCP server hears a call the gate allows, as the gate wrote it, and never one it refuses or could not read, whose reason the agent reads as the call's result; every other message passes as it is; breaks: a crewmate on Codex deploys the project unasked, or is refused its browser with no word why",
  () =>
    Effect.gen(function* () {
      const judge = judgeLine(({ name, input }) =>
        Effect.succeed(
          name === "zerops_browser"
            ? { kind: "allow" as const, updatedInput: { ...input, named: true } }
            : name === "zerops_logs"
              ? { kind: "allow" as const }
              : { kind: "deny" as const, reason: `${name} is not yours.` },
        ),
      );
      const call = (name: string, id = 7) =>
        JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name } });
      const list = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
      const said = [];
      for (const line of [
        list,
        call("zerops_logs"),
        call("zerops_browser"),
        call("zerops_deploy", 8),
        `[${call("zerops_deploy")}]`,
      ]) {
        const { to, line: words } = JSON.parse(yield* judge(line));
        said.push([to, words === line ? "as it was" : JSON.parse(words)]);
      }
      expect(said).toEqual([
        ["server", "as it was"],
        ["server", "as it was"],
        [
          "server",
          {
            ...JSON.parse(call("zerops_browser")),
            params: { name: "zerops_browser", arguments: { named: true } },
          },
        ],
        [
          "agent",
          {
            jsonrpc: "2.0",
            id: 8,
            result: {
              content: [{ type: "text", text: "zerops_deploy is not yours." }],
              isError: true,
            },
          },
        ],
        [
          "agent",
          { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } },
        ],
      ]);
    }),
);
