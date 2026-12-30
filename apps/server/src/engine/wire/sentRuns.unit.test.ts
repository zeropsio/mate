import { expect, it } from "@effect/vitest";
import {
  CommandId,
  ChatImageAttachment,
  type ConversationAgent,
  EngineConversationFrame,
  type EngineSubscribeInput,
  ENGINE_WIRE_BUDGETS,
  type Item,
  MATE_ENGINE_PROTOCOLS,
  ProviderEvent,
  ProviderInstanceId,
  RequestId,
  RunId,
  runId,
  ZeropsUserId,
  zeropsSubjectOf,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";

import { mapToRuntimeEvents } from "../../provider/Layers/CodexAdapter.ts";
import { makeEngineWorld, mate } from "../testing/pump/engineWorld.ts";
import { makeEngineWire } from "./EngineWire.ts";
import { PicturesRefused } from "../ports.ts";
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
  return { world, subscribe, opens, forget, kept };
});

// witness: apps/server/src/engine/wire/EngineWire.ts | !duplicate → true
it.effect(
  "EW-CLAIM: A send that loses its claim to settlement or a repeat releases only its own copy and retries after upload removal hear the winner",
  () =>
    Effect.gen(function* () {
      const { world } = yield* inWorld;
      const winner = (yield* world.engine).wire;
      const picture = ChatImageAttachment.make({
        type: "image",
        id: "upload",
        name: "screen.png",
        mimeType: "image/png",
        sizeBytes: 30,
      });
      const message = (id: string) => ({
        protocol: 1,
        conversationId: mate,
        commandId: CommandId.make(id),
        text: "ship",
        attachments: [picture],
      });
      const released: string[] = [];
      for (const id of ["closed", "repeat", "removed", "missed"]) {
        const input = message(id);
        let removed = false;
        const wire = yield* world.within(
          makeEngineWire({
            pictures: {
              claim: () =>
                Effect.gen(function* () {
                  if (removed) return yield* new PicturesRefused({ message: "removed" });
                  removed = true;
                  if (id === "closed") yield* winner.settle(input, caller).pipe(Effect.orDie);
                  if (id === "repeat" || id === "removed")
                    yield* winner.send(input, caller).pipe(Effect.orDie);
                  if (id === "removed") return yield* new PicturesRefused({ message: "removed" });
                  return [{ ...picture, id }];
                }),
              release: (copies) =>
                Effect.sync(() => {
                  for (const copy of copies) released.push(copy.id);
                }),
            },
          }),
        );
        if (id === "missed") {
          const missed = yield* wire.steer({ ...input, runId: runId(mate, 2) }, caller);
          expect(missed).toMatchObject({ rejection: { reason: "run-not-running" } });
          const fallback = message("missed#next");
          const sent = yield* winner.send(fallback, caller);
          expect(sent._tag).toBe("Accepted");
          expect(yield* wire.send(fallback, caller)).toEqual(sent);
          continue;
        }
        const result = yield* wire.send(input, caller);
        expect(result).toMatchObject(
          id === "closed" ? { rejection: { reason: "never-arrived" } } : { _tag: "Accepted" },
        );
        expect(yield* wire.send(input, caller)).toEqual(result);
        if (id !== "closed")
          expect(yield* wire.send({ ...input, text: "changed" }, caller)).toMatchObject({
            rejection: { reason: "other-words" },
          });
      }
      expect(released).toEqual(["closed", "repeat", "missed"]);
      const queued = runId(mate, 2);
      expect(
        yield* winner.stop({ ...message(queued), withdraw: true, runId: queued }, caller),
      ).toMatchObject({ rejection: { reason: "never-arrived" } });
      expect((yield* world.runs).find((run) => run.run_id === queued)?.state).toBe("queued");
    }),
);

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

// witness: apps/server/src/engine/wire/records.ts | AND said.opened_seq > asked.opened_seq → AND said.opened_seq < asked.opened_seq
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

// witness: apps/server/src/engine/wire/records.ts | item.preview.length < item.length → false
it.effect(
  "EW-THOUGHTS: A thought longer than its preview comes whole with the records that carry it, opened, resumed or read as a run's work; breaks: opening a run's work asks the Mate again for each of its long thoughts",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      const { wire } = yield* world.engine;
      const input = { protocol: MATE_ENGINE_PROTOCOLS.at(-1)!, conversationId: mate };
      const thought = "Reading how the menu is built. ".repeat(40);
      const previews = (items: ReadonlyArray<Item>) =>
        items.flatMap((item) => (item.kind === "thought" ? [item.preview] : []));
      yield* world.tell({ _tag: "Send", text: "Build the menu." });
      const [before] = yield* reads([yield* opens]);
      if (before.type !== "snapshot") throw new Error(before.type);
      yield* world.agent((provider, thread) =>
        Effect.gen(function* () {
          yield* provider.think(thread, "t1", thought);
          yield* provider.emit("item.completed", thread, {
            itemId: "t1",
            payload: { itemType: "reasoning", status: "completed" },
          });
        }),
      );
      const [working] = yield* reads([yield* opens]);
      if (working.type !== "snapshot") throw new Error(working.type);
      expect(previews(working.items), "opened").toEqual([thought]);
      const after = { epoch: before.epoch, origin: before.origin, seq: before.head };
      const resumed = yield* wire.subscribe({ ...input, after }, caller).pipe(
        Stream.takeUntil((frame) => frame.type === "synchronized"),
        Stream.runCollect,
        Effect.flatMap(leaves),
        Effect.flatMap(reads),
      );
      expect(
        previews(resumed.flatMap((frame) => (frame.type === "changes" ? frame.items : []))),
        "resumed",
      ).toEqual([thought]);
      yield* world.agent((provider, thread) =>
        Effect.andThen(provider.say(thread, "Done."), provider.finish(thread)),
      );
      const page = yield* wire.readRun({
        ...input,
        runId: RunId.make(`${mate}/r/1`),
        afterSeq: 0,
      });
      if (page._tag !== "Page") throw new Error(page._tag);
      expect(previews(page.items), "read").toEqual([thought]);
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

// witness: apps/server/src/engine/wire/EngineWire.ts | summary: { ...run.summary, cards }, → summary: run.summary,
it.effect(
  "EW-EARLIER-CARDS: Earlier turns come with what their closed cards draw, as an opening's do; breaks: loading earlier turns asks the Mate once more for each of them",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      const { wire } = yield* world.engine;
      for (const file of ["one.md", "two.md", "three.md"]) {
        yield* world.tell({ _tag: "Send", text: `Write ${file}.` });
        yield* world.agent((provider, thread) =>
          Effect.gen(function* () {
            yield* provider.zerops(thread, "zerops_logs", {}, file, "ok");
            yield* provider.write(thread, file, "# Notes");
            yield* provider.say(thread, "Written.");
            yield* provider.finish(thread);
          }),
        );
      }
      const [opening] = yield* reads([yield* opens]);
      if (opening.type !== "snapshot") throw new Error(opening.type);
      const page = yield* wire.readEarlier({
        protocol: MATE_ENGINE_PROTOCOLS.at(-1)!,
        conversationId: mate,
        beforeOrdinal: 3,
      });
      if (page._tag !== "Page") throw new Error(page._tag);
      const cards = page.runs.map((run) => run.summary.cards);
      expect(cards.map((card) => card?.more)).toEqual([false, false]);
      expect(cards).toEqual(opening.runs.slice(0, 2).map((run) => run.summary.cards));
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

// witness: apps/server/src/engine/wire/EngineWire.ts | [...(yield* pinned), ...returnedItems(state)], → yield* pinned,
it.effect(
  "EW-RETURNED: An opening carries a message whose words came back though its turn is older than the window, until a composer took it; breaks: the author's words are lost on another device once ten turns passed",
  () =>
    Effect.gen(function* () {
      const { world, opens } = yield* inWorld;
      const answers = world.agent((provider, thread) =>
        Effect.andThen(provider.say(thread, "Done."), provider.finish(thread)),
      );
      const returned = () =>
        Effect.map(opens, (frame) =>
          (frame.items as ReadonlyArray<Record<string, unknown>>).filter(({ back }) => back),
        );
      yield* world.tell({ _tag: "Send", text: "Build the menu." });
      yield* world.tell({ _tag: "Send", text: "And the footer." });
      yield* world.tell({ _tag: "Withdraw", runId: RunId.make(`${mate}/r/2`) });
      yield* answers;
      for (let turn = 0; turn < ENGINE_WIRE_BUDGETS.windowGroups + 1; turn += 1) {
        yield* world.tell({ _tag: "Send", text: `More ${turn}` });
        yield* answers;
      }
      const opening = yield* opens;
      expect(
        (opening.runs as ReadonlyArray<{ readonly id: string }>).map(({ id }) => id),
      ).not.toContain(`${mate}/r/2`);
      expect(yield* returned()).toMatchObject([
        { text: "And the footer.", back: { why: "withdrawn" } },
      ]);
      yield* world.tell({ _tag: "TakeBack", itemId: `${mate}/r/2/i/1` as never });
      expect(yield* returned()).toEqual([]);
    }),
);
