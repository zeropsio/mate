import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import { expect, it } from "@effect/vitest";

import {
  makeUnreadMessages,
  retainServingAsker,
  servingContents,
  servingFileOf,
  unreadFileOf,
  writeServing,
  type UnreadMessages,
} from "./mateServing.ts";

const id = "5e6ea4bc-0000-4000-8000-000000000001";

// witness: apps/server/src/mateServing.ts | encodeURIComponent(thread) → thread
it.effect(
  "AW-SERVING-FILE: A thread's serving file holds the HQ message id, with ask below it for an ask's turn, then empty once its turn serves none, under one encoded name per thread; breaks: zcp reads a stale or half-written id and chains the agent's ask to the wrong message",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const state = yield* fs.makeTempDirectoryScoped();
      const thread = "thread/one";
      const target = servingFileOf(state, thread);
      expect(target).toBe(`${state}/mate-serving/thread%2Fone`);
      expect(yield* writeServing(state, thread, { message: id, asks: true })).toBe(true);
      expect(yield* fs.readFileString(target)).toBe(`${id}\nask`);
      yield* writeServing(state, thread, { message: id, asks: false });
      expect(yield* fs.readFileString(target)).toBe(id);
      yield* writeServing(state, thread, { message: "", asks: true });
      expect(yield* fs.readFileString(target)).toBe("");
      expect(yield* fs.readDirectory(`${state}/mate-serving`)).toEqual(["thread%2Fone"]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/mateServing.ts | Effect.as(false), → Effect.as(true),
it.effect(
  "AW-SERVING-UNWRITTEN: A serving file that cannot be written is said so, for the turn not to start; breaks: zcp reads the last turn's message and a person's ask joins another Mate's chain (review of b88)",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const state = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(`${state}/mate-serving`, "not a directory");
      expect(yield* writeServing(state, "thread", { message: id, asks: true })).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

const thread = "thread/one";
/** What zcp finds: the unread file's content, null while the file does not stand. */
const readUnread = (state: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) =>
    fs.readFileString(unreadFileOf(state, thread)).pipe(Effect.orElseSucceed(() => null)),
  );
/** A session's messages over a state directory of its own. */
const session = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const state = yield* fs.makeTempDirectoryScoped();
  const unread = (yield* makeUnreadMessages(state))(thread);
  return { state, unread };
});

// witness: apps/server/src/mateServing.ts | if (sent === undefined) return Effect.void; → if (sent === undefined) return Effect.suspend(() => (messages.set(key, { message: key, held: true }), tell));
it.effect(
  "AW-UNREAD: A thread's unread file holds a message's id exactly while the agent has it in its queue: not while it is only sent, nor once the agent read it (even when that word came first), nor past its turn, nor for a message of no send; breaks: zcp hands a build back before the message is there to read, or cuts the next wait short for one long read",
  () =>
    Effect.gen(function* () {
      type Step = (unread: UnreadMessages) => Effect.Effect<void>;
      const sent: Step = (unread) => Effect.sync(() => unread.sent("send-1", "message-1"));
      const held: Step = (unread) => unread.held("send-1");
      const gone: Step = (unread) => unread.gone("send-1");
      const turnEnded: Step = (unread) => unread.none;
      const rows: ReadonlyArray<readonly [string, ReadonlyArray<Step>, string | null]> = [
        ["sent, no word of the queue", [sent], null],
        ["in the queue", [sent, held], "message-1"],
        ["read", [sent, held, gone], ""],
        ["read before the queue's word came", [sent, gone, held], ""],
        ["the turn ended with it unread", [sent, held, turnEnded], ""],
        ["the queue's word after the turn's end", [sent, turnEnded, held], ""],
        ["the queue's word on another's message", [held], null],
      ];
      for (const [name, steps, stands] of rows) {
        const { state, unread } = yield* session;
        for (const step of steps) yield* step(unread);
        expect(yield* readUnread(state), name).toBe(stands);
      }
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/mateServing.ts | .findLast(({ held }) => held)?.message ?? ""; → .at(-1)?.message ?? "";
it.effect(
  "AW-UNREAD-TWO: Of messages in a row the unread file holds the newest one in the agent's queue until the agent read them all, never one that is only sent; breaks: the first one read lets a build hold the second for its whole length",
  () =>
    Effect.gen(function* () {
      const { state, unread } = yield* session;
      unread.sent("send-1", "message-1");
      yield* unread.held("send-1");
      unread.sent("send-2", "message-2");
      expect(yield* readUnread(state)).toBe("message-1");
      yield* unread.held("send-2");
      expect(yield* readUnread(state)).toBe("message-2");
      yield* unread.gone("send-1");
      expect(yield* readUnread(state)).toBe("message-2");
      unread.sent("send-3", "message-3");
      yield* unread.gone("send-2");
      expect(yield* readUnread(state)).toBe("");
      yield* unread.held("send-3");
      expect(yield* readUnread(state)).toBe("message-3");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/mateServing.ts | let written: string | null = null; → let written: string | null = "";
it.effect(
  "AW-UNREAD-STALE: What a server left in a thread's unread file when it ended goes as the thread's next session starts; breaks: after a restart every wait of that Mate is cut short for a message read long ago",
  () =>
    Effect.gen(function* () {
      const { state, unread } = yield* session;
      unread.sent("send-1", "message-1");
      yield* unread.held("send-1");
      const next = (yield* makeUnreadMessages(state))(thread);
      expect(yield* readUnread(state)).toBe("message-1");
      yield* next.none;
      expect(yield* readUnread(state)).toBe("");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/mateServing.ts | Effect.logWarning("mate.unread.write-failed", { thread, cause: String(cause) }), → Effect.die(cause),
it.effect(
  "AW-UNREAD-UNWRITTEN: A message whose unread file cannot be written is sent all the same, and the next one is written once it can be; breaks: a full disk stops a person from writing to a Mate that works",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { state, unread } = yield* session;
      yield* fs.writeFileString(`${state}/mate-serving`, "not a directory");
      unread.sent("send-1", "message-1");
      expect(Exit.isSuccess(yield* Effect.exit(unread.held("send-1")))).toBe(true);
      yield* fs.remove(`${state}/mate-serving`);
      unread.sent("send-2", "message-2");
      yield* unread.held("send-2");
      expect(yield* readUnread(state)).toBe("message-2");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/mateServing.ts | !askedBy || /[\r\n]/u.test(askedBy) → !askedBy
it("AW-SERVING-ASKER: Only a known asker occupies line three, even when the turn serves no message; breaks: zcp attributes a new ask to the wrong person", () => {
  const bytes = (message: string, asks: boolean, askedBy: string | null) =>
    servingContents({ message, asks, askedBy });
  expect(bytes("", false, null)).toBe("");
  expect(bytes(id, true, null)).toBe(`${id}\nask`);
  expect(bytes(id, false, "")).toBe(id);
  expect(bytes("", false, "one")).toBe("\n\none");
  expect(bytes(id, true, "one")).toBe(`${id}\nask\none`);
  expect(bytes(id, false, "one")).toBe(`${id}\n\none`);
  expect(bytes(id, true, "one\ntwo")).toBe(`${id}\nask`);
  expect(bytes("", false, "one\r")).toBe("");
  expect(bytes("bad\n\none", true, null)).toBe("");
});

// witness: apps/server/src/mateServing.ts | fs.remove(path, { force: true }) → fs.remove(path + ".new", { force: true })
it.effect(
  "AW-SERVING-REMOVE: If the rewrite fails the serving file disappears; breaks: another person's words keep the previous asker's name",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const state = yield* fs.makeTempDirectoryScoped();
      const path = servingFileOf(state, thread);
      yield* writeServing(state, thread, { message: id, asks: true, askedBy: "one" });
      expect(yield* fs.readFileString(path)).toBe(`${id}\nask\none`);
      yield* retainServingAsker(state, thread, null).pipe(
        Effect.provideService(
          FileSystem.FileSystem,
          FileSystem.FileSystem.of({
            ...fs,
            rename: () => fs.rename(path + ".missing", path),
          }),
        ),
      );
      expect(yield* fs.exists(path)).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
