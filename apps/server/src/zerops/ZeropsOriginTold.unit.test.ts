import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import * as Deferred from "effect/Deferred";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";
import { ConversationId, type RejectionReason } from "@t3tools/contracts";

import { unkeptRefusal } from "../engine/MateEngine.ts";
import { makeOriginRecovery, makeOriginTold, type OriginToldDeps } from "./ZeropsOriginTold.ts";

const a = ConversationId.make("a");
const b = ConversationId.make("b");
const origin = { url: "https://github.com/acme/kiln", mode: "github", main: "copied" };

const tell = (
  listed: { conversationIds: ReadonlyArray<ConversationId>; complete: boolean },
  refuses?: ConversationId,
  refusal?: RejectionReason,
) => {
  const told: Array<string> = [];
  const deps: OriginToldDeps = {
    asks: (repo, url) =>
      Effect.succeed(
        repo === "app" && url === origin.url ? listed : { conversationIds: [], complete: true },
      ),
    unkept: unkeptRefusal,
    deliver: (conversationId, command, commandId) =>
      conversationId === refuses
        ? refusal === undefined
          ? Effect.fail({ message: "unrecorded" })
          : Effect.succeed({ _tag: "Rejected", rejection: { reason: refusal } })
        : Effect.sync(() => {
            told.push(`${commandId} ${command.repo} ${command.origin?.main}`);
            return { _tag: "Accepted", seq: 1 };
          }),
  };
  return Effect.map(
    makeOriginTold(deps)({ repo: "app", origin, delivery: "d1" as never }),
    (ack) => ({
      ack,
      told,
    }),
  );
};

// witness: apps/server/src/zerops/ZeropsOriginTold.ts | let recorded = complete; → let recorded = true;
it.effect(
  "RH-ORIGINTOLD: HQ's origin delivery is told to every conversation holding an ask of its repository, each under one id of the delivery and the conversation, and may be acked only once each one recorded it and every record was read; breaks: an answer waits on a tab, a delivery told again acts twice, or one a conversation missed is acked and lost",
  () =>
    Effect.gen(function* () {
      const all = yield* tell({ conversationIds: [a, b], complete: true });
      assert.deepStrictEqual(all, {
        ack: true,
        told: ["origin:d1:a app copied", "origin:d1:b app copied"],
      });
      assert.strictEqual((yield* tell({ conversationIds: [a], complete: false })).ack, false);
      const missed = yield* tell({ conversationIds: [a, b], complete: true }, a);
      assert.deepStrictEqual(missed, { ack: false, told: ["origin:d1:b app copied"] });
    }),
);

// witness: apps/server/src/zerops/ZeropsOriginTold.ts | return unkept === undefined → return true
it.effect(
  "RH-ORIGINUPDATE: An origin told while the Mate drains for an update is not acked, and one a conversation refuses for good is; breaks: the answer is lost to the update, or told again on every link",
  () =>
    Effect.gen(function* () {
      const both = { conversationIds: [a, b], complete: true };
      assert.strictEqual((yield* tell(both, a, "unknown")).ack, false);
      assert.strictEqual((yield* tell(both, a, "archived")).ack, true);
    }),
);

const recovery = Effect.gen(function* () {
  const waiting = new Set([a, b]);
  const ids = new Set<string>();
  let next = 0;
  const state = { reads: 0, failed: false, incomplete: false, absent: false };
  const gate = yield* Deferred.make<void>();
  const deps: OriginToldDeps = {
    asks: (repo) =>
      Effect.sync(() => ({
        conversationIds: [...waiting],
        complete: repo === undefined || !state.incomplete,
      })),
    unkept: unkeptRefusal,
    deliver: (id, _, commandId) =>
      Effect.sync(() => {
        if (!ids.has(commandId)) waiting.delete(id);
        ids.add(commandId);
        return { _tag: "Accepted", seq: 1 };
      }),
  };
  const current = Effect.gen(function* () {
    state.reads++;
    yield* Deferred.await(gate);
    return state.failed
      ? null
      : { repos: [{ name: "app", mainHead: null, origin: state.absent ? null : origin }] };
  });
  const fresh = Effect.sync(() => String(++next));
  const opened = yield* PubSub.unbounded<void>();
  const service = yield* makeOriginRecovery(
    { ...deps, current, opened: Stream.fromPubSub(opened) },
    fresh,
  );
  const flush = TestClock.adjust(0);
  yield* flush;
  return {
    waiting,
    ids,
    state,
    flush,
    resume: Deferred.succeed(gate, undefined),
    welcome: service.open.pipe(Effect.andThen(flush)),
    open: PubSub.publish(opened, undefined).pipe(Effect.andThen(flush)),
    ping: service.ping.pipe(Effect.andThen(flush)),
    delivery: service.delivery({ repo: "app", origin, delivery: "d1" }),
  };
});

// witness: apps/server/src/zerops/ZeropsOriginTold.ts | delivery: yield* fresh, → delivery: "d1",
it.effect(
  "RH-ORIGINLATE: An acknowledged origin answers later asks and surviving asks on welcome across conversations even beside another delivery",
  () =>
    Effect.gen(function* () {
      const link = yield* recovery;
      link.waiting.clear();
      assert.isTrue(yield* link.delivery);
      link.waiting.add(a);
      link.waiting.add(b);
      yield* link.open;
      assert.strictEqual(link.state.reads, 1);
      assert.isTrue(yield* link.delivery);
      yield* link.resume;
      yield* link.flush;
      assert.strictEqual(link.waiting.size, 0);
      for (const check of [link.open, link.welcome]) {
        link.waiting.add(a);
        link.waiting.add(b);
        yield* check;
        assert.strictEqual(link.waiting.size, 0);
      }
      assert.strictEqual(link.ids.size, 6);
    }),
);

// witness: apps/server/src/zerops/ZeropsOriginTold.ts | if (state === null) return false; → if (state === null) return true;
it.effect(
  "RH-ORIGINRECOVERY: Pings retry failed and incomplete readings only until a complete reading or withdrawal",
  () =>
    Effect.gen(function* () {
      const link = yield* recovery;
      yield* link.resume;
      link.state.failed = true;
      yield* link.open;
      link.state.failed = false;
      link.state.incomplete = true;
      yield* link.ping;
      assert.strictEqual(link.state.reads, 2);
      link.waiting.add(a);
      link.state.incomplete = false;
      link.state.absent = true;
      yield* link.ping;
      yield* link.ping;
      assert.strictEqual(link.state.reads, 3);
      assert.isTrue(link.waiting.has(a));
      assert.isTrue(yield* link.delivery);
      assert.strictEqual(link.waiting.size, 0);
      link.waiting.add(b);
      link.state.failed = true;
      yield* link.open;
      link.waiting.clear();
      yield* link.ping;
      assert.strictEqual(link.state.reads, 4);
    }),
);
