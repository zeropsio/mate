import { expect, it } from "@effect/vitest";
import { type CrewCommand, CrewCommandError } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Scope from "effect/Scope";

import { writeThenPress } from "./crewWriteApply.ts";

/** A Mate's crew homes and presses as one put leaves them, the presses named `refused` refused. */
const homesAfter = (
  then: ReadonlyArray<CrewCommand>,
  refused: ReadonlyArray<string>,
  isNew = true,
) =>
  Effect.gen(function* () {
    const homes = new Set(["crew5"]);
    const pressed: Array<string> = [];
    const ended: Array<string | null> = [];
    const scope = yield* Scope.make();
    const exit = yield* Effect.exit(
      writeThenPress(
        {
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
        ),
      );
      yield* Deferred.await(started);
      yield* Scope.close(scope, Exit.void);
      // The scope's close interrupts the job and lets it end on its own turn.
      for (let turn = 0; turn < 5; turn++) yield* Effect.yieldNow;
      expect(yield* Deferred.isDone(stopped)).toBe(true);
    }),
);
