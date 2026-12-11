import { expect, it } from "@effect/vitest";
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as PubSub from "effect/PubSub";

import { makeHeldViews } from "./heldViews.ts";

const a = ConversationId.make("conversation-a");
const b = ConversationId.make("conversation-b");
const c = ConversationId.make("conversation-c");

/** The store as the views read it: each conversation's title, changed with or without a commit. */
const store = () => {
  const titles = new Map<ConversationId, string>([
    [a, "a1"],
    [b, "b1"],
  ]);
  return {
    titles,
    reads: (commits: PubSub.PubSub<ConversationId>) => ({
      ids: Effect.sync(() => [...titles.keys()]),
      view: (id: ConversationId) =>
        Effect.sync(() => {
          const title = titles.get(id);
          return title === undefined ? undefined : { id, title };
        }),
      commits,
    }),
  };
};

// witness: apps/server/src/engine/read/heldViews.ts | for (const id of new Set(batch)) yield* refresh(id); → yield* whole;
it.effect(
  "RS-HELD-LIST: The conversation list is read whole once and then reads again only each conversation a commit names, so every reader opens with the same held list; breaks: each socket reads every conversation the Mate ever held again, or a commit's row goes stale for the readers",
  () =>
    Effect.gen(function* () {
      const commits = yield* PubSub.sliding<ConversationId>(256);
      const source = store();
      const held = yield* makeHeldViews(source.reads(commits));
      const first = yield* held.open;
      expect(first.views).toEqual([
        { id: a, title: "a1" },
        { id: b, title: "b1" },
      ]);

      // b changes in the store with no commit of its own: only a's commit is read again.
      source.titles.set(a, "a2");
      source.titles.set(b, "b2");
      source.titles.set(c, "c1");
      yield* PubSub.publishAll(commits, [a, c, a]);
      const changes = [yield* PubSub.take(first.changes), yield* PubSub.take(first.changes)];
      expect(changes).toEqual([
        { id: a, view: { id: a, title: "a2" } },
        { id: c, view: { id: c, title: "c1" } },
      ]);

      const second = yield* held.open;
      expect(second.views).toEqual([
        { id: a, title: "a2" },
        { id: b, title: "b1" },
        { id: c, title: "c1" },
      ]);
    }),
);

// witness: apps/server/src/engine/read/heldViews.ts | yield* catchUp; → yield* Effect.void;
it.effect(
  "RS-HELD-CURRENT: A reader of the held list gets every conversation as its last commit left it, also a commit made just before it asked; breaks: a task or message reads its conversation as it was before its own write",
  () =>
    Effect.gen(function* () {
      const commits = yield* PubSub.sliding<ConversationId>(256);
      const source = store();
      const held = yield* makeHeldViews(source.reads(commits));
      expect((yield* held.current).views).toEqual([
        { id: a, title: "a1" },
        { id: b, title: "b1" },
      ]);

      source.titles.set(a, "a2");
      source.titles.delete(b);
      yield* PubSub.publishAll(commits, [a, b]);
      expect(yield* held.current).toEqual({ views: [{ id: a, title: "a2" }], unread: [] });
    }),
);
