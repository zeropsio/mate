import { expect, it } from "@effect/vitest";
import {
  type CallResult,
  type ConversationAgent,
  ConversationId,
  EngineConversationFrame,
  type EngineSubscribeInput,
  ENGINE_WIRE_BUDGETS,
  type Item,
  MATE_ENGINE_PROTOCOLS,
  ProviderEvent,
  ProviderInstanceId,
  RequestId,
  RunId,
  SessionId,
  ThreadId,
  ZeropsUserId,
  zeropsSubjectOf,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";

import { mapToRuntimeEvents } from "../../provider/Layers/CodexAdapter.ts";
import { r, turn } from "../testing/fixtures.ts";
import { ana, makeEngineWorld, mate } from "../testing/pump/engineWorld.ts";
import { makeRecords } from "./records.ts";
import { ServedConversationFrame } from "./sentWindow.ts";

const agent: ConversationAgent = {
  instanceId: ProviderInstanceId.make("claude"),
  driver: "claudeAgent",
  model: "test-model",
  profile: { kind: "mate" },
};
const caller = {
  subject: zeropsSubjectOf(ZeropsUserId.make("ana")),
  environmentId: "env",
  epoch: 1,
};

/** The frames as they leave the server. */
const leaves = Schema.encodeUnknownEffect(
  Schema.toCodecJson(Schema.NonEmptyArray(ServedConversationFrame)),
);
/** The frames as a client reads them. */
const reads = Schema.decodeUnknownEffect(
  Schema.toCodecJson(Schema.NonEmptyArray(EngineConversationFrame)),
);

const inWorld = Effect.gen(function* () {
  const world = yield* makeEngineWorld({ driver: "claudeAgent" });
  yield* world.boot;
  const engine = yield* world.engine;
  yield* engine.assignAgent(mate, agent);
  const subscribe = engine.wire.subscribe(
    { conversationId: mate, protocol: MATE_ENGINE_PROTOCOLS.at(-1)! },
    caller,
  );
  /** An opening up to `synchronized`: its snapshot as it leaves. */
  const opens = Effect.gen(function* () {
    const frames = yield* subscribe.pipe(
      Stream.takeUntil((frame) => frame.type === "synchronized"),
      Stream.runCollect,
    );
    const sent = yield* leaves(frames);
    yield* reads(sent);
    return (sent as ReadonlyArray<Record<string, unknown>>).find(
      (frame) => frame.type === "snapshot",
    )!;
  });
  const forget = world.within(
    Effect.flatMap(SqlClient.SqlClient, (sql) => sql`DELETE FROM engine_run_sent`),
  );
  const kept = world.within(
    Effect.flatMap(
      SqlClient.SqlClient,
      (sql) => sql<{ readonly run_id: string }>`SELECT run_id FROM engine_run_sent ORDER BY 1`,
    ),
  );
  const call = (run: number, result: CallResult, state: "done" | "failed" = "done") =>
    Effect.gen(function* () {
      const session = (yield* world.sessionsOpen).find((row) => row.state === "open");
      yield* world.tell({
        _tag: "ProviderSignals",
        sessionId: SessionId.make(session!.session_id),
        signals: [
          {
            kind: "item-closed",
            turn: turn(run),
            key: `${turn(run)}.${result.toolName}`,
            body: {
              kind: "call",
              step: "mcp",
              tool: { name: result.toolName },
              words: null,
              state,
              endedAt: 1,
              result,
            },
          },
        ],
      });
    });
  return { world, subscribe, opens, forget, kept, call };
});

const continuing = Effect.gen(function* () {
  const scene = yield* inWorld;
  const { world, call } = scene;
  yield* world.tell({ _tag: "Send", text: "Check the build." });
  yield* call(1, { toolName: "zerops_logs", resultText: "Building" });
  yield* call(1, { toolName: "zerops_events", resultText: "Started" });
  yield* world.agent((provider, thread) =>
    provider.end(thread, { state: "failed", errorMessage: "Connection lost" }),
  );
  yield* world.tell({ _tag: "Send", text: "Try again.", continues: r(1) });
  const failLogs = Effect.gen(function* () {
    yield* call(2, { toolName: "zerops_logs", resultText: "Unavailable" }, "failed");
    yield* world.agent((provider, thread) => provider.finish(thread));
  });
  return { ...scene, failLogs };
});

// witness: apps/server/src/engine/wire/budget.ts | requests: records.requests, → requests: records.requests.map((r) => r.ask.kind === "approval" ? { ...r, ask: { ...r.ask, detail: cutUtf8(r.ask.detail, ENGINE_WIRE_BUDGETS.itemBytes) } } : r),
it.effect(
  "EW-APPROVAL: An approval carries the whole command whether the person opens the conversation before or after the agent asks",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, {
        ...agent,
        instanceId: ProviderInstanceId.make("codex"),
        driver: "codex",
      });
      yield* world.tell({
        _tag: "Send",
        text: "Check the branch.",
        settings: { runtimeMode: "approval-required" },
      });
      const input = { conversationId: mate, protocol: MATE_ENGINE_PROTOCOLS.at(-1)! };
      const open = (from: EngineSubscribeInput) =>
        engine.wire.subscribe(from, caller).pipe(
          Stream.takeUntil((frame) => frame.type === "synchronized"),
          Stream.runCollect,
          Effect.flatMap(leaves),
          Effect.flatMap(reads),
        );
      const [before] = yield* open(input);
      if (before.type !== "snapshot") throw new Error(before.type);
      const commands = [
        `echo ${"x".repeat(4_091)} && git push`,
        `echo ${"é".repeat(4_091)} && git push`,
      ];
      for (const [index, command] of commands.entries()) {
        const itemId = `call-${index}`;
        const event = yield* Schema.decodeUnknownEffect(ProviderEvent)({
          id: `ask-${index}`,
          kind: "request",
          provider: "codex",
          threadId: world.thread,
          createdAt: "2026-10-07T00:00:00.000Z",
          method: "item/commandExecution/requestApproval",
          turnId: "T1",
          itemId,
          requestId: `req-${index}`,
          requestKind: "command",
          payload: { threadId: world.thread, turnId: "T1", itemId, startedAtMs: 1, command },
        });
        const [ask] = mapToRuntimeEvents(event, event.threadId, undefined);
        if (ask?.type !== "request.opened") throw new Error(ask?.type);
        yield* world.agent((provider, thread) => provider.emit(ask.type, thread, { ...ask }));
      }

      const after = { epoch: before.epoch, origin: before.origin, seq: before.head };
      const changes = yield* open({ ...input, after });
      const [snapshot] = yield* open(input);
      if (snapshot.type !== "snapshot") throw new Error(snapshot.type);
      const expected = commands.map((detail) => ({
        state: "open",
        answerable: true,
        ask: { kind: "approval", detail },
      }));
      expect(changes.flatMap((f) => (f.type === "changes" ? f.requests : []))).toMatchObject(
        expected,
      );
      expect(snapshot.requests).toMatchObject(expected);
      const runId = snapshot.runs[0]!.id;
      expect(yield* engine.wire.readRun({ ...input, runId })).toMatchObject({ requests: expected });
      expect(yield* engine.wire.readEarlier({ ...input, beforeOrdinal: 2 })).toMatchObject({
        requests: expected,
      });
    }),
);

// witness: apps/server/src/engine/store/runTally.ts | yield* dropSentRun(sql, run); → yield* Effect.void;
it.effect(
  "EW-RUN-SENT: A finished run is kept as it is sent, and an opening after anything of it changed sends the window its records make now; breaks: a conversation opens on background work still running, an ask still open or a drawn screen missing, though the record has it",
  () =>
    Effect.gen(function* () {
      const { world, opens, forget, kept } = yield* inWorld;
      yield* world.tell({ _tag: "Send", text: "Build the menu." });
      const { work, ask } = yield* world.agent((provider, thread) =>
        Effect.gen(function* () {
          yield* provider.say(thread, "On it.");
          yield* provider.write(thread, "src/menu.ts", "export {}");
          yield* provider.zerops(thread, "zerops_browser", { url: "https://a.b" }, "look", "ok");
          const work = yield* provider.startWork(thread);
          const ask = yield* provider.ask(thread, "message-question");
          yield* provider.say(thread, "Done.");
          yield* provider.finish(thread);
          return { work, ask };
        }),
      );
      const first = yield* opens;
      const finished = yield* kept;
      expect(finished).toHaveLength(1);
      expect(yield* opens).toEqual(first);

      const run = RunId.make(finished[0]!.run_id);
      const [request] = yield* world.requests;
      expect(request, ask).toBeDefined();
      const changes = [
        [
          "dismiss",
          world.tell({ _tag: "Dismiss", requestId: RequestId.make(request!.request_id) }),
        ],
        ["work ends", world.agent((provider, thread) => provider.endWork(thread, work))],
        ["another run", world.tell({ _tag: "Send", text: "And the footer." })],
        ["stopped", world.tell({ _tag: "Stop" })],
      ] as const;
      let before = first;
      for (const [change, act] of changes) {
        yield* act;
        const after = yield* opens;
        yield* forget;
        expect(after, change).toEqual(yield* opens);
        expect(after, change).not.toEqual(before);
        before = after;
      }
      expect((before.runs as ReadonlyArray<{ readonly id: string }>).map(({ id }) => id)).toContain(
        run,
      );
      expect(JSON.stringify(before).length).toBeLessThan(ENGINE_WIRE_BUDGETS.snapshotBytes);

      yield* forget;
      yield* world.within(
        Effect.flatMap(
          SqlClient.SqlClient,
          (sql) => sql`
            CREATE TRIGGER disk_full BEFORE INSERT ON engine_run_sent
            BEGIN SELECT RAISE(ABORT, 'disk full'); END
          `,
        ),
      );
      const unkept = yield* opens;
      expect(unkept.items, "nothing can be kept").toEqual(before.items);
    }),
);

// witness: apps/server/src/engine/wire/records.ts | const transaction = yield* Transaction; → const transaction = Transaction.of({ run: (effect) => effect });
it.effect(
  "EW-HEIGHT: A reopened page uses its new height, and a failed cache invalidation leaves both the measurement and the kept run intact",
  () =>
    Effect.gen(function* () {
      const { world, call, opens, kept, forget } = yield* inWorld;
      const { wire } = yield* world.engine;
      yield* world.tell({ _tag: "Send", text: "Publish the plan." });
      yield* call(1, {
        toolName: "zerops_publish_page",
        page: {
          title: "Plan",
          bytes: 13,
          publishedAt: 1,
          asset: {
            id: "asset-3",
            threadId: ThreadId.make("mate/s/1"),
            ownerId: "call-1",
            name: "plan.html",
            provenance: "capture",
            original: {
              status: "ready",
              digest: "b".repeat(64),
              mimeType: "text/html",
              sizeBytes: 13,
            },
          },
        },
      });
      yield* world.agent((provider, thread) => provider.finish(thread));
      const [first] = yield* reads([yield* opens]);
      if (first.type !== "snapshot") throw new Error(first.type);
      const itemId = first.items.find((item) => item.kind === "call")!.id;
      const record = (height: number) =>
        wire.recordPageHeight({
          protocol: MATE_ENGINE_PROTOCOLS.at(-1)!,
          conversationId: mate,
          itemId,
          width: 640,
          height,
        });
      expect(yield* kept).toHaveLength(1);
      expect(yield* record(320)).toEqual({ _tag: "Recorded" });
      const measured = yield* opens;
      expect(measured.items).toMatchObject([
        { kind: "person" },
        { id: itemId, result: { page: { heights: [[640, 320]] } } },
      ]);
      expect(yield* opens).toEqual(measured);
      yield* forget;
      expect(yield* opens).toEqual(measured);
      const sql = yield* world.within(SqlClient.SqlClient);
      yield* sql`CREATE TRIGGER keep_height AFTER DELETE ON engine_run_sent
        BEGIN SELECT RAISE(ABORT, 'cannot invalidate'); END`;
      expect((yield* Effect.exit(record(480)))._tag).toBe("Failure");
      expect(yield* kept).toEqual([{ run_id: r(1) }]);
      expect(yield* sql`SELECT width, height FROM engine_page_height`).toEqual([
        { width: 640, height: 320 },
      ]);
    }),
);

// witness: apps/server/src/engine/wire/sentRuns.ts | const transaction = yield* Transaction; → const transaction = Transaction.of({ run: (effect) => effect });
it.effect(
  "EW-KEEPBATCH: If keeping the second run fails, the conversation opens with both runs and caches neither",
  () =>
    Effect.gen(function* () {
      const { world, opens, kept } = yield* inWorld;
      for (const text of ["Build the menu.", "Add the footer."]) {
        yield* world.tell({ _tag: "Send", text });
        yield* world.agent((provider, thread) => provider.finish(thread));
      }
      const sql = yield* world.within(SqlClient.SqlClient);
      yield* sql`CREATE TRIGGER full_after_one BEFORE INSERT ON engine_run_sent
        WHEN EXISTS (SELECT 1 FROM engine_run_sent)
        BEGIN SELECT RAISE(ABORT, 'disk full'); END`;
      expect((yield* opens).runs).toMatchObject([
        { id: r(1), state: "ended" },
        { id: r(2), state: "ended" },
      ]);
      expect(yield* kept).toEqual([]);
    }),
);

// witness: apps/server/src/engine/wire/sentRuns.ts | !sameTools(cards.failed, failed) → sameTools(cards.failed, failed)
it.effect(
  "EW-RECARDS: If a tool fails in a continuation, the conversation opens through a failed card update and shows the earlier result on retry",
  () =>
    Effect.gen(function* () {
      const { world, opens, failLogs } = yield* continuing;
      const sql = yield* world.within(SqlClient.SqlClient);
      const card = Effect.gen(function* () {
        const [frame] = yield* reads([yield* opens]);
        if (frame.type !== "snapshot") throw new Error(frame.type);
        return frame.runs.find((run) => run.id === r(1))!.summary.cards;
      });
      expect(yield* card).toEqual({ items: [], more: false });
      yield* failLogs;
      expect(yield* sql`SELECT run_id FROM engine_run_sent WHERE cards_json IS NOT NULL`).toEqual([
        { run_id: r(1) },
      ]);
      yield* sql`CREATE TRIGGER no_cards BEFORE UPDATE OF cards_json ON engine_run_sent
        WHEN OLD.run_id = 'mate/r/1' BEGIN SELECT RAISE(ABORT, 'disk full'); END`;
      expect(yield* card).toBeUndefined();
      yield* sql`DROP TRIGGER no_cards`;
      expect(yield* card).toMatchObject({
        items: [{ result: { toolName: "zerops_logs", resultText: "Building" } }],
        more: false,
      });
    }),
);

// witness: apps/server/src/engine/store/WindowItems.ts | options.tools === undefined → !options.tools?.length
it.effect(
  "EW-RUNPAGE: Run pages start at either end and an empty tool list keeps only results for tools that failed across the card",
  () =>
    Effect.gen(function* () {
      const { world, failLogs } = yield* continuing;
      yield* failLogs;
      const { wire } = yield* world.engine;
      const input = { protocol: MATE_ENGINE_PROTOCOLS.at(-1)!, conversationId: mate, runId: r(1) };
      const logs = { result: { toolName: "zerops_logs" } };
      const events = { result: { toolName: "zerops_events" } };
      expect(yield* wire.readRun({ ...input, afterSeq: 0, limit: 2 })).toMatchObject({
        items: [{ kind: "person" }, logs],
        more: true,
      });
      const outcome = { ...input, only: "outcome" } as const;
      const all = yield* wire.readRun(outcome);
      expect(all).toMatchObject({ items: [logs, events], more: false });
      if (all._tag !== "Page") throw new Error(all._tag);
      const beforeSeq = all.items[1]!.seq;
      expect(yield* wire.readRun({ ...input, beforeSeq, limit: 1 })).toMatchObject({
        items: [logs],
        more: true,
      });
      expect(yield* wire.readRun({ ...outcome, tools: [] })).toMatchObject({
        items: [logs],
        more: false,
      });
    }),
);

// witness: apps/server/src/engine/store/WindowItems.ts | AND rev > ${head} AND opened_seq <= ${head} → AND rev > ${head} AND opened_seq > ${head}
it.effect(
  "EW-OPENKEY: An answer that closes after the opening snapshot keeps its stream key for the delayed live subscription",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      const records = yield* world.within(makeRecords);
      yield* world.tell({ _tag: "Send", text: "Tell me a story." });
      yield* world.agent((provider, thread) => provider.stream(thread, "a1", "Once upon "));
      const [frame] = yield* reads([yield* opens]);
      if (frame.type !== "snapshot") throw new Error(frame.type);
      const note = frame.items.find((item) => item.kind === "note")!;
      yield* world.agent((provider, thread) => provider.finish(thread));
      expect(yield* world.items(r(1))).toContainEqual(
        expect.objectContaining({ item_id: note.id, state: "closed" }),
      );
      expect(yield* records.openItemKeys(mate, frame.head)).toContainEqual({
        item_id: note.id,
        live_key: `${turn(1)}.i1`,
      });
    }),
);

// witness: apps/server/src/engine/store/WindowItems.ts | AND said.opened_seq > asked.opened_seq → AND said.opened_seq < asked.opened_seq
it.effect(
  "EW-ANSWERED: An opening sends, of a finished run, the Mate's words that answered each message sent into it, and none of its other words but its last; breaks: a question asked while the Mate worked stands without its answer once the page is loaded again",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      const says = (...words: ReadonlyArray<string>) =>
        world.agent((provider, thread) =>
          Effect.forEach(words, (text) =>
            Effect.andThen(provider.say(thread, text), provider.write(thread, "src/a.ts", text)),
          ),
        );
      const steers = (text: string) =>
        world.tell({ _tag: "Steer", runId: RunId.make(`${mate}/r/1`), text });
      yield* world.tell({ _tag: "Send", text: "Build the menu." });
      yield* says("On it.", "Reading first.");
      yield* steers("How long will it take?");
      yield* steers("And why?");
      yield* says("Two minutes: it builds twice.", "Now the styles.");
      yield* steers("Is it blue?");
      yield* says("Yes, blue.", "One more file.");
      yield* world.agent((provider, thread) =>
        Effect.andThen(provider.say(thread, "The menu stands."), provider.finish(thread)),
      );
      const items = (yield* opens).items as ReadonlyArray<Record<string, unknown>>;
      expect(items.map(({ text }) => text)).toEqual([
        "Build the menu.",
        "How long will it take?",
        "And why?",
        "Two minutes: it builds twice.",
        "Is it blue?",
        "Yes, blue.",
        "The menu stands.",
      ]);
    }),
);

// witness: apps/server/src/engine/wire/budget.ts | new TextDecoder("utf-8", { ignoreBOM: true }) → new TextDecoder()
it.effect(
  "EW-UTF: A detail read preserves complete characters at both ends of a message range",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      const { wire } = yield* world.engine;
      const text = "a".repeat(17_997) + "\uFEFF\uFFFD";
      yield* world.tell({ _tag: "Send", text });
      const [frame] = yield* reads([yield* opens]);
      if (frame.type !== "snapshot") throw new Error(frame.type);
      const input = {
        protocol: MATE_ENGINE_PROTOCOLS.at(-1)!,
        conversationId: mate,
        itemId: frame.items[0]!.id,
        part: "text",
      };
      const whole = yield* wire.readDetail(input);
      expect(whole).toMatchObject({ to: 18_003, total: 18_003 });
      const end = yield* wire.readDetail({ ...input, range: { from: 17_997 } });
      expect(end).toMatchObject({ from: 17_997, to: 18_003, text: "\uFEFF\uFFFD" });
      const inside = yield* wire.readDetail({ ...input, range: { from: 17_998 } });
      expect(inside).toMatchObject({ from: 18_000, to: 18_003, text: "\uFFFD" });
      const start = yield* wire.readDetail({ ...input, range: { from: 0, bytes: 17_999 } });
      expect(start).toMatchObject({ from: 0, to: 17_997, text: "a".repeat(17_997) });
    }),
);

// witness: apps/server/src/engine/wire/records.ts | membership: required, → membership: optionalWork,
it.effect(
  "EW-ANSWER-BUDGET: If one run exceeds the opening budget, every question and reply can still be read in full after reload",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      const { wire } = yield* world.engine;
      const runId = RunId.make(`${mate}/r/1`);
      const protocol = MATE_ENGINE_PROTOCOLS.at(-1)!;
      const words = ["Check the notes."];
      const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
      const check = (items: ReadonlyArray<Item>) =>
        Effect.gen(function* () {
          const messages = items.filter((item) => item.kind === "person" || item.kind === "note");
          expect(messages).toHaveLength(words.length);
          for (const [index, item] of messages.entries()) {
            const expected = words[index]!;
            if (item.cut === undefined) expect(item.text).toBe(expected);
            else {
              expect(item.cut).toEqual({
                part: "text",
                total: new TextEncoder().encode(expected).length,
              });
              const detail = yield* wire.readDetail({
                protocol,
                conversationId: mate,
                itemId: item.id,
                part: item.cut.part,
              });
              expect(detail).toMatchObject({ _tag: "Detail", text: expected });
            }
          }
        });
      const reload = Effect.gen(function* () {
        const snapshot = yield* opens;
        const [frame] = yield* reads([snapshot]);
        if (frame.type !== "snapshot") throw new Error(frame.type);
        yield* check(frame.items);
        expect(bytes(snapshot)).toBeLessThanOrEqual(ENGINE_WIRE_BUDGETS.snapshotBytes);
      });
      yield* world.tell({ _tag: "Send", text: words[0]! });
      for (let i = 1; i <= 16; i++) {
        const question = `Question ${i}?`.padEnd(16_384, "q");
        const answer = `Answer ${i}.`.padEnd(16_384, i === 9 ? "é" : "a");
        words.push(question, answer);
        yield* world.tell({ _tag: "Steer", runId, text: question });
        yield* world.agent((provider, thread) =>
          Effect.andThen(provider.say(thread, answer), provider.write(thread, "notes.md", "ok")),
        );
        if (i === 8) yield* reload;
      }
      words.push("Done.");
      yield* world.agent((provider, thread) =>
        Effect.andThen(provider.say(thread, "Done."), provider.finish(thread)),
      );
      yield* reload;
      yield* reload;
      const page = yield* wire.readEarlier({ protocol, conversationId: mate, beforeOrdinal: 2 });
      if (page._tag !== "Page") throw new Error(page._tag);
      yield* check(page.items);
      expect(bytes(page)).toBeLessThanOrEqual(ENGINE_WIRE_BUDGETS.earlierBytes);
    }),
);

// witness: apps/server/src/engine/wire/EngineWire.ts | keyToItem.set(row.live_key, row.item_id as ItemId); → continue;
it.effect(
  "EW-OPEN-WRITING: A conversation opened while its answer is being written sends its messages first and goes on with the answer's text; breaks: an answer opened half written stays at what it held, or opens under a second message",
  () =>
    Effect.gen(function* () {
      const { world, subscribe } = yield* inWorld;
      yield* world.tell({ _tag: "Send", text: "Tell me a story." });
      yield* world.agent((provider, thread) => provider.stream(thread, "a1", "Once upon "));
      const frames: Array<Record<string, unknown>> = [];
      const reading = yield* subscribe.pipe(
        Stream.runForEach((frame) => Effect.sync(() => frames.push({ ...frame }))),
        Effect.forkChild,
      );
      yield* world.settle;
      yield* world.agent((provider, thread) => provider.stream(thread, "a1", "a time"));
      yield* world.advance(1_000);
      yield* Fiber.interrupt(reading);
      const types = frames.map(({ type }) => type);
      expect(types.slice(0, 3)).toEqual(["snapshot", "context.cleared", "synchronized"]);
      const note = (
        frames[0]!["sent"] as {
          readonly items: ReadonlyArray<{ readonly id: string; readonly kind: string }>;
        }
      ).items.find((item) => item.kind === "note");
      expect(frames.slice(3)).toEqual([
        { type: "live.open", itemId: note!.id, stream: "text", text: "Once upon " },
        { type: "live.append", itemId: note!.id, stream: "text", offset: 10, text: "a time" },
      ]);
    }),
);

// witness: apps/server/src/engine/domain/decide.signals.ts |         ...(signal.native === undefined ? {} : { native: signal.native }), →         ...{},
it.effect(
  "EW-WORK-NATIVE: A background job its agent names by an id of its own is sent with that id, though no call of it is linked, so a client finds the command whose output named the job; breaks: an engine Mate's job that ended reads as running on its command's line",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      yield* world.tell({ _tag: "Send", text: "Run the tests in the background." });
      yield* world.agent((provider, thread) =>
        Effect.gen(function* () {
          yield* provider.emit("task.started", thread, {
            payload: { taskId: "bj1", taskType: "local_bash", description: "Run the tests" },
          });
          yield* provider.say(thread, "Running.");
          yield* provider.finish(thread);
        }),
      );
      const items = (yield* opens).items as ReadonlyArray<Record<string, unknown>>;
      expect(items.filter((item) => item["kind"] === "work").map((item) => item["native"])).toEqual(
        ["bj1"],
      );
    }),
);

// witness: apps/server/src/engine/wire/EngineWire.ts | run.wantsCards && !whole(run) → run.wantsCards
it.effect(
  "EW-CARD-WHOLE: An opening that sends every item of a finished run, its background job and the call that started it among them, sends no card results of it beside them; breaks: the job and its call go twice, and an older run's results no longer fit and are read after",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      yield* world.tell({ _tag: "Send", text: "Watch the build." });
      yield* world.agent((provider, thread) =>
        Effect.gen(function* () {
          const toolUseId = yield* provider.zerops(thread, "zerops_logs", {}, "logs", "ok");
          yield* provider.emit("task.started", thread, {
            payload: {
              taskId: "watch",
              taskType: "local_bash",
              description: "Watch the build",
              toolUseId,
            },
          });
          yield* provider.say(thread, "Watching.");
          yield* provider.finish(thread);
        }),
      );
      const cardsOf = Effect.map(opens, ({ runs }) =>
        (runs as ReadonlyArray<{ readonly summary: Record<string, unknown> }>).map(
          ({ summary }) => summary["cards"],
        ),
      );
      expect(yield* cardsOf).toEqual([undefined]);
      yield* world.tell({ _tag: "Send", text: "And write the notes." });
      yield* world.agent((provider, thread) =>
        Effect.gen(function* () {
          yield* provider.write(thread, "notes.md", "# Notes");
          yield* provider.say(thread, "Written.");
          yield* provider.finish(thread);
        }),
      );
      expect(yield* cardsOf).toEqual([undefined, expect.objectContaining({ more: false })]);
    }),
);

// witness: apps/server/src/engine/store/ConversationRows.ts | AND type = 'ConversationArchived' ORDER BY seq DESC LIMIT 1 → AND type = 'ConversationArchived' ORDER BY seq ASC LIMIT 1
it.effect(
  "EW-REARCHIVE: The archive lists only conversations still archived and dates each by its latest archive",
  () =>
    Effect.gen(function* () {
      const { world } = yield* inWorld;
      const engine = yield* world.engine;
      const other = ConversationId.make("other");
      yield* engine.assignAgent(other, agent);
      for (const id of [mate, other]) {
        yield* world.tell({ _tag: "Archive" }, ana, id);
        yield* world.tell({ _tag: "Unarchive" }, ana, id);
      }
      yield* world.advance(1_000);
      yield* world.tell({ _tag: "Archive" });
      const listed = yield* engine.wire.readArchived(MATE_ENGINE_PROTOCOLS.at(-1)!);
      expect(listed.map(({ view, archivedAt }) => [view.conversationId, archivedAt])).toEqual([
        [mate, "1970-01-01T00:00:01.000Z"],
      ]);
    }),
);
