import { expect, it } from "@effect/vitest";
import { type CrewFilesPut, CrewCommandError, ZeropsUserId } from "@t3tools/contracts";
import { CREW_BRIEF_FILE, renderCrewHome, type CrewDefinition } from "@t3tools/shared/crewHome";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import type { TurnPrincipal } from "../../ZeropsTurnAdmission.ts";
import { makeCrewTakenGive } from "./crewTakenGive.ts";
import type { BoardGiving } from "./placedFrom.ts";

const crew: CrewDefinition = {
  crew: "crew",
  name: "Builders",
  brief: { title: "Earlier work", text: "Earlier work\n", doneWhen: [] },
  members: [],
};
const had = renderCrewHome(crew);
const task = {
  id: "task-1",
  source: { kind: "board", putBy: "ana", title: "Fix the footer" },
  body: "The footer overlaps on phones.",
} as const;
const start = { stopAtUsagePercent: 80, landing: "lead", devGrant: true } as const;
const owner = ZeropsUserId.make("user-1");

/** A crew's doors that record each put, refusing those whose presses include `refuse`. */
const doors = (refuse: string | undefined, hold?: Deferred.Deferred<void>) => {
  const puts: Array<{
    readonly put: CrewFilesPut;
    readonly principal: TurnPrincipal;
    readonly giving: BoardGiving | undefined;
  }> = [];
  return {
    puts,
    doors: {
      readFiles: (crewId: string) => Effect.succeed({ crewId, files: had }),
      writeFiles: (put: CrewFilesPut, principal: TurnPrincipal, giving?: BoardGiving) =>
        Effect.gen(function* () {
          puts.push({ put, principal, giving });
          if (hold !== undefined) yield* Deferred.await(hold);
          if (put.presses?.some((press) => press._tag === refuse))
            return yield* Effect.fail(
              new CrewCommandError({ reason: "wrong-state", detail: null }),
            );
          return { crewId: put.crewId ?? "crew" };
        }),
    },
  };
};

const briefOf = (put: CrewFilesPut) =>
  put.files.find((file) => file.path === CREW_BRIEF_FILE)?.content ?? null;

// witness: apps/server/src/zerops/crew/engine/crewTakenGive.ts |         task: task.id, → task: "",
it.effect(
  "CD-TAKEN-GIVE: A Take onto a crew writes the task as the crew's brief and starts its run for that task from the main conversation, in one put the Mate runs, as the owner; breaks: the run reports on no task, or a tab's close between the brief and the start leaves the crew briefed and idle",
  () =>
    Effect.gen(function* () {
      for (const origin of [{ take: 41 }, {}] as const) {
        const { puts, doors: crewDoors } = doors(undefined);
        const given = yield* makeCrewTakenGive(crewDoors)({
          task: { ...task, ...origin },
          crew: { crewId: "crew2", start },
          main: "conv-main",
          startedBy: owner,
        });
        expect(given).toBe(true);
        expect(puts).toHaveLength(1);
        const { put, principal, giving } = puts[0]!;
        // The start's proof of its take: no conversation holds the task yet.
        expect(giving).toStrictEqual({ conversationId: "conv-main", task: "task-1", ...origin });
        expect(principal).toEqual({ kind: "crew", startedBy: owner, askedBy: owner });
        expect(put.crewId).toBe("crew2");
        expect(briefOf(put)).toContain("The footer overlaps on phones.");
        expect(put.presses).toStrictEqual([
          { _tag: "briefSave", apply: "nextTurn" },
          {
            _tag: "start",
            ...start,
            from: { conversationId: "conv-main", task: "task-1", ...origin },
            goal: "Fix the footer",
          },
        ]);
      }
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewTakenGive.ts | files: had.files.filter((file) => BRIEF_FILES.has(file.path)), → files: [],
it.effect(
  "CD-TAKEN-REFUSED: A Take whose crew refuses the start gets the crew's brief back and is the Mate's own; one whose crew cannot be read writes nothing; breaks: a crew names a task it was never given, or a taken task is left with nobody on it",
  () =>
    Effect.gen(function* () {
      const refused = doors("start");
      const given = yield* makeCrewTakenGive(refused.doors)({
        task,
        crew: { crewId: "crew2", start },
        main: "conv-main",
        startedBy: owner,
      });
      expect(given).toBe(false);
      expect(refused.puts.map(({ put }) => put.presses?.map((press) => press._tag))).toEqual([
        ["briefSave", "start"],
        ["briefSave"],
      ]);
      expect(briefOf(refused.puts[1]!.put)).toBe(
        had.find((file) => file.path === CREW_BRIEF_FILE)?.content ?? null,
      );
      const unread = doors(undefined);
      expect(
        yield* makeCrewTakenGive(unread.doors)({
          task,
          crew: { crewId: "crew2", start: { landing: "nowhere" } },
          main: "conv-main",
          startedBy: owner,
        }),
      ).toBe(false);
      expect(unread.puts).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewTakenGive.ts | return Effect.forkDetach( → return Effect.forkChild(
it.effect(
  "CD-TAKEN-ONCE: HQ's taken frame told again while its crew is being given the task, its first telling's link closed or not, starts nothing more and is not the Mate's own either; breaks: a repeated frame starts a second run, or puts the task into the main conversation beside the crew",
  () =>
    Effect.gen(function* () {
      const hold = yield* Deferred.make<void>();
      const { puts, doors: crewDoors } = doors(undefined, hold);
      const give = makeCrewTakenGive(crewDoors);
      const input = { task, crew: { crewId: "crew2", start }, main: "conv-main", startedBy: owner };
      const first = yield* Effect.forkChild(give(input));
      for (let turn = 0; turn < 5; turn++) yield* Effect.yieldNow;
      expect(yield* give(input)).toBe(true);
      // HQ's link closes while the put runs: the wait ends, the give does not.
      yield* Fiber.interrupt(first);
      const again = yield* Effect.forkChild(give(input));
      for (let turn = 0; turn < 5; turn++) yield* Effect.yieldNow;
      yield* Deferred.succeed(hold, undefined);
      expect(yield* Fiber.join(again)).toBe(true);
      for (let turn = 0; turn < 5; turn++) yield* Effect.yieldNow;
      expect(puts).toHaveLength(1);
    }),
);
