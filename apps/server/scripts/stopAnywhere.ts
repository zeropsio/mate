/**
 * Every stop of the law of a stop (`stopAnywhere/harness.ts`), by hand, before a release that
 * touches the put-in, the start or the save:
 *
 *   node apps/server/scripts/stopAnywhere.ts [--only PUTIN,SAVE,START] [--at-once 6]
 *
 * Each sequence is played through once to list its changes; then every change is stopped at, each
 * way it can be (before, after with its answer lost, a write cut in the middle), and the Mate is
 * started again on that disk; `START` stops a turn's end where it leaves work behind and then every
 * change of the start after it. Plays are independent: `--at-once` runs that many together. Prints
 * each red stop by its step, then the count and the time; exits 1 on a red.
 */
import * as Clock from "effect/Clock";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as References from "effect/References";

import {
  type End,
  layer,
  play,
  SEQUENCES,
  type Sequence,
  type Stop,
} from "./stopAnywhere/harness.ts";

const argument = (name: string) => {
  const at = process.argv.indexOf(name);
  return at < 0 ? undefined : process.argv[at + 1];
};
const only = argument("--only")?.split(",");
const atOnce = Number(argument("--at-once") ?? "4");
const ENDS: ReadonlyArray<End> = ["before", "after", "half"];

/** One play to make: its sequence, its stop, a stop of the start after it, the agent writing between. */
interface Play {
  readonly sequence: Sequence;
  readonly stop: Stop;
  readonly atStart?: Stop | null;
  readonly between: boolean;
}

const stopsOf = (steps: ReadonlyArray<string>) =>
  steps.flatMap((step, at) =>
    ENDS.filter((end) => end !== "half" || step.startsWith("write")).map((end): Stop => ({
      k: at + 1,
      end,
    })),
  );

const program = Effect.gen(function* () {
  const started = yield* Clock.currentTimeMillis;
  const plays: Array<Play> = [];
  for (const sequence of SEQUENCES.filter(({ id }) => only === undefined || only.includes(id))) {
    const whole = yield* play(sequence, null, false);
    if (whole.wrong.length > 0)
      yield* Console.log(`${sequence.id} played through: ${whole.wrong.join("; ")}`);
    for (const stop of stopsOf(whole.steps))
      plays.push({ sequence, stop, between: stop.k === 2 && stop.end === "after" });
  }
  if (only === undefined || only.includes("START")) {
    const turnEnd = SEQUENCES.find(({ id }) => id === "TURNEND")!;
    const whole = yield* play(turnEnd, null, false);
    const at = (pattern: RegExp) => whole.steps.findIndex((step) => pattern.test(step)) + 1;
    for (const k1 of [
      at(/^move .*\/design\/summit\/\.home\.html\.mate-write/u),
      at(/^move .*\.drawing\/.*\/home\.html → .*\.mate-was$/u),
      at(/^link /u),
    ].filter((k) => k > 0)) {
      const first: Stop = { k: k1, end: "after" };
      const recorded = yield* play(turnEnd, first, false, null);
      for (const stop of stopsOf(recorded.started))
        plays.push({
          sequence: { ...turnEnd, id: "START" },
          stop: first,
          atStart: stop,
          between: false,
        });
    }
  }
  const results = yield* Effect.forEach(
    plays,
    (one) =>
      Effect.map(play(one.sequence, one.stop, one.between, one.atStart), (result) => ({
        one,
        result,
      })),
    { concurrency: atOnce },
  );
  let red = 0;
  for (const { one, result } of results) {
    if (result.wrong.length === 0) continue;
    red += 1;
    const where =
      one.atStart === undefined
        ? `${String(one.stop.k)} ${one.stop.end} (${result.stopped ?? "no stop"})`
        : `${String(one.stop.k)} then ${String(one.atStart?.k)} ${one.atStart?.end ?? ""} (${result.stoppedAtStart ?? "no stop"})`;
    yield* Console.log(`RED ${one.sequence.id} ${where}: ${result.wrong.join("; ")}`);
  }
  yield* Console.log(
    `${String(plays.length)} stops, ${String(red)} red, ${String(Math.round(((yield* Clock.currentTimeMillis) - started) / 1000))} s`,
  );
  if (red > 0) process.exitCode = 1;
});

// The Mates' own logs say nothing here: the table is the answer.
await Effect.runPromise(
  program.pipe(
    Effect.scoped,
    Effect.provide(layer),
    Effect.provideService(References.MinimumLogLevel, "None"),
  ),
);
