/**
 * The person's word that the Mate may click and type while they use their computer, for as long as it
 * holds. Every way they give it comes here and every way they end it ends here: the press on the page,
 * and a message they wrote, which holds for the run it reached. The computer's own hands go by it, before
 * each click, and forget it by themselves, so it is said there again and again from here. It counts as
 * ended once the computer said so: until then the page goes on showing it.
 *
 * It lives in memory alone. After a restart only what they say since counts, and so it is after they
 * ended it: what they said before that never brings it back.
 *
 * @module zerops/computer/goAheads
 */
import type { ZeropsComputerGoAhead } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import type * as Scope from "effect/Scope";

import type { HandsAnswer, HandsAsked } from "./wire.ts";

/** What the computer made of it: also that its connector is from before go-aheads, or that it is away. */
export type HandsHeard = HandsAnswer | "too-old" | "away";

export interface GoAheadGiven {
  readonly computer: string;
  /** When the person said it. */
  readonly at: number;
  /** What they said, as the page shows it back to them; absent: they pressed it there. */
  readonly said?: string;
  /** It holds for this run alone, the one their message reached; a press holds for none. */
  readonly in?: { readonly conversation: string; readonly run: string };
}

/** Said again well before it runs out there, so one lost word ends nothing. */
const HOLDS_SECONDS = 90;
const AGAIN = Duration.seconds(30);
/** A computer that did not answer is asked again this soon. */
const AWAY_AGAIN = Duration.seconds(5);
/** Pressed on the page it is for no run: it ends once the Mate has left the apps alone this long. */
const PRESS_QUIET_MS = 10 * 60_000;

/** What it holds for, in one word: said again for the same, the later word stands. */
const scopeOf = ({ in: held }: GoAheadGiven): string =>
  held === undefined ? "press" : `run ${held.conversation}`;

interface Held {
  readonly given: GoAheadGiven;
  readonly id: string;
  /** Says it again there. */
  fiber: Fiber.Fiber<void> | undefined;
}

export interface GoAheads {
  readonly give: (given: GoAheadGiven) => Effect.Effect<HandsHeard>;
  /** The person ended it: whether the computer heard that, which is asked on where it did not. */
  readonly end: (computer: string) => Effect.Effect<boolean>;
  /** Something of theirs that ends the Mate's work there ended it too: waits for no answer. */
  readonly over: (computer: string) => Effect.Effect<void>;
  /** The person took their word back, wherever it held: whether every computer heard that. */
  readonly endAll: Effect.Effect<boolean>;
  /** A run of the conversation ended; `run` is the one it is on now. */
  readonly workEnded: (conversation: string, run: string | undefined) => Effect.Effect<void>;
  /** What holds there, as the page shows it. */
  readonly shown: (computer: string) => ZeropsComputerGoAhead | undefined;
}

export const makeGoAheads = (options: {
  readonly tell: (computer: string, asked: HandsAsked) => Effect.Effect<HandsHeard>;
  readonly changed: Effect.Effect<void>;
}): Effect.Effect<GoAheads, never, Scope.Scope> =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    /** What was said up to then goes for nothing. */
    let endedAll = yield* Clock.currentTimeMillis;
    const started = endedAll;
    const endedAt = new Map<string, number>();
    const held = new Map<string, Held>();
    /** Ended here, and the computer did not say yet that it heard. */
    const ending = new Map<string, Held>();
    let made = 0;

    /** Its own, or it was ended meanwhile. */
    const holds = (one: Held) => held.get(one.id) === one;
    /** Until the computer heard it, or it ran out there by itself. */
    const takeBack = (computer: string, id: string) =>
      Effect.gen(function* () {
        for (let gone = 0; gone < HOLDS_SECONDS; gone += Duration.toSeconds(AWAY_AGAIN)) {
          const heard = yield* options.tell(computer, { id, seconds: 0, ago: 0 });
          if (heard !== "away") return;
          yield* Effect.sleep(AWAY_AGAIN);
        }
      });
    /** Goes on to its end also when whoever asked for it is gone, as a page closed right after a press. */
    const toItsEnd = <A>(asked: Effect.Effect<A>) =>
      asked.pipe(Effect.forkIn(scope), Effect.flatMap(Fiber.join));
    /** Nothing of it is said again from here on. */
    const stop = (which: (one: Held) => boolean) =>
      Effect.gen(function* () {
        const over = [...held.values()].filter(which);
        for (const one of over) {
          held.delete(one.id);
          ending.set(one.id, one);
          if (one.fiber !== undefined) yield* Fiber.interrupt(one.fiber);
        }
        return over;
      });
    const heardEnd = ({ id }: Held) =>
      Effect.suspend(() => (ending.delete(id) ? options.changed : Effect.void));
    const goOnEnding = (one: Held) =>
      takeBack(one.given.computer, one.id).pipe(
        Effect.andThen(heardEnd(one)),
        Effect.forkIn(scope),
      );
    const drop = (which: (one: Held) => boolean) =>
      stop(which).pipe(Effect.flatMap(Effect.forEach(goOnEnding, { discard: true })));

    /** Ended by the person: answers once each computer heard it, and is asked on where one did not. */
    const endHeard = (which: (one: Held) => boolean) =>
      Effect.gen(function* () {
        yield* stop(which);
        const heard = yield* Effect.forEach(
          [...ending.values()].filter(which),
          (one) =>
            Effect.gen(function* () {
              const { computer } = one.given;
              const said = yield* options.tell(computer, { id: one.id, seconds: 0, ago: 0 });
              if (said === "away") yield* goOnEnding(one);
              else yield* heardEnd(one);
              return said !== "away";
            }),
          { concurrency: "unbounded" },
        );
        return heard.every((yes) => yes);
      }).pipe(toItsEnd);

    const say = (one: Held) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        return yield* options.tell(one.given.computer, {
          id: one.id,
          seconds: HOLDS_SECONDS,
          ago: Math.max(0, now - one.given.at),
          ...(one.given.in === undefined ? {} : { conversation: one.given.in.conversation }),
        });
      });
    const again = (one: Held) =>
      Effect.gen(function* () {
        let pause = AGAIN;
        while (holds(one)) {
          yield* Effect.sleep(pause);
          const heard = yield* say(one);
          pause = heard === "away" ? AWAY_AGAIN : AGAIN;
          // Away it may come back, and the word still stands; ended there, it is over here too.
          if (heard === "away") continue;
          const over =
            heard === "too-old" ||
            !heard.held ||
            (one.given.in === undefined && (heard.quietMs ?? 0) > PRESS_QUIET_MS);
          // Not from its own fiber: that one ends with it.
          if (over) return yield* drop((other) => other === one).pipe(Effect.forkIn(scope));
        }
      }).pipe(Effect.asVoid);

    return {
      give: (given) =>
        Effect.gen(function* () {
          if (given.at <= Math.max(endedAll, endedAt.get(given.computer) ?? 0))
            return { held: false };
          // Said once more it goes on as the same one: what it lets the Mate do meanwhile is not cut.
          const before = [...held.values()].find(
            (one) => one.given.computer === given.computer && scopeOf(one.given) === scopeOf(given),
          );
          made += 1;
          const one: Held = { given, id: before?.id ?? `${started}-${made}`, fiber: undefined };
          held.set(one.id, one);
          if (before?.fiber !== undefined) yield* Fiber.interrupt(before.fiber);
          const heard = yield* say(one);
          if (!holds(one)) return { held: false };
          if (typeof heard === "string" || !heard.held) {
            // Its answer was lost, so it may hold there all the same: it is ended as any other.
            if (heard === "away") yield* drop((other) => other === one);
            else held.delete(one.id);
            yield* options.changed;
            return heard;
          }
          one.fiber = yield* Effect.forkIn(again(one), scope);
          yield* options.changed;
          return heard;
        }).pipe(toItsEnd),
      end: (computer) =>
        Effect.gen(function* () {
          endedAt.set(computer, yield* Clock.currentTimeMillis);
          return yield* endHeard((one) => one.given.computer === computer);
        }),
      over: (computer) => drop((one) => one.given.computer === computer),
      endAll: Effect.gen(function* () {
        endedAll = yield* Clock.currentTimeMillis;
        return yield* endHeard(() => true);
      }),
      workEnded: (conversation, run) =>
        drop(
          ({ given: { in: held } }) =>
            held !== undefined && held.conversation === conversation && held.run !== run,
        ),
      shown: (computer) => {
        const one = [
          ...[...held.values()].filter(({ fiber }) => fiber !== undefined),
          ...ending.values(),
        ].find(({ given }) => given.computer === computer);
        if (one === undefined) return undefined;
        return one.given.said === undefined ? {} : { said: one.given.said };
      },
    };
  });
