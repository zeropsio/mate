import type { CrewCommand } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { expect, it } from "@effect/vitest";

import { CrewWorld, OPTIONS, home, writer } from "./crewDecideFixture.ts";
import { placedFrom } from "./placedFrom.ts";

/** The Mate's conversation drew the answer last; Fen's has nothing yet. */
const lastDrawn = (conversationId: string) =>
  Effect.succeed(conversationId === "mate-thread" ? "m-answer" : undefined);
const placed = (press: CrewCommand) => placedFrom(press, lastDrawn);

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
      expect(yield* placed(fromCard)).toBe(fromCard);
      expect(
        yield* placed({
          _tag: "start",
          ...OPTIONS,
          from: { conversationId: "fen-thread", itemId: "m-x" },
        }),
      ).toEqual({ _tag: "start", ...OPTIONS, from: { conversationId: "fen-thread" } });
    }),
);
