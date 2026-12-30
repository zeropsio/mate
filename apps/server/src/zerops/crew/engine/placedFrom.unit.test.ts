import type { CrewCommand, CrewRunFrom } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { expect, it } from "@effect/vitest";

import { CrewWorld, OPTIONS, home, writer } from "./crewDecideFixture.ts";
import { placedFrom } from "./placedFrom.ts";

/** The Mate's conversation drew the answer last; Fen's has nothing yet. */
const lastDrawn = (conversationId: string) =>
  Effect.succeed(conversationId === "mate-thread" ? "m-answer" : undefined);
const placed = (press: CrewCommand) =>
  placedFrom(press, lastDrawn, (task) => Effect.succeed(task === "t-taken" ? 41 : undefined));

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

// witness: apps/server/src/zerops/crew/engine/placedFrom.ts | ((yield* takeOf(from.task)) ?? came) → (came ?? (yield* takeOf(from.task)))
it.effect(
  "CD-RUN-TAKE: A crew run names the take of its Board task that a conversation holds, from a card too, else the one HQ's brief gave it, and keeps it on its run; a start for no task names none; breaks: HQ cannot tell which take of the task the crew works on",
  () =>
    Effect.gen(function* () {
      const takeOn = (from: CrewRunFrom, ask?: string) =>
        Effect.gen(function* () {
          const w = new CrewWorld();
          w.apply(home(writer("backend")));
          w.press(
            yield* placed({
              _tag: "start",
              ...OPTIONS,
              ...(ask === undefined ? {} : { ask }),
              from,
            }),
          );
          return w.state.run?.from?.take;
        });
      const conversationId = "mate-thread";
      expect([
        yield* takeOn({ conversationId, task: "t-taken" }),
        yield* takeOn({ conversationId, task: "t-taken", take: 7 }),
        yield* takeOn({ conversationId, task: "t-taken" }, "card-1"),
        yield* takeOn({ conversationId, task: "t-given", take: 7 }),
        yield* takeOn({ conversationId }),
      ]).toEqual([41, 41, 41, 7, undefined]);
    }),
);
