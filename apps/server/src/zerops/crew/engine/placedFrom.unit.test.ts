import type { CrewCommand, CrewRunFrom } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { expect, it } from "@effect/vitest";

import { CrewWorld, OPTIONS, home, writer } from "./testing/crewDecideFixture.ts";
import { type BoardGiving, placedFrom } from "./placedFrom.ts";

/** The Mate's conversation drew the answer last; Fen's has nothing yet. */
const lastDrawn = (conversationId: string) =>
  Effect.succeed(conversationId === "mate-thread" ? "m-answer" : undefined);
/** What the Mate's conversation holds: t-taken as take 41, t-cart from an HQ that numbered none. */
const heldIn = (task: string, conversationId: string) =>
  Effect.succeed(
    conversationId !== "mate-thread"
      ? undefined
      : task === "t-taken"
        ? { take: 41 }
        : task === "t-cart"
          ? {}
          : undefined,
  );
const placed = (press: CrewCommand, giving?: BoardGiving) =>
  placedFrom(press, lastDrawn, heldIn, giving);

// witness: apps/server/src/zerops/crew/engine/placedFrom.ts |           ...(itemId === undefined ? {} : { itemId }), →           ...{},
it.effect(
  "CD-RUN-ITEM: A crew run started from a conversation with no card of its own is stamped with the item that conversation drew last, whatever the press said, and keeps it on its run; a start from a card, or from a conversation with no item yet, names none; breaks: a run started from the Board's page, which holds no conversation, has no item to stand after and falls to the conversation's end",
  () =>
    Effect.gen(function* () {
      // The web said an item of its own: the Mate's last drawn one stands instead.
      const start = yield* placed({
        _tag: "start",
        ...OPTIONS,
        from: { conversationId: "mate-thread", task: "t-cart", itemId: "m-stale" },
      });
      expect(start).toMatchObject({
        from: { conversationId: "mate-thread", task: "t-cart", itemId: "m-answer" },
      });
      const w = new CrewWorld();
      w.apply(home(writer("backend")));
      w.press(start);
      expect(w.state.run?.from).toEqual({
        conversationId: "mate-thread",
        task: "t-cart",
        itemId: "m-answer",
      });

      expect(
        yield* placed({
          _tag: "apply",
          start: { options: OPTIONS, from: { conversationId: "mate-thread" } },
        } as CrewCommand),
      ).toMatchObject({ start: { from: { conversationId: "mate-thread", itemId: "m-answer" } } });
      // A crew-run card's start stands where its card does.
      const fromCard: CrewCommand = {
        _tag: "start",
        ...OPTIONS,
        ask: "card-1",
        from: { conversationId: "mate-thread" },
      };
      expect(yield* placed(fromCard)).toEqual(fromCard);
      expect(
        yield* placed({
          _tag: "start",
          ...OPTIONS,
          from: { conversationId: "fen-thread", itemId: "m-x" },
        }),
      ).toEqual({ _tag: "start", ...OPTIONS, from: { conversationId: "fen-thread" } });
    }),
);

const conversationId = "mate-thread";
/** What a start keeps of its Board task on its run, pressed alone and through an Apply. */
const kept = (from: CrewRunFrom, giving?: BoardGiving, ask?: string) =>
  Effect.gen(function* () {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    const card = ask === undefined ? {} : { ask };
    w.press(yield* placed({ _tag: "start", ...OPTIONS, ...card, from }, giving));
    const run = w.state.run?.from;
    const applied = yield* placed(
      { _tag: "apply", start: { options: OPTIONS, ...card, from } } as CrewCommand,
      giving,
    );
    expect(applied._tag === "apply" ? applied.start?.from : null).toEqual(run);
    return [run?.task, run?.take];
  });

// witness: apps/server/src/zerops/crew/engine/placedFrom.ts | : yield* heldIn(task, conversationId); → : { take: from.take };
it.effect(
  "CD-RUN-TAKE: A crew run names the take of its Board task that its conversation holds, from a card too, else the one HQ's own brief gave it, whatever number the press said, and keeps it on its run; a start for no task names none; breaks: HQ cannot tell which take of the task the crew works on",
  () =>
    Effect.gen(function* () {
      const given = { conversationId, task: "t-given", take: 7 };
      expect([
        yield* kept({ conversationId, task: "t-taken", take: 3 }),
        yield* kept({ conversationId, task: "t-taken" }, undefined, "card-1"),
        yield* kept({ conversationId, task: "t-cart", take: 3 }),
        yield* kept(given, given),
        yield* kept({ conversationId }),
      ]).toEqual([
        ["t-taken", 41],
        ["t-taken", 41],
        ["t-cart", undefined],
        ["t-given", 7],
        [undefined, undefined],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/placedFrom.ts | (task === undefined || held === undefined ? {} : { task }) → (task === undefined ? {} : { task })
it.effect(
  "CD-HELDHERE: A card carries only the task held in its conversation: one held nowhere, or in another conversation, starts its run with no Board task and no number, and a hold that cannot be read starts nothing; breaks: a crew reports on, and ends, a task somebody else works",
  () =>
    Effect.gen(function* () {
      const given = { conversationId, task: "t-given", take: 7 };
      expect([
        yield* kept({ conversationId, task: "task-7", take: 41 }, undefined, "card-1"),
        yield* kept({ conversationId: "fen-thread", task: "t-taken", take: 41 }),
        // HQ's give of one task proves nothing of another, nor from another conversation.
        yield* kept({ conversationId, task: "task-7", take: 7 }, given),
        yield* kept({ conversationId: "fen-thread", task: "t-given", take: 7 }, given),
      ]).toEqual(Array.from({ length: 4 }, () => [undefined, undefined]));
      const unread = placedFrom(
        { _tag: "start", ...OPTIONS, from: { conversationId, task: "t-taken", take: 41 } },
        lastDrawn,
        () => Effect.fail("unread" as const),
      );
      expect(yield* Effect.flip(unread)).toBe("unread");
    }),
);
