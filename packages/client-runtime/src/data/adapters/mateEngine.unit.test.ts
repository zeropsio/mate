import type { Cause } from "effect";
import type {
  EngineConversationFrame,
  EngineCursor,
  EngineDetail,
  EnginePage,
  ItemId,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { AtomRegistry } from "effect/reactivity";
import {
  callItem,
  engineHeader,
  engineRun,
  noteItem,
  personItem,
} from "../__fixtures__/mateEngine.ts";
import { settle } from "../__fixtures__/zeropsWire.ts";
import { ENGINE_LIVE_POLICY, makeEngineLiveText } from "../engineLive.ts";
import {
  engineConversationId,
  engineConversationLink,
  engineFactId,
  type EngineConversationKey,
} from "../families/mateEngine.ts";
import { engineThread } from "../projections/mateEngine.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import type { StreamFault } from "../streamMachine.ts";
import { makeMateEngineConversations } from "./mateEngine.ts";

const ENV = "env-ada";
const ada: EngineConversationKey = { environmentId: ENV, conversationId: "thread-ada" };
const run1 = "thread-ada/r/1";
const run2 = "thread-ada/r/2";

const snapshot = (
  patch: Partial<Extract<EngineConversationFrame, { type: "snapshot" }>> = {},
): EngineConversationFrame =>
  ({
    type: "snapshot",
    protocol: 1,
    epoch: 4,
    origin: "origin-a",
    head: 12,
    header: engineHeader("thread-ada"),
    runs: [engineRun("thread-ada", 1, { rev: 9 })],
    items: [personItem(run1, 1, "Deploy the api"), noteItem(run1, 2, "Deployed.", { rev: 9 })],
    requests: [],
    window: { oldestOrdinal: 1, earlier: false },
    ...patch,
  }) as EngineConversationFrame;

const changes = (
  from: number,
  to: number,
  patch: Partial<Extract<EngineConversationFrame, { type: "changes" }>> = {},
): EngineConversationFrame =>
  ({
    type: "changes",
    epoch: 4,
    from,
    to,
    runs: [],
    items: [],
    requests: [],
    ...patch,
  }) as EngineConversationFrame;

const synchronized = (head: number, epoch = 4): EngineConversationFrame => ({
  type: "synchronized",
  epoch,
  head,
});

type Detailer = (
  key: unknown,
  itemId: string,
  part: string,
  from: number,
) => Effect.Effect<EngineDetail, StreamFault>;

function rig(
  readDetail: Detailer = () => Effect.fail({ outcome: "transient", message: "no details" }),
  onReadRun: (runId: string) => void = () => undefined,
  runPage: Effect.Effect<EnginePage, StreamFault> = Effect.fail({
    outcome: "transient",
    message: "no pages",
  }),
  earlierPage: Effect.Effect<EnginePage, StreamFault> = Effect.fail({
    outcome: "transient",
    message: "no pages",
  }),
) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const timers = new Map<number, () => void>();
  let nextTimer = 0;
  const setTimer = (callback: () => void) => {
    const handle = nextTimer++;
    timers.set(handle, callback);
    return handle;
  };
  const clearTimer = (handle: unknown) => void timers.delete(handle as number);
  const live = makeEngineLiveText({ policy: ENGINE_LIVE_POLICY, setTimer, clearTimer });
  const opens: Array<{
    readonly after: EngineCursor | null;
    readonly frames: Queue.Queue<EngineConversationFrame, StreamFault | Cause.Done>;
  }> = [];
  let access: ((fault: StreamFault | null) => void) | null = null;
  const conversations = makeMateEngineConversations({
    store,
    live,
    setTimer,
    clearTimer,
    wire: {
      subscribe: (_key, after) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const frames = yield* Queue.unbounded<
              EngineConversationFrame,
              StreamFault | Cause.Done
            >();
            opens.push({ after, frames });
            return Stream.fromQueue(frames);
          }),
        ),
      subscribeRows: () => Stream.empty,
      readEarlier: () => earlierPage,
      readRun: (_key, runId) =>
        Effect.suspend(() => {
          onReadRun(runId);
          return runPage;
        }),
      readDetail,
      watch: (_environmentId, receive) =>
        Effect.sync(() => {
          access = receive;
        }),
    },
  });
  const send = (...frames: ReadonlyArray<EngineConversationFrame>) =>
    Effect.gen(function* () {
      for (const frame of frames) Queue.offerUnsafe(opens.at(-1)!.frames, frame);
      yield* settle;
    });
  const read = () => readsOfState(store.state());
  const item = (id: string) => read().fact("mateEngineItem", engineFactId(ENV, id));
  return {
    live,
    conversations,
    opens,
    send,
    read,
    item,
    deny: (fault: StreamFault) => access?.(fault),
    allow: () => access?.(null),
    close: () => {
      conversations.close();
      store.close();
      registry.dispose();
    },
  };
}

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | wire.subscribe(key, cursors.get(id) ?? null) → wire.subscribe(key, cursors.get(key.conversationId) ?? null)
it.effect(
  "AD15: A Mate's conversation whose subscription drops resumes from its cursor, keeping what it held",
  () =>
    Effect.gen(function* () {
      const r = rig();
      r.conversations.hold(ada);
      yield* settle;
      yield* r.send(snapshot(), synchronized(12));
      yield* Queue.fail(r.opens[0]!.frames, { outcome: "transient", message: "socket closed" });
      yield* settle;
      expect(r.item(`${run1}/i/2`).kind).toBe("known");
      r.conversations.retry(ada);
      yield* settle;
      expect(r.opens.at(-1)!.after).toEqual({ epoch: 4, origin: "origin-a", seq: 12 });
      yield* r.send(changes(12, 12, { epoch: 5 }), synchronized(12, 5));
      expect(r.conversations.cursor(ada)).toEqual({ epoch: 5, origin: "origin-a", seq: 12 });
      expect(r.item(`${run1}/i/2`).kind).toBe("known");
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | case "reset": → case "reset": if (frame.reason === "gap") return Effect.fail(RESUBSCRIBE);
it.effect(
  "AD16: A reset makes a conversation forget what it held, then take the next snapshot whole",
  () =>
    Effect.gen(function* () {
      const r = rig();
      r.conversations.hold(ada);
      yield* settle;
      yield* r.send(snapshot(), synchronized(12));
      yield* r.send(
        { type: "reset", reason: "gap" },
        snapshot({
          head: 40,
          runs: [engineRun("thread-ada", 2, { rev: 40 })],
          items: [personItem(run2, 1, "Later", { rev: 40 })],
        }),
      );
      expect(r.item(`${run1}/i/2`).kind).toBe("unknown");
      expect(r.item(`${run2}/i/1`)).toMatchObject({ value: { text: "Later" } });
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | cursor.origin !== frame.origin || frame.epoch < cursor.epoch → cursor.origin !== frame.origin && frame.epoch < cursor.epoch
it.effect(
  "AD17: A snapshot from another sequence space or an older epoch makes a conversation forget what it held first",
  () =>
    Effect.gen(function* () {
      for (const other of [{ origin: "origin-b" }, { epoch: 3 }]) {
        const r = rig();
        r.conversations.hold(ada);
        yield* settle;
        yield* r.send(snapshot(), synchronized(12));
        yield* r.send(
          snapshot({
            ...other,
            head: 3,
            runs: [engineRun("thread-ada", 2, { rev: 3 })],
            items: [personItem(run2, 1, "Restored", { rev: 3 })],
          }),
        );
        expect(r.item(`${run1}/i/2`).kind).toBe("unknown");
        expect(r.item(`${run2}/i/1`)).toMatchObject({ value: { text: "Restored" } });
        r.close();
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | live.forget(key); → live.forget({ ...key, conversationId: key.environmentId });
it.effect("AD18: An authoritative denial forgets the conversation and its streamed text", () =>
  Effect.gen(function* () {
    const r = rig();
    r.conversations.hold(ada);
    yield* settle;
    yield* r.send(snapshot(), synchronized(12), {
      type: "live.open",
      itemId: `${run1}/i/3` as ItemId,
      stream: "text",
      text: "secret",
    });
    r.deny({ outcome: "authoritative-denial", message: "No longer yours." });
    yield* settle;
    expect(r.item(`${run1}/i/2`).kind).toBe("unknown");
    expect(r.live.read(ENV, `${run1}/i/3`, "text")).toBeNull();
    expect(r.read().stream(engineConversationLink(ada)).phase).toBe("refused");
    r.close();
  }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | receiveAccess(environmentId, { outcome: "authoritative-denial", message }), → undefined,
it.effect(
  "AD-DENIEDKEPT: A conversation left or read ahead loses its words once HQ says the person may no longer open its Mate, and is read whole again after the right returns",
  () =>
    Effect.gen(function* () {
      const r = rig();
      const leave = r.conversations.hold(ada);
      yield* settle;
      yield* r.send(snapshot(), synchronized(12));
      leave();
      yield* settle;
      expect(r.item(`${run1}/i/2`).kind).toBe("known");
      r.conversations.denied(ENV, "No longer yours.");
      yield* settle;
      expect(r.item(`${run1}/i/2`).kind).toBe("unknown");
      r.allow();
      r.conversations.hold(ada);
      yield* settle;
      expect(r.opens.at(-1)!.after).toBeNull();
      yield* r.send(snapshot(), synchronized(12));
      expect(r.item(`${run1}/i/2`).kind).toBe("known");
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | return { ...uncut, text }; → return { ...uncut, text: item.text };
it.effect("AD19: A message longer than 16,384 characters can be read to its end", () =>
  Effect.gen(function* () {
    const answer = "a".repeat(16_385);
    const whole: Detailer = () =>
      Effect.succeed({
        _tag: "Detail",
        text: answer,
        from: 0,
        to: answer.length,
        total: answer.length,
      });
    const cases = [
      {
        who: "the Mate's",
        item: noteItem(run1, 2, answer.slice(0, 16_384), {
          cut: { part: "text", total: answer.length },
        }),
      },
      {
        who: "the person's",
        item: personItem(run1, 2, answer.slice(0, 16_384), {
          cut: { part: "text", total: answer.length },
        }),
      },
    ];
    for (const { who, item } of cases) {
      const r = rig(whole);
      r.conversations.hold(ada);
      yield* settle;
      yield* r.send(snapshot({ items: [item] }), synchronized(12));
      const held = r.item(`${run1}/i/2`);
      expect(held, who).toMatchObject({ kind: "known", value: { text: answer } });
      expect(held.kind === "known" && "cut" in held.value, who).toBe(false);
      r.close();
    }
  }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | if (detail.to >= detail.total) return words; → return detail.to >= detail.total ? words : null;
it.effect(
  "AD-WORDSINPARTS: A person's message longer than one answer carries is read answer by answer to its end, and stays cut where one is missing; breaks: a long message taken back returned nothing",
  () =>
    Effect.gen(function* () {
      const cut = personItem(run1, 2, "Fix", { cut: { part: "text", total: 7 } });
      const answers =
        (texts: Readonly<Record<number, string>>): Detailer =>
        (_key, _itemId, _part, from) =>
          Effect.succeed(
            texts[from] === undefined
              ? { _tag: "Missing" }
              : {
                  _tag: "Detail",
                  text: texts[from],
                  from,
                  to: from + texts[from].length,
                  total: 7,
                },
          );
      for (const [texts, words] of [
        [{ 0: "Fix", 3: " it", 6: "!" }, "Fix it!"],
        [{ 0: "Fix", 6: "!" }, "Fix"],
      ] as const) {
        const r = rig(answers(texts));
        r.conversations.hold(ada);
        yield* settle;
        yield* r.send(snapshot({ items: [cut] }), synchronized(12));
        const held = r.item(`${run1}/i/2`);
        expect(held).toMatchObject({ kind: "known", value: { text: words } });
        expect(held.kind === "known" && "cut" in held.value).toBe(words === "Fix");
        r.close();
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | ...rowsOf(key, frame.epoch, whole, frame.window), → ...rowsOf(key, frame.epoch, whole, { ...frame.window, earlier: frame.window.oldestOrdinal !== null }),
it.effect("AD20: A conversation whose window starts at the first run offers nothing earlier", () =>
  Effect.gen(function* () {
    const r = rig();
    r.conversations.hold(ada);
    yield* settle;
    yield* r.send(snapshot(), synchronized(12));
    expect(engineThread.derive(r.read(), ada).page).toEqual(Option.none());
    expect(r.conversations.readEarlier(ada)).toBe(false);
    r.close();
  }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | unserved.reason === "protocol" ? "update" → unserved.reason !== "protocol" ? "update"
it.effect(
  "AD21: A conversation its Mate serves on another protocol is refused, naming the update route",
  () =>
    Effect.gen(function* () {
      const r = rig();
      r.conversations.hold(ada);
      yield* settle;
      yield* r.send({
        type: "unserved",
        reason: "protocol",
        protocols: [2],
        message: "Update Zerops Mate to keep talking to it.",
      });
      const link = r.read().stream(engineConversationLink(ada));
      expect(link.phase).toBe("refused");
      expect(link.fault).toMatchObject({ code: "update" });
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | outcomes.set(run.id, { items: cards.items, requests: [], more: false }); → outcomes.set(run.id, { items: [], requests: [], more: false });
it.effect(
  "AD-CARDS: A finished run's closed cards that come whole in its summary are drawn with the snapshot, its run never read",
  () =>
    Effect.gen(function* () {
      const reads: Array<string> = [];
      const r = rig(undefined, (runId) => reads.push(runId));
      r.conversations.hold(ada);
      yield* settle;
      const facts = callItem(run1, 3, { rev: 9, cut: { part: "facts", total: 40_000 } });
      const run = engineRun("thread-ada", 1, {
        rev: 9,
        summary: {
          items: 3,
          calls: { Bash: 1 },
          answerItemId: null,
          lastItemSeq: 3,
          cards: { items: [facts], more: false },
        },
      });
      yield* r.send(snapshot({ runs: [run] }));
      expect(r.item(`${run1}/i/3`).kind).toBe("known");
      yield* r.send(synchronized(12));
      expect(reads).toEqual([]);
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | spans: [{ ...span(null, 0), outcomeUnread: true as const }], → spans: [span(null, 0)],
it.effect(
  "AD-CARDS-LATER: A finished run whose closed cards did not fit its snapshot is read as the snapshot is drawn, not after its synchronized, and says its outcome unread until that read lands; breaks: its card draws a result and redraws it as the read lands, moving the conversation under the reader",
  () =>
    Effect.gen(function* () {
      const reads: Array<string> = [];
      const answered = Deferred.makeUnsafe<void>();
      const r = rig(
        undefined,
        (runId) => reads.push(runId),
        Effect.andThen(
          Deferred.await(answered),
          Effect.fail<StreamFault>({ outcome: "transient", message: "no pages" }),
        ),
      );
      r.conversations.hold(ada);
      yield* settle;
      const run = engineRun("thread-ada", 1, {
        rev: 9,
        summary: {
          items: 3,
          calls: { Bash: 1 },
          answerItemId: null,
          lastItemSeq: 3,
          cards: { items: [], more: true },
        },
      });
      const span = () => r.read().fact("mateEngineSpan", engineFactId(ENV, run.id));
      yield* r.send(snapshot({ runs: [run] }));
      expect(reads).toEqual([run.id]);
      expect(span()).toMatchObject({ value: { outcomeUnread: true } });
      Deferred.doneUnsafe(answered, Effect.void);
      yield* settle;
      const landed = span();
      expect(landed.kind === "known" ? landed.value.outcomeUnread : "unread").toBeUndefined();
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | item.kind !== "note" && → true &&
it.effect(
  "AD-LIVE-GAP: When a working run's snapshot keeps an old reply but drops the work after it, the run is held only from its oldest work, so the dropped work is still read",
  () =>
    Effect.gen(function* () {
      const r = rig();
      r.conversations.hold(ada);
      yield* settle;
      const run = engineRun("thread-ada", 1, {
        rev: 60,
        state: "running",
        end: null,
        endedAt: null,
        summary: { items: 60, calls: { Bash: 50 }, answerItemId: null, lastItemSeq: 60 },
      });
      const items = [
        personItem(run1, 1, "Check the notes."),
        noteItem(run1, 4, "They are fine.", { answer: false }),
        callItem(run1, 58),
        callItem(run1, 59),
        callItem(run1, 60),
      ];
      yield* r.send(snapshot({ runs: [run], items }));
      expect(r.read().fact("mateEngineSpan", engineFactId(ENV, run.id))).toMatchObject({
        value: { from: 58, to: null },
      });
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | deliver([spanRow(key, { ...span, failed: true })]) → deliver([spanRow(key, span)])
it.effect(
  "AD-PAGEFAILED: A page of a run that does not come says so until one is asked again; breaks: a page that came and drew nothing reads as work that didn't load, or a failed one is asked forever",
  () =>
    Effect.gen(function* () {
      const answers = [Deferred.makeUnsafe<never, StreamFault>()];
      const r = rig(
        undefined,
        undefined,
        Effect.suspend(() => Deferred.await(answers.at(-1)!)),
      );
      r.conversations.hold(ada);
      yield* settle;
      const run = engineRun("thread-ada", 1, {
        rev: 9,
        summary: {
          items: 3,
          calls: { Bash: 1 },
          answerItemId: null,
          lastItemSeq: 3,
          cards: { items: [], more: false },
        },
      });
      yield* r.send(snapshot({ runs: [run] }), synchronized(12));
      const span = () => {
        const fact = r.read().fact("mateEngineSpan", engineFactId(ENV, run.id));
        return fact.kind === "known" ? [fact.value.reading, fact.value.failed] : fact.kind;
      };
      r.conversations.readRunPage(ada, run.id, "later");
      expect(span()).toEqual(["later", undefined]);
      Deferred.doneUnsafe(answers[0]!, Effect.fail({ outcome: "transient", message: "no pages" }));
      yield* settle;
      expect(span()).toEqual([null, true]);
      answers.push(Deferred.makeUnsafe<never, StreamFault>());
      r.conversations.readRunPage(ada, run.id, "later");
      expect(span()).toEqual(["later", undefined]);
      r.close();
    }),
);

/** A page of a conversation, as its Mate answers a read. */
const page = (patch: Partial<Extract<EnginePage, { _tag: "Page" }>>): EnginePage =>
  ({ _tag: "Page", runs: [], items: [], requests: [], more: false, ...patch }) as EnginePage;

/** A finished run whose one call its closed card holds nothing of. */
const workedRun = engineRun("thread-ada", 1, {
  rev: 9,
  summary: {
    items: 1,
    calls: { Bash: 1 },
    answerItemId: null,
    lastItemSeq: 3,
    cards: { items: [], more: false },
  },
});

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | reading: now.reading === direction ? null : now.reading → reading: now.reading
it.effect(
  "AD-PAGERESTART: A page asked for before the subscription restarted lands after it, or says it failed; breaks: the run says it is reading for good and its work never opens again",
  () =>
    Effect.gen(function* () {
      const call = callItem(run1, 3, { rev: 9 });
      for (const ends of ["lands", "fails", "unverified"] as const) {
        const fails = ends !== "lands";
        const answer = Deferred.makeUnsafe<EnginePage, StreamFault>();
        const r = rig(undefined, undefined, Deferred.await(answer));
        r.conversations.hold(ada);
        yield* settle;
        yield* r.send(snapshot({ runs: [workedRun], items: [] }), synchronized(12));
        expect(r.conversations.readRunPage(ada, run1, "later")).toBe(true);
        yield* Queue.fail(r.opens[0]!.frames, { outcome: "transient", message: "socket closed" });
        yield* settle;
        r.conversations.retry(ada);
        yield* settle;
        yield* r.send(changes(12, 12), synchronized(12));
        if (ends === "unverified")
          r.deny({ outcome: "access-unverified", message: "Access is being checked." });
        yield* ends === "fails"
          ? Deferred.fail(answer, { outcome: "transient", message: "socket closed" })
          : Deferred.succeed(answer, page({ runs: [workedRun], items: [call] }));
        yield* settle;
        const span = r.read().fact("mateEngineSpan", engineFactId(ENV, run1));
        expect(span).toMatchObject({
          value: fails ? { to: 0, reading: null, failed: true } : { to: null, reading: null },
        });
        expect(r.item(call.id).kind).toBe(fails ? "unknown" : "known");
        r.allow();
        yield* settle;
        expect(r.conversations.readRunPage(ada, run1, "later")).toBe(fails);
        r.close();
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | endReads(engineConversationId(key)); → endReads("");
it.effect(
  "AD-PAGEFORGOTTEN: A page asked for before the conversation was forgotten lands nothing in what is read anew, and the next one can be asked at once",
  () =>
    Effect.gen(function* () {
      const answer = Deferred.makeUnsafe<EnginePage, StreamFault>();
      const r = rig(undefined, undefined, Deferred.await(answer), Deferred.await(answer));
      r.conversations.hold(ada);
      yield* settle;
      const run = engineRun("thread-ada", 2, { rev: 9, summary: workedRun.summary });
      const window = { oldestOrdinal: 2, earlier: true };
      const opened = snapshot({ runs: [run], items: [], window });
      yield* r.send(opened, synchronized(12));
      expect(r.conversations.readEarlier(ada)).toBe(true);
      expect(r.conversations.readRunPage(ada, run2, "later")).toBe(true);
      yield* r.send({ type: "reset", reason: "gap" }, opened, synchronized(12));
      yield* Deferred.succeed(answer, page({ runs: [], items: [callItem(run2, 3)] }));
      yield* settle;
      expect(r.item(`${run2}/i/3`).kind).toBe("unknown");
      expect(r.conversations.readRunPage(ada, run2, "later")).toBe(true);
      expect(r.conversations.readEarlier(ada)).toBe(true);
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | wholeRuns(key, page.runs, page.items, outcomes) → wholeRuns(key, page.runs, page.items)
it.effect(
  "AD-EARLIERCARDS: Earlier turns that bring what their closed cards draw are drawn from that one page, their runs never read; one that brings none is read",
  () =>
    Effect.gen(function* () {
      const answer = Deferred.makeUnsafe<EnginePage, StreamFault>();
      const reads: Array<string> = [];
      const r = rig(undefined, (id) => reads.push(id), undefined, Deferred.await(answer));
      r.conversations.hold(ada);
      yield* settle;
      const latest = engineRun("thread-ada", 3, { rev: 9 });
      const window = { oldestOrdinal: 3, earlier: true };
      yield* r.send(snapshot({ runs: [latest], items: [], window }), synchronized(12));
      expect(r.conversations.readEarlier(ada)).toBe(true);
      const facts = callItem(run1, 3, { cut: { part: "facts", total: 40_000 } });
      const summary = { items: 3, calls: { Bash: 1 }, answerItemId: null, lastItemSeq: 3 };
      const brings = engineRun("thread-ada", 1, {
        summary: { ...summary, cards: { items: [facts], more: false } },
      });
      const lacks = engineRun("thread-ada", 2, {
        summary: { ...summary, cards: { items: [], more: true } },
      });
      yield* Deferred.succeed(answer, page({ runs: [brings, lacks] }));
      yield* settle;
      expect(r.item(`${run1}/i/3`).kind).toBe("known");
      expect(reads).toEqual([lacks.id]);
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | standing?.before !== beforeOrdinal → standing !== undefined
it.effect(
  "AD-EARLIERRESTART: Earlier turns asked for before the subscription restarted are drawn after it",
  () =>
    Effect.gen(function* () {
      const answer = Deferred.makeUnsafe<EnginePage, StreamFault>();
      const r = rig(undefined, undefined, undefined, Deferred.await(answer));
      r.conversations.hold(ada);
      yield* settle;
      const run = engineRun("thread-ada", 2, { rev: 9 });
      const window = { oldestOrdinal: 2, earlier: true };
      yield* r.send(
        snapshot({ runs: [run], items: [personItem(run2, 1, "Later")], window }),
        synchronized(12),
      );
      expect(r.conversations.readEarlier(ada)).toBe(true);
      yield* Queue.fail(r.opens[0]!.frames, { outcome: "transient", message: "socket closed" });
      yield* settle;
      r.conversations.retry(ada);
      yield* settle;
      yield* r.send(changes(12, 12), synchronized(12));
      yield* Deferred.succeed(
        answer,
        page({ runs: [engineRun("thread-ada", 1)], items: [personItem(run1, 1, "First")] }),
      );
      yield* settle;
      expect(r.item(`${run1}/i/1`)).toMatchObject({ value: { text: "First" } });
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | item.kind === "call" && item.cut?.part === "facts" ? item.rev - 1 : item.rev → item.kind === "call" && item.cut?.part === "facts" ? item.rev : item.rev
it.effect(
  "AD-FACTS: A call held by its closed card's facts is replaced by its whole at the same revision, as its card opens",
  () =>
    Effect.gen(function* () {
      const r = rig();
      r.conversations.hold(ada);
      yield* settle;
      const facts = callItem(run1, 3, { rev: 9, cut: { part: "facts", total: 40_000 } });
      const run = engineRun("thread-ada", 1, {
        rev: 9,
        summary: {
          items: 3,
          calls: { Bash: 1 },
          answerItemId: null,
          lastItemSeq: 3,
          cards: { items: [facts], more: false },
        },
      });
      yield* r.send(
        snapshot({ runs: [run] }),
        synchronized(12),
        changes(12, 13, { items: [callItem(run1, 3, { rev: 9 })] }),
      );
      const held = r.item(`${run1}/i/3`);
      expect(held.kind === "known" && held.value.kind === "call" && held.value.cut).toBeUndefined();
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | Effect.forkIn(drawing, { startImmediately: true }), → Effect.asVoid,
it.effect(
  "AD-BESIDE: A run read after the snapshot holds no frame behind it, and a subscription that ends mid-read hands it to the next",
  () =>
    Effect.gen(function* () {
      const reads: Array<string> = [];
      const r = rig(undefined, (runId) => reads.push(runId), Effect.never);
      r.conversations.hold(ada);
      yield* settle;
      const run = engineRun("thread-ada", 1, {
        rev: 9,
        summary: { items: 3, calls: { Bash: 1 }, answerItemId: null, lastItemSeq: 3 },
      });
      yield* r.send(snapshot({ runs: [run] }), synchronized(12), {
        type: "live.open",
        itemId: `${run2}/i/1` as ItemId,
        stream: "text",
        text: "Typing",
      });
      expect(reads).toEqual([run.id]);
      expect(r.live.read(ENV, `${run2}/i/1`, "text")).not.toBeNull();
      yield* Queue.fail(r.opens[0]!.frames, { outcome: "transient", message: "socket closed" });
      yield* settle;
      r.conversations.retry(ada);
      yield* settle;
      yield* r.send(changes(12, 12), synchronized(12));
      expect(reads).toEqual([run.id, run.id]);
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateEngine.ts | const cleared = frame.type === "context.cleared"; → const cleared = false;
it.effect(
  "AD-GAUGECLEARED: A conversation told its context reading is cleared holds none, so its meter shows no figure; breaks: an open tab keeps the previous agent's window after another agent took the conversation over",
  () =>
    Effect.gen(function* () {
      const r = rig();
      r.conversations.hold(ada);
      yield* settle;
      const usage = { usedTokens: 66_000, maxTokens: 200_000 };
      yield* r.send(snapshot(), synchronized(12), { type: "context", usage });
      const gauge = () => r.read().fact("mateEngineGauge", engineConversationId(ada));
      expect(gauge()).toMatchObject({ value: { usage } });
      yield* r.send({ type: "context.cleared" });
      expect(gauge()).toMatchObject({ value: { usage: null } });
      r.close();
    }),
);
