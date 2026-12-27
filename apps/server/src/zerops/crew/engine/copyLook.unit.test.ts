import { crewOwnerId } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import type { CrewInput } from "./command.ts";
import { lookAtUnreadCopies } from "./copyLook.ts";
import {
  copyUnreadRowId,
  copyUnreadWords,
  initialCrewState,
  type CrewState,
  type MemberRecord,
} from "./state.ts";

const writer = (handle: string, host: string): MemberRecord =>
  ({ handle, host, kind: "writer", active: null, lane: { state: "ready" } }) as MemberRecord;

const crew = (unread: ReadonlyArray<string>): CrewState => ({
  ...initialCrewState(crewOwnerId("main")),
  order: ["pip", "quinn", "rhea"],
  members: {
    pip: writer("pip", "appdev"),
    quinn: writer("quinn", "appdev"),
    rhea: writer("rhea", "apidev"),
  },
  attention: unread.map((handle) => ({
    id: copyUnreadRowId(handle),
    handle,
    taskId: null,
    text: copyUnreadWords("appdev", "unmounted"),
    at: 1,
  })),
});

// witness: apps/server/src/zerops/crew/engine/copyLook.ts |     const due = unread.filter(({ handle }) => (asked.get(handle)?.from ?? 0) <= now); →     const due = unread;
it.effect(
  "CD-COPYLOOK: While a need says a copy can't be read the Mate looks at that copy alone, once a minute, tells the crew only once it reads or can't be read for another reason, and asks ever more slowly while its sweep still fails; breaks: a mount that came back is noticed only by a restart, or an unread copy fills the crew's record",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let state = crew([]);
        let found: "unknown" | "unmounted" | "git" | "reads" = "unmounted";
        const looked: Array<string> = [];
        const told: Array<CrewInput> = [];
        yield* lookAtUnreadCopies({
          crewState: Effect.sync(() => state),
          look: (host, handle) =>
            Effect.sync(() => {
              looked.push(`${host}: ${handle}`);
              return found;
            }),
          tell: (input) => Effect.sync(() => void told.push(input)),
        });
        yield* TestClock.adjust("5 minutes");
        expect(looked).toEqual([]);
        state = crew(["pip"]);
        yield* TestClock.adjust("2 minutes");
        expect([looked, told]).toEqual([["appdev: pip", "appdev: pip"], []]);
        found = "unknown";
        yield* TestClock.adjust("1 minute");
        expect(told).toEqual([]);
        // Mounted again, yet broken: another cause than its row says.
        found = "git";
        yield* TestClock.adjust("1 minute");
        expect(told).toEqual([{ _tag: "CopyReads", handle: "pip" }]);
        found = "reads";
        // Its sweep keeps failing: asked after 1, 2, 4, 8 minutes, not each one.
        yield* TestClock.adjust("15 minutes");
        expect(told.length).toBe(5);
        state = crew([]);
        yield* TestClock.adjust("1 minute");
        state = crew(["pip"]);
        yield* TestClock.adjust("1 minute");
        expect(told.length).toBe(6);
      }),
    ),
);
