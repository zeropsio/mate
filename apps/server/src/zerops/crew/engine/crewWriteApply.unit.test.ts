import { expect, it } from "@effect/vitest";
import { type CrewCommand, CrewCommandError } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";

import { crewHomeAccess, writeThenPress } from "./crewWriteApply.ts";

/** A Mate's crew homes and presses as one put leaves them, the presses named `refused` refused. */
const homesAfter = (
  then: ReadonlyArray<CrewCommand>,
  refused: ReadonlyArray<string>,
  isNew = true,
  listed?: Array<string>,
) =>
  Effect.gen(function* () {
    const homes = new Set(["crew5"]);
    const pressed: Array<string> = [];
    const ended: Array<string | null> = [];
    const feed = { listCrews: Effect.sync(() => void listed?.push(...homes)) };
    const scope = yield* Scope.make();
    const exit = yield* Effect.exit(
      writeThenPress(
        {
          ...feed,
          write: Effect.sync(() => {
            homes.add("crew6");
            return "crew6";
          }),
          presses: then,
          press: (_crew, command) =>
            refused.includes(command._tag)
              ? Effect.fail(new CrewCommandError({ reason: "wrong-state", detail: null }))
              : Effect.sync(() => void pressed.push(command._tag)),
          ended: (refusal) => Effect.sync(() => void ended.push(refusal?.reason ?? null)),
          takeBack: isNew
            ? (crewId) =>
                Effect.sync(() => {
                  homes.delete(crewId);
                })
            : undefined,
        },
        scope,
        yield* Semaphore.make(1),
      ),
    );
    return { ok: Exit.isSuccess(exit), homes: [...homes], pressed, ended };
  });

// witness: apps/server/src/zerops/crew/engine/crewWriteApply.ts | Effect.tapError(steps.ended), → Effect.tapError(() => Effect.void),
it.effect(
  "CD-STARTTOLD: How a put's presses ended is told as they end, the refusal where one was refused; breaks: a start refused on one screen is known nowhere else, so the Mate says nothing holds its crew",
  () =>
    Effect.gen(function* () {
      const apply: CrewCommand = { _tag: "apply" };
      expect([
        (yield* homesAfter([apply], ["apply"])).ended,
        (yield* homesAfter([apply], [])).ended,
      ]).toEqual([["wrong-state"], [null]]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewWriteApply.ts | const takeBack = index === 0 ? steps.takeBack : undefined; → const takeBack = undefined;
it.effect(
  "CD-CREATE-REFUSED: A new crew's put whose Apply the Mate refused leaves no home behind and fails; one applied keeps its home and runs its presses in order; a standing crew's refused press keeps its files; breaks: a refused Create leaves a crew that never stood on the Mate, which its cards and Board then take for its crew",
  () =>
    Effect.gen(function* () {
      const apply: CrewCommand = { _tag: "apply" };
      const briefSave: CrewCommand = { _tag: "briefSave" } as CrewCommand;
      expect([
        yield* homesAfter([apply], ["apply"]),
        yield* homesAfter([apply, briefSave], []),
        yield* homesAfter([apply], ["apply"], false),
      ]).toEqual([
        { ok: false, homes: ["crew5"], pressed: [], ended: ["wrong-state"] },
        { ok: true, homes: ["crew5", "crew6"], pressed: ["apply", "briefSave"], ended: [null] },
        { ok: false, homes: ["crew5", "crew6"], pressed: [], ended: ["wrong-state"] },
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewWriteApply.ts | if (steps.takeBack === undefined || steps.presses.length === 0) yield* listCrews; → yield* listCrews;
it.effect(
  "CD-CREATELIST: The crew list never shows a new crew that its first Apply removes, but includes saved drafts and crews that pass Apply; breaks: a temporary crew replaces the card that would show why creation failed",
  () =>
    Effect.gen(function* () {
      const apply: CrewCommand = { _tag: "apply" };
      const save: CrewCommand = { _tag: "briefSave", apply: "nextTurn" };
      for (const [isNew, presses, refused, expected] of [
        [true, [apply], ["apply"], ["crew5"]],
        [true, [apply], [], ["crew5", "crew6"]],
        [true, [apply, save], ["briefSave"], ["crew5", "crew6"]],
        [true, [], [], ["crew5", "crew6"]],
        [false, [apply], ["apply"], ["crew5", "crew6"]],
      ] as const) {
        const listed: Array<string> = [];
        yield* homesAfter(presses, refused, isNew, listed);
        expect([...new Set(listed)]).toEqual(expected);
      }
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewWriteApply.ts | read: local.withPermits(1), → read: homeWrites.withPermits(1),
it.effect(
  "CD-READREMOVAL: While removal checks a copy, only the removed crew's files wait for the outcome",
  () =>
    Effect.gen(function* () {
      const writes = yield* Semaphore.make(1);
      const first = crewHomeAccess(writes);
      const second = crewHomeAccess(writes);
      const checking = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const homes = new Set(["crew1", "crew2"]);
      const removal = yield* Effect.gen(function* () {
        yield* Deferred.succeed(checking, undefined);
        yield* Deferred.await(release);
        homes.delete("crew1");
      }).pipe(first.remove, first.write, Effect.forkChild);
      yield* Deferred.await(checking);
      const reads = yield* Effect.forEach([first, second], (access, index) =>
        access
          .read(Effect.sync(() => homes.has(`crew${index + 1}`)))
          .pipe(Effect.forkChild({ startImmediately: true })),
      );
      const ready = reads.map((read) => read.pollUnsafe() !== undefined);
      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(removal);
      expect([ready, yield* Effect.forEach(reads, (read) => Fiber.join(read))]).toEqual([
        [false, true],
        [false, true],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewWriteApply.ts | crewWriteRefusal(named.id, yield* named.homes, yield* named.recorded) → crewWriteRefusal(undefined, yield* named.homes, yield* named.recorded)
it.effect(
  "CD-RENAMEQUEUED: A rename queued behind removal cannot recreate the home or apply the crew",
  () =>
    Effect.gen(function* () {
      const writes = yield* Semaphore.make(1);
      const homes = new Set(["crew1"]);
      const actions: string[] = [];
      yield* writes.take(1);
      const rename = yield* writeThenPress(
        {
          named: {
            id: "crew1",
            homes: Effect.sync(() => [...homes]),
            recorded: Effect.succeed(new Set(["crew1"])),
          },
          write: Effect.sync(() => {
            actions.push("write");
            homes.add("crew1");
          }),
          presses: [{ _tag: "apply" }],
          press: (_, command) => Effect.sync(() => actions.push(command._tag)),
          takeBack: undefined,
          ended: () => Effect.void,
        },
        yield* Effect.scope,
        writes,
      ).pipe(Effect.forkChild({ startImmediately: true }));
      yield* Effect.yieldNow;
      homes.delete("crew1");
      yield* writes.release(1);
      const result = yield* Fiber.join(rename).pipe(
        Effect.match({ onFailure: (error) => error.reason, onSuccess: () => "saved" }),
      );
      expect([result, [...homes], actions]).toEqual(["wrong-state", [], []]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewWriteApply.ts | Effect.forkIn( → Effect.forkChild(
it.effect(
  "CD-CREATE-WHOLE: A put's presses run to their end once its write started, its request cut or not, and the Mate's own end stops them; breaks: a tab closed between the write and the Apply leaves a crew home that never stood, or a press that waits holds the Mate's shutdown",
  () =>
    Effect.gen(function* () {
      const pressed: Array<string> = [];
      const reached = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const scope = yield* Scope.make();
      const put = yield* Effect.forkChild(
        writeThenPress(
          {
            write: Effect.succeed("crew6"),
            presses: [{ _tag: "apply" }],
            press: () =>
              Deferred.succeed(reached, undefined).pipe(
                Effect.andThen(Deferred.await(release)),
                Effect.andThen(Effect.sync(() => void pressed.push("apply"))),
              ),
            takeBack: undefined,
            ended: () => Effect.void,
          },
          scope,
          yield* Semaphore.make(1),
        ),
      );
      yield* Deferred.await(reached);
      // The tab goes: its request is cut while the Apply runs.
      const cut = yield* Effect.forkChild(Fiber.interrupt(put));
      // The cut reaches the put before the Apply is let on.
      yield* Effect.yieldNow;
      yield* Effect.yieldNow;
      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(cut);
      expect(pressed).toEqual(["apply"]);
      // A press that never ends is stopped by the engine's end, its request still waiting.
      const started = yield* Deferred.make<void>();
      const stopped = yield* Deferred.make<void>();
      yield* Effect.forkChild(
        writeThenPress(
          {
            write: Effect.succeed("crew7"),
            presses: [{ _tag: "apply" }],
            press: () =>
              Deferred.succeed(started, undefined).pipe(
                Effect.andThen(Effect.never),
                Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
              ),
            takeBack: undefined,
            ended: () => Effect.void,
          },
          scope,
          yield* Semaphore.make(1),
        ),
      );
      yield* Deferred.await(started);
      yield* Scope.close(scope, Exit.void);
      // The scope's close interrupts the job and lets it end on its own turn.
      for (let turn = 0; turn < 5; turn++) yield* Effect.yieldNow;
      expect(yield* Deferred.isDone(stopped)).toBe(true);
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewWriteApply.ts | Semaphore.withPermits(homeWrites, 1), → Semaphore.withPermits(Semaphore.makeUnsafe(1), 1),
it.effect(
  "CD-BRIEFPUT: When two people save a brief at once, the run starts with the brief that its own request wrote",
  () =>
    Effect.gen(function* () {
      const homeWrites = yield* Semaphore.make(1);
      let home = "";
      let applied = "";
      let started = "";
      const competingSave = Semaphore.withPermitsIfAvailable(
        homeWrites,
        1,
      )(
        Effect.sync(() => {
          home = "second";
          applied = home;
        }),
      );
      yield* writeThenPress(
        {
          write: Effect.sync(() => {
            home = "first";
          }),
          presses: [
            { _tag: "briefSave", apply: "nextTurn" },
            { _tag: "start", stopAtUsagePercent: null, landing: "person", devGrant: false },
          ],
          press: (_, command) =>
            Effect.gen(function* () {
              yield* competingSave;
              if (command._tag === "briefSave") applied = home;
              if (command._tag === "start") started = applied;
            }),
          takeBack: undefined,
          ended: () => Effect.void,
        },
        yield* Effect.scope,
        homeWrites,
      );
      expect(started).toBe("first");
    }),
);
