import { expect, it } from "@effect/vitest";
import {
  EventId,
  ProviderDriverKind,
  RuntimeItemId,
  ThreadId,
  TurnId,
  type OrchestrationThreadActivity,
  type SpiEvent,
  type SpiToolCall,
  type ZeropsBrowserStreamEvent,
} from "@t3tools/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { makeBrowserCallFrames } from "../zerops/ZeropsBrowserCallFrames.ts";
import {
  type BrowserSocket,
  make as makeBrowserStream,
  streamPortFiles,
} from "../zerops/ZeropsBrowserStream.ts";
import { make, type CompletedWrite } from "../zerops/ThreadFileWrites.ts";
import { readFileWrites } from "../zerops/fileWrites.ts";
import { classifyToolItemType } from "../provider/claude/ClaudeToolItems.ts";
import { projectActivityPayload } from "./ActivityPayloadProjection.ts";
import { ZEROPS_RESULT_TEXT_LIMIT, projectZeropsResult } from "./zeropsActivityResult.ts";

// witness: apps/server/src/activity/ActivityPayloadProjection.ts | "description", → "description", "content",
it("AC1: A stored Write keeps the file's path and never the file's content", () => {
  const stored = {
    id: "activity-1",
    tone: "tool",
    kind: "tool.completed",
    summary: "Tool",
    payload: {
      itemType: "file_change",
      data: {
        toolName: "Write",
        input: { file_path: "/var/www/notes.md", content: "c".repeat(10_000) },
      },
    },
    turnId: null,
    createdAt: "2026-08-01T10:00:00.000Z",
  } as unknown as OrchestrationThreadActivity;
  const inputOf = (projected: OrchestrationThreadActivity) =>
    (projected.payload as { data: Record<string, unknown> }).data.input;
  // The history path re-projects each stored row on read; a streamed row is stored projected.
  const once = projectActivityPayload(stored);
  expect(inputOf(once)).toEqual({ file_path: "/var/www/notes.md" });
  expect(inputOf(projectActivityPayload(once))).toEqual({ file_path: "/var/www/notes.md" });
});

// witness: apps/server/src/activity/zeropsActivityResult.ts | return call.result.text.length > ZEROPS_RESULT_TEXT_LIMIT → return call.result.text.length > ZEROPS_RESULT_TEXT_LIMIT + 1
it("AC2: A Zerops tool result whose text exceeds the stored cap is kept without its text and marked truncated, never cut mid-document", () => {
  const toolCall: SpiToolCall = {
    name: "zerops_deploy",
    rawName: "mcp__zerops__zerops_deploy",
    arguments: { hostname: "kanbandev" },
    result: { text: "x".repeat(ZEROPS_RESULT_TEXT_LIMIT + 1), failed: false },
  };
  const projected = projectZeropsResult({ toolCall } as SpiEvent);
  expect(projected?.toolName).toBe("zerops_deploy");
  expect(projected?.resultText).toBeUndefined();
  expect(projected?.truncated).toBe(true);
});

// witness: apps/server/src/zerops/ThreadFileWrites.ts | return state === "done" ? record : null; → return record;
it.effect(
  "AC3: A written file is read back only for a path a completed, successful write of that conversation named exactly: another path, the path with a space added, the path named another way, or a path only a failed, declined or unreturned call named is refused as not written, and a relative path as not absolute",
  () =>
    Effect.gen(function* () {
      const write = (path: string, state: string, completedAt: string): CompletedWrite => ({
        state,
        record: { toolName: "Write", input: { file_path: path, content: "x" } },
        completedAt,
      });
      const writes: CompletedWrite[] = [
        write("/home/u/plan.md", "done", "2026-10-06T10:00:01.000Z"),
        write("/home/u/failed.md", "failed", "2026-10-06T10:00:02.000Z"),
        write("/home/u/declined.md", "declined", "2026-10-06T10:00:03.000Z"),
        write("/home/u/unreturned.md", "unreturned", "2026-10-06T10:00:04.000Z"),
        write("/home/u/.claude.json ", "done", "2026-10-06T10:00:05.000Z"),
      ];
      const service = make({
        completedWrites: () => Effect.succeed(writes),
        callRecords: () => Effect.succeed([]),
      });
      for (const [path, refused] of [
        ["/home/u/other.md", "not_written"],
        ["/home/u/plan.md ", "not_written"],
        ["/home/u/./plan.md", "not_written"],
        ["plan.md", "not_absolute"],
        ["/home/u/failed.md", "not_written"],
        ["/home/u/declined.md", "not_written"],
        ["/home/u/unreturned.md", "not_written"],
        ["/home/u/.claude.json ", "not_written"],
      ] as const) {
        const answer = yield* service
          .writtenFile({ threadId: ThreadId.make("thread-writes"), path })
          .pipe(
            Effect.map((file) => ({ shown: file }) as const),
            Effect.catchTags({
              ThreadFileWritesError: (error) => Effect.succeed({ refused: error.reason } as const),
            }),
          );
        expect({ path, answer }).toEqual({ path, answer: { refused } });
      }
    }),
);

/** A provider's `zerops_browser` call event, on its provider thread. */
const browserCall = (
  type: "item.started" | "item.completed",
  thread: string,
  id: string,
  result?: SpiToolCall["result"],
): SpiEvent => ({
  type,
  eventId: EventId.make(`${id}:${type}`),
  threadId: ThreadId.make(thread),
  turnId: TurnId.make("turn"),
  provider: ProviderDriverKind.make("claudeAgent"),
  itemId: RuntimeItemId.make(id),
  createdAt: "2026-12-02T00:00:00Z",
  payload: { itemType: "mcp_tool_call" },
  toolCall: {
    name: "zerops_browser",
    rawName: "mcp__zerops__zerops_browser",
    ...(result === undefined ? {} : { result }),
  },
});

// witness: apps/server/src/zerops/ZeropsBrowserCallFrames.ts | completeness: "partial" → completeness: "complete"
it("AC4: A browser call's result seen with no subscriber and no captured image is reported partial, never as proof that the call had no image", () => {
  const tracker = makeBrowserCallFrames();
  const card = { threadId: "conversation", callId: "conversation/r/1/i/2" };
  tracker.ingest(browserCall("item.started", "conversation/s/1", "toolu_call"));
  tracker.live({ type: "frame", data: "JPEG", width: 10, height: 20 }, "toolu_call", card);
  expect(
    tracker.ingest(
      browserCall("item.completed", "conversation/s/1", "toolu_call", {
        text: "done",
        failed: false,
      }),
    ),
  ).toEqual({ type: "call-result", ...card, revision: 2, completeness: "partial" });
});

// witness: apps/server/src/zerops/ZeropsBrowserCallFrames.ts | return { ...frame, ...card, revision: call.revision, completeness: "complete" }; → return { ...frame, callId: holder, threadId: call.providerThread, revision: call.revision, completeness: "complete" };
it.effect(
  "AC8: A live browser frame goes to the record's item of the running call zcp names as holding the browser, in its conversation, never under the provider's own ids nor to another running call, and to no card while zcp names none or the record holds no item for it; breaks: a browser call's card in a conversation never shows the live picture",
  () =>
    Effect.gen(function* () {
      const sockets = yield* Queue.unbounded<BrowserSocket>();
      const holderChanges = yield* Queue.unbounded<void>();
      const holderReads = yield* Queue.unbounded<void>();
      let named: string | undefined;
      const relay = yield* makeBrowserStream({
        readStreamPort: Effect.succeed(4100),
        watchPort: Effect.succeed({ next: Effect.never }),
        readHolder: Effect.sync(() => named).pipe(
          Effect.tap(() => Queue.offer(holderReads, undefined)),
        ),
        watchHolder: Effect.succeed({ next: Queue.take(holderChanges) }),
        // The record holds the driving call only.
        cardOf: (thread, callId) =>
          Effect.succeed(
            thread === "conversation/s/1" && callId === "toolu_driving"
              ? { threadId: "conversation", callId: "conversation/r/1/i/2" }
              : undefined,
          ),
        connect: () => {
          const socket: BrowserSocket = {
            send: () => {},
            close: () => {},
            onopen: null,
            onmessage: null,
            onclose: null,
            onerror: null,
          };
          Queue.offerUnsafe(sockets, socket);
          return socket;
        },
      });
      yield* relay.ingestCall(browserCall("item.started", "conversation/s/1", "toolu_waiting"));
      yield* relay.ingestCall(browserCall("item.started", "conversation/s/1", "toolu_driving"));
      yield* relay.ingestCall(browserCall("item.started", "other/s/1", "toolu_elsewhere"));
      const frames = yield* Queue.unbounded<ZeropsBrowserStreamEvent>();
      yield* Stream.runForEach(yield* relay.subscribe, (event) =>
        event.type === "frame" ? Queue.offer(frames, event) : Effect.void,
      ).pipe(Effect.forkScoped);
      yield* Queue.take(holderReads);
      const socket = yield* Queue.take(sockets);
      socket.onopen?.();
      let seq = 0;
      const frameAs = (holder: string | undefined) =>
        Effect.gen(function* () {
          named = holder;
          yield* Queue.offer(holderChanges, undefined);
          yield* Queue.take(holderReads);
          seq += 1;
          socket.onmessage?.({
            data: JSON.stringify({ type: "frame", seq, data: "JPEG", metadata: {} }),
          });
          const frame = yield* Queue.take(frames);
          return frame.type === "frame" ? { callId: frame.callId, threadId: frame.threadId } : {};
        });
      const onNoCard = { callId: undefined, threadId: undefined };
      expect(yield* frameAs(undefined)).toEqual(onNoCard);
      expect(yield* frameAs("toolu_waiting")).toEqual(onNoCard);
      expect(yield* frameAs("toolu_elsewhere")).toEqual(onNoCard);
      expect(yield* frameAs("toolu_driving")).toEqual({
        callId: "conversation/r/1/i/2",
        threadId: "conversation",
      });
    }),
);

// witness: apps/server/src/zerops/ZeropsBrowserStream.ts | Effect.map((target) => [portFile, path.resolve(path.dirname(portFile), target)]), → Effect.map(() => [portFile]),
it.effect(
  "AC9: With the browser's port file a link, the relay watches the file it points to as well as the link, and a plain port file alone; breaks: a call that starts the browser behind zcp's link leaves its card on no browser for the whole call",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const link = path.join(root, "home", ".agent-browser", "default.stream");
      const target = path.join(root, "run", "zcp-browser", "default.stream");
      yield* fs.makeDirectory(path.dirname(link), { recursive: true });
      // zcp's link dangles while no browser runs.
      yield* fs.symlink(target, link);
      expect(yield* streamPortFiles(fs, path, link)).toEqual([link, target]);
      const plain = path.join(root, "plain.stream");
      yield* fs.writeFileString(plain, "4100");
      expect(yield* streamPortFiles(fs, path, plain)).toEqual([plain]);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/fileWrites.ts | return typeof value === "string" && value.trim().length > 0 ? value : null; → return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
it("AC5: A written file's path is kept exactly as the call named it, a leading space included", () => {
  const [write] = readFileWrites({
    toolName: "Write",
    input: { file_path: " /srv/a.md", content: "a" },
  });
  expect(write?.path).toBe(" /srv/a.md");
});

// witness: apps/server/src/activity/ActivityPayloadProjection.ts | payload.status === "completed" && (itemStatus === "failed" || itemStatus === "declined") → payload.status === "completed" && itemStatus === "declined"
it("AC6: A stored command or MCP tool call whose item failed keeps the status failed after projection, even when the call itself reported completed", () => {
  const stored = (
    id: string,
    itemType: string,
    item: Record<string, unknown>,
  ): OrchestrationThreadActivity => ({
    id: EventId.make(id),
    tone: "tool",
    kind: "tool.completed",
    summary: `Completed ${itemType}`,
    payload: {
      itemType,
      title: itemType,
      detail: `${itemType} detail`,
      status: "completed",
      requestKind: "command",
      data: { item },
    },
    turnId: TurnId.make(`turn-${id}`),
    createdAt: "2026-07-27T00:00:00.000Z",
  });
  for (const activity of [
    stored("failed-command", "command_execution", {
      command: "vp test run",
      exitCode: 1,
      status: "failed",
    }),
    stored("failed-mcp", "mcp_tool_call", {
      server: "simulator",
      tool: "build",
      arguments: {},
      status: "failed",
    }),
  ]) {
    const projected = projectActivityPayload(activity);
    expect((projected.payload as { status: unknown }).status).toBe("failed");
  }
});

/** The files a stored call names as changed, once projected. */
const filesOf = (itemType: string, data: Record<string, unknown>): unknown =>
  (
    projectActivityPayload({
      id: EventId.make(`files-${itemType}`),
      tone: "tool",
      kind: "tool.completed",
      summary: "Tool",
      payload: { itemType, status: "completed", data },
      turnId: null,
      createdAt: "2026-12-20T00:00:00.000Z",
    } as unknown as OrchestrationThreadActivity).payload as { data: { files?: unknown } }
  ).data.files;

// witness: apps/server/src/activity/ActivityPayloadProjection.ts | payload.itemType === "file_change" → payload.itemType !== "command_execution"
it("AC-READ-NO-FILE: A call that only opens, reads or searches names no changed file, though its input names a path", () => {
  const readers: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    // A read-only crewmate opening the app's root.
    ["mcp_tool_call", { toolName: "mcp__crew__crew_open_app", input: { path: "/" } }],
    ["dynamic_tool_call", { toolName: "Grep", input: { pattern: "status", path: "src" } }],
    [
      "dynamic_tool_call",
      { tool: "read", state: { status: "completed", input: { filePath: "src/app.ts" } } },
    ],
    [
      "dynamic_tool_call",
      { toolCallId: "call-1", kind: "read", locations: [{ path: "src/app.ts" }] },
    ],
  ];
  for (const [itemType, data] of readers) {
    expect(filesOf(itemType, data)).toBeUndefined();
  }
});

// witness: apps/server/src/activity/ActivityPayloadProjection.ts | for (const path of written === null ? [] : readFileWritePaths(written)) { → for (const path of [] as string[]) {
it("AC-EDIT-FILES: Every driver's edit names the files it changed", () => {
  const edits: ReadonlyArray<readonly [Record<string, unknown>, ReadonlyArray<string>]> = [
    [
      { toolName: "Edit", input: { file_path: "src/a.ts", old_string: "a", new_string: "b" } },
      ["src/a.ts"],
    ],
    [
      {
        item: {
          type: "fileChange",
          changes: [{ path: "src/b.ts", kind: { type: "update" }, diff: "@@ -1 +1 @@\n-a\n+b" }],
        },
      },
      ["src/b.ts"],
    ],
    [
      { tool: "edit", state: { input: { filePath: "src/c.ts", oldString: "a", newString: "b" } } },
      ["src/c.ts"],
    ],
    [
      {
        tool: "apply_patch",
        state: {
          input: {
            patchText: "*** Begin Patch\n*** Update File: src/d.ts\n@@\n-a\n+b\n*** End Patch",
          },
        },
      },
      ["src/d.ts"],
    ],
    [{ toolCallId: "call-2", kind: "edit", locations: [{ path: "src/e.ts" }] }, ["src/e.ts"]],
  ];
  for (const [data, files] of edits) {
    expect(filesOf("file_change", data)).toEqual(files.map((path) => ({ path })));
  }
});

// witness: apps/server/src/provider/claude/ClaudeToolItems.ts | if (normalized.startsWith("mcp__")) { → if (normalized.startsWith("mcp__crew__")) {
it("AC-MCP-NO-EDIT: A Claude MCP tool named for editing or deleting is an MCP call, never a file change", () => {
  for (const name of ["mcp__crew__crew_edit", "mcp__zerops__zerops_delete"]) {
    expect(classifyToolItemType(name, { path: "plan.md" })).toBe("mcp_tool_call");
  }
  expect(classifyToolItemType("Edit", { file_path: "src/a.ts" })).toBe("file_change");
});
