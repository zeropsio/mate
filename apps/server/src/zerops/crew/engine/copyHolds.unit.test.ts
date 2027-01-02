import { crewOwnerId, type CrewCommand, type CrewCopyShown } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { endedCopiesOf, isLetGo, removalAsk, type HeldFiles } from "./copyHolds.ts";
import { copyUnreadRowId, initialCrewState, type CrewState, type MemberRecord } from "./state.ts";

const writer = (handle: string, displayName: string, over: object = {}): MemberRecord =>
  ({
    handle,
    displayName,
    conversationId: `chat-${handle}`,
    host: "appdev",
    pool: null,
    kind: "writer",
    active: null,
    lane: { state: "ready" },
    ...over,
  }) as unknown as MemberRecord;

const crew = (...members: ReadonlyArray<MemberRecord>): CrewState => ({
  ...initialCrewState(crewOwnerId("main")),
  order: members.map((member) => member.handle),
  members: Object.fromEntries(members.map((member) => [member.handle, member])),
});

const shown = (handle: string, more: Partial<CrewCopyShown> = {}): CrewCopyShown =>
  ({ handle, conversationId: `chat-${handle}`, ...more }) as CrewCopyShown;

const asking = (state: CrewState, press: unknown, held: Readonly<Record<string, HeldFiles>>) => {
  const read: Array<string> = [];
  return removalAsk({
    state,
    press: press as Extract<CrewCommand, { _tag: "removeCrew" | "removeCrewmate" }>,
    ended: [],
    read: (member) =>
      Effect.sync(() => {
        read.push(member.handle);
        return held[member.handle] ?? null;
      }),
  }).pipe(Effect.map((ask) => ({ copies: ask?.copies, detail: ask?.detail, read })));
};

// witness: apps/server/src/zerops/crew/engine/copyHolds.ts | if (isLetGo(files, copy?.files)) return []; → if (isLetGo(files, copy?.files) || copy !== undefined) return [];
it.effect(
  "CD-HOLDSASKED: A removal names every file only a leaving copy holds before anything goes, is let through once those were let go, and asks again for one written since; breaks: Drop deletes an upload or a local database without a word",
  () =>
    Effect.gen(function* () {
      const state = crew(
        writer("uno", "Uno"),
        writer("lea", "Lea", { kind: "reader", lane: null }),
      );
      const remove = (copy?: CrewCopyShown) => ({
        _tag: "removeCrewmate",
        handle: "uno",
        discardUnlanded: copy !== undefined,
        ...(copy === undefined ? {} : { copy }),
      });
      const held = { uno: ["uploads/", "dev.db"] };
      const first = yield* asking(state, remove(), held);
      expect(first.copies).toEqual([{ handle: "uno", files: ["uploads/", "dev.db"] }]);
      // A page from before the files were named, and the Mate's tool, read here who asks.
      expect(first.detail).toBe(
        "Uno's copy holds uploads/ and dev.db, saved nowhere else. The Crew tab asks before dropping it; reload the page if it doesn't",
      );
      expect((yield* asking(state, remove(shown("uno", { files: held.uno })), held)).copies).toBe(
        undefined,
      );
      const since = yield* asking(state, remove(shown("uno", { files: ["uploads/"] })), held);
      expect(since.copies).toEqual([{ handle: "uno", files: ["uploads/", "dev.db"] }]);
      // A page from before the files were named lets go of none.
      const older = yield* asking(state, remove(shown("uno")), held);
      expect(older.detail).toBe(first.detail);
      const four = ["dev.db", "dev.db-shm", "dev.db-wal", "uploads/"];
      expect((yield* asking(state, remove(), { uno: four })).detail).toContain(
        "holds dev.db, dev.db-shm, dev.db-wal and uploads/, saved",
      );
      const whole = yield* asking(state, { _tag: "removeCrew" }, held);
      expect([whole.copies?.length, whole.read]).toEqual([1, ["uno"]]);
      expect((yield* asking(state, remove(), { uno: [] })).copies).toBe(undefined);
    }),
);

// witness: apps/server/src/zerops/crew/engine/copyHolds.ts | const files = isCopyUnread(state, member.handle) && read?.length === 0 ? null : read; → const files = read;
it.effect(
  "CD-HOLDSUNREAD: A copy nobody could read is said to be unread, never empty; one on a lease nobody lets go of is left to zcp's own read; breaks: an older zcp's silence is taken for an empty copy",
  () =>
    Effect.gen(function* () {
      const remove = { _tag: "removeCrewmate", handle: "uno", discardUnlanded: false };
      const onService = yield* asking(crew(writer("uno", "Uno")), remove, { uno: null });
      expect(onService.copies).toEqual([{ handle: "uno", files: null }]);
      expect(onService.detail).toContain(
        "Uno's copy couldn't be read, so what only it holds isn't known.",
      );
      const ahead = writer("uno", "Uno", { lane: { state: "ready", stats: { ahead: 2 } } });
      const withWork = yield* asking(crew(ahead), remove, { uno: null });
      expect(withWork.copies).toEqual([{ handle: "uno", files: null, unlanded: true }]);
      expect(withWork.detail).toContain("isn't known, and it has work not landed yet.");
      const leased = crew(writer("uno", "Uno", { pool: "apppool" }));
      expect((yield* asking(leased, remove, { uno: null })).copies).toBe(undefined);
      const standing = {
        ...leased,
        attention: [{ id: copyUnreadRowId("uno"), handle: "uno", taskId: null, text: "", at: 1 }],
      } as CrewState;
      expect((yield* asking(standing, remove, { uno: [] })).copies).toEqual([
        { handle: "uno", files: null },
      ]);
      const told = { ...remove, discardUnlanded: true, copy: shown("uno", { files: null }) };
      expect((yield* asking(standing, told, { uno: null })).copies).toBe(undefined);
      // Read after all: the yes was to files nobody could name.
      expect((yield* asking(standing, told, { uno: ["dev.db"] })).copies).toEqual([
        { handle: "uno", files: ["dev.db"] },
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/copyHolds.ts | (named.endsWith("/") && file.startsWith(named)) → file.startsWith(named)
it("CD-LETGO: A folder let go covers what is in it, a file only itself, and a copy that couldn't be read is covered only by a yes that was told so, which covers no file read since", () => {
  expect(isLetGo(["uploads/a.png"], ["uploads/"])).toBe(true);
  expect(isLetGo(["dev.db-wal"], ["dev.db"])).toBe(false);
  expect(isLetGo(null, ["uploads/"])).toBe(false);
  expect(isLetGo(["dev.db"], null)).toBe(false);
  expect([isLetGo(null, null), isLetGo([], null)]).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/engine/copyHolds.ts | named === undefined || → named === undefined || !named.answered ||
it("CD-PARKEDSTANDS: A builder's copy counts as ended only once zcp names its lease no more or finds nothing on it; one parked, or that zcp didn't tell of, still holds its work; breaks: a builder goes with no word of the work on a lease parked since", () => {
  const lea = writer("lea", "Lea", { host: "tinypool-1", pool: "tinypool" });
  const ended = (
    hosts: ReadonlyArray<{ readonly host: string; readonly answered: boolean }> | undefined,
    mounted: ReadonlyArray<string> = [],
    lines: ReadonlyArray<string> = [],
  ) =>
    endedCopiesOf({
      leaving: [lea],
      mounts: { _tag: "available", repositories: mounted.map((host) => ({ host })) } as never,
      inventory:
        hosts === undefined
          ? undefined
          : ({ readAt: "", hosts, lines: lines.map((host) => ({ host })) } as never),
    });
  const answers = [{ host: "tinypool-1", answered: true }];
  expect({
    parked: ended([{ host: "tinypool-1", answered: false }]),
    untold: ended(undefined),
    mounted: ended([], ["tinypool-1"]),
    unmountedOnly: ended(answers, [], ["tinypool-1"]),
    released: ended([]),
    takenBack: ended(answers),
  }).toEqual({
    parked: [],
    untold: [],
    mounted: [],
    unmountedOnly: [],
    released: ["lea"],
    takenBack: ["lea"],
  });
});
