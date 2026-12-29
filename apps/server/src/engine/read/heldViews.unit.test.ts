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
      expect(yield* held.current).toMatchObject({ unread: [] });
      expect(yield* first.changes).toEqual([
        { id: a, title: "a2" },
        { id: c, title: "c1" },
      ]);

      const second = yield* held.open;
      expect(second.views).toEqual([
        { id: a, title: "a2" },
        { id: b, title: "b1" },
        { id: c, title: "c1" },
      ]);
    }),
);

// witness: apps/server/src/engine/read/heldViews.ts | ? [...held.values()] → ? []
it.effect(
  "RS-HELD-SLOW: A reader too slow to take every change of the list gets every conversation as it is held; breaks: a conversation's row stays as it was on that screen until its next change",
  () =>
    Effect.gen(function* () {
      const commits = yield* PubSub.sliding<ConversationId>(256);
      const source = store();
      const held = yield* makeHeldViews(source.reads(commits));
      const reader = yield* held.open;

      source.titles.set(a, "a2");
      yield* PubSub.publish(commits, a);
      yield* held.current;
      for (let turn = 0; turn < 300; turn += 1) {
        yield* PubSub.publish(commits, b);
        yield* held.current;
      }
      expect(yield* reader.changes).toEqual([
        { id: a, title: "a2" },
        { id: b, title: "b1" },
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

// witness: apps/server/src/engine/read/heldViews.ts | ? Effect.succeed(found.value.value) → ? reads.view(id)
it.effect(
  "RS-HELD-VIEW: A reader that follows commits gets a conversation's view from the held list as its last commit left it, read once for the list and that reader together; one the list does not hold is read alone; breaks: each in-process reader (tasks, messages, crew) reads every committed conversation's view again, or reads it as it was before the commit",
  () =>
    Effect.gen(function* () {
      const commits = yield* PubSub.sliding<ConversationId>(256);
      const source = store();
      const counted = source.reads(commits);
      let read = 0;
      const held = yield* makeHeldViews({
        ...counted,
        view: (id: ConversationId) =>
          Effect.andThen(
            Effect.sync(() => {
              read += 1;
            }),
            counted.view(id),
          ),
      });
      yield* held.current;

      source.titles.set(a, "a2");
      yield* PubSub.publish(commits, a);
      const before = read;
      expect(yield* held.view(a)).toEqual({ id: a, title: "a2" });
      expect(yield* held.view(a)).toEqual({ id: a, title: "a2" });
      expect(read - before).toBe(1);

      source.titles.set(c, "c1");
      expect(yield* held.view(c)).toEqual({ id: c, title: "c1" });
    }),
);
