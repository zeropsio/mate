import type { UpdateIdleFacts } from "../update/MateUpdateDrain.ts";
import { overridableBlocker } from "../update/NativeResume.ts";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import { MATE_UPDATE_DRAIN_MINUTES } from "@t3tools/shared/mateAutoUpdatePolicy";

export const MATE_UPDATE_DRAIN_DEADLINE = Duration.minutes(MATE_UPDATE_DRAIN_MINUTES);

/**
 * How long a Mate stays quiet after its last turn before an automatic update may restart it: the
 * person reads the answer, and may answer it, before the Mate goes away for its update.
 */
const MATE_UPDATE_QUIET = Duration.minutes(1);

/**
 * How long the organisation's automatic update waits on this server before it holds a working
 * crew ({@link updateCrewHold}): until then the crew works on and the update takes the first idle,
 * quiet moment, so a release published mid-piece never freezes reviews and next pieces.
 */
const MATE_UPDATE_CREW_PATIENCE = Duration.hours(1);

/** The blocker an automatic update waits on through that quiet minute. */
const QUIET = "a quiet minute after the last turn";

/** What an automatic update waits on before it closes admission. */
interface UpdateQuietFacts extends UpdateIdleFacts {
  /** When the Mate's last turn ended (epoch ms); absent when it has had none. */
  readonly lastTurnEndedAt: number | undefined;
}

/** How long, from `now`, until the Mate has been quiet for `quietMs`: 0 once it has. */
function quietWaitMs(input: {
  readonly lastTurnEndedAt: number | undefined;
  readonly refusedAt: number | undefined;
  readonly now: number;
  readonly quietMs: number;
}): number {
  const since = Math.max(input.lastTurnEndedAt ?? -Infinity, input.refusedAt ?? -Infinity);
  return Math.max(0, since + input.quietMs - input.now);
}

export interface DrainPorts {
  /**
   * The drain's crew hold, as {@link updateCrewHold} chose it. Held, from the drain's start until
   * it is called off: a turn the crew sends on its own waits, so a Mate whose crew works finds a
   * moment with no turn running. A turn running is never cut. Under the loader a busy answer keeps
   * it: the wait behind that answer ({@link holdUntilNextDrain}) owns it from there.
   */
  readonly hold: Effect.Effect<void>;
  readonly release: Effect.Effect<void>;
  readonly begin: Effect.Effect<void>;
  readonly cancel: Effect.Effect<void>;
  readonly facts: Effect.Effect<UpdateIdleFacts>;
  readonly quiesce: Effect.Effect<UpdateIdleFacts>;
  readonly changed: Effect.Effect<void>;
  /**
   * An automatic update's wait, with admission still open, for the Mate to be idle and quiet for
   * {@link MATE_UPDATE_QUIET} past its last turn: an answer is never followed straight away by a
   * restart. Absent for an update the person asked for, which closes admission at once.
   */
  readonly quiet?: Effect.Effect<UpdateQuietFacts>;
  /**
   * The release loader's drain (rev 7): answered at once. Where the drain would wait (on work, or
   * on the quiet minute) it answers not drained with what it would wait on; the server's own wait
   * ({@link holdUntilNextDrain}) then wakes the loader, the crew held meanwhile when the drain
   * holds it.
   */
  readonly atOnce?: boolean;
}

/** A drain's answer: drained, or not, with the blockers it last waited on (none when it did not wait). */
export type MateUpdateDrained =
  | { readonly drained: true }
  | { readonly drained: false; readonly waitedOn: ReadonlyArray<string> };

/** Time limits the wait; only committed engine and process evidence can prove idle. */
export function drainMateUpdate(
  ports: DrainPorts,
  deadline: Duration.Input = MATE_UPDATE_DRAIN_DEADLINE,
  quiet: Duration.Input = MATE_UPDATE_QUIET,
): Effect.Effect<MateUpdateDrained> {
  let drained = false;
  // Under the loader a busy answer hands the crew hold to the wait behind it; any other end of a
  // drain that did not drain (a deadline, an interruption) lets the crew go.
  let handedOver = false;
  // What the drain last waited on: a refused drain names it in the runtime log and its answer.
  let waitedOn: ReadonlyArray<string> = [];
  const waitOn = (facts: UpdateIdleFacts) =>
    Effect.suspend(() => {
      const words = facts.blockers.join("; ");
      if (words === waitedOn.join("; ")) return Effect.void;
      waitedOn = facts.blockers;
      return Effect.logInfo(`mate update: waiting on ${words}`);
    });
  const quietMs = Duration.toMillis(quiet);
  // When admission last closed onto work: the quiet wait starts over from there.
  let refusedAt: number | undefined;
  /** Waits, admission open, until the Mate is idle and quiet; false when the loader's drain answers busy at once. */
  const awaitQuiet = (facts: Effect.Effect<UpdateQuietFacts>) =>
    Effect.gen(function* () {
      while (true) {
        const now = yield* Clock.currentTimeMillis;
        const read = yield* facts;
        if (!read.idle) {
          yield* waitOn(read);
          if (ports.atOnce === true) return false;
          yield* ports.changed;
          continue;
        }
        const wait = quietWaitMs({
          lastTurnEndedAt: read.lastTurnEndedAt,
          refusedAt,
          now,
          quietMs,
        });
        if (wait === 0) return true;
        yield* waitOn({ idle: false, blockers: [QUIET] });
        if (ports.atOnce === true) return false;
        // A timed wake: nothing else may happen before the minute is up.
        yield* Effect.raceFirst(ports.changed, Effect.sleep(Duration.millis(wait)));
      }
    });
  return Effect.gen(function* () {
    yield* ports.hold;
    const wait = Effect.gen(function* () {
      while (true) {
        if (ports.quiet !== undefined && !(yield* awaitQuiet(ports.quiet))) return false;
        yield* ports.begin;
        while (true) {
          const facts = yield* ports.facts;
          if (facts.idle) {
            const settled = yield* ports.quiesce;
            if (settled.idle) return true;
            yield* waitOn(settled);
          } else yield* waitOn(facts);
          if (ports.quiet !== undefined) {
            // Work began as admission closed: reopen it, and wait for quiet again.
            yield* ports.cancel;
            refusedAt = yield* Clock.currentTimeMillis;
            break;
          }
          if (ports.atOnce === true) return false; // work came as admission closed: it opens again
          yield* ports.changed;
        }
      }
    });
    const result = yield* wait.pipe(Effect.timeoutOption(deadline));
    drained = Option.isSome(result) && result.value;
    handedOver = !drained && ports.atOnce === true;
    if (Option.isNone(result))
      yield* Effect.logInfo(
        `mate update: not idle before the drain deadline: ${waitedOn.join("; ")}`,
      );
    return drained ? { drained: true as const } : { drained: false as const, waitedOn };
  }).pipe(
    Effect.ensuring(
      Effect.suspend(() =>
        drained
          ? Effect.void
          : handedOver
            ? ports.cancel
            : ports.cancel.pipe(Effect.andThen(ports.release)),
      ),
    ),
  );
}

/**
 * The server's own wait behind a busy answer to the release loader's drain (rev 7): admission
 * open, until the Mate is idle and, for an automatic update, quiet for {@link MATE_UPDATE_QUIET}
 * past its last turn. Then the caller writes one `wake` request.
 */
export const awaitUpdateQuiet = (
  ports: {
    readonly changed: Effect.Effect<void>;
    readonly quiet: Effect.Effect<UpdateQuietFacts>;
  },
  quiet: Duration.Input = MATE_UPDATE_QUIET,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const quietMs = Duration.toMillis(quiet);
    while (true) {
      const read = yield* ports.quiet;
      if (!read.idle) {
        yield* ports.changed;
        continue;
      }
      const now = yield* Clock.currentTimeMillis;
      const wait = quietWaitMs({
        lastTurnEndedAt: read.lastTurnEndedAt,
        refusedAt: undefined,
        now,
        quietMs,
      });
      if (wait === 0) return;
      yield* Effect.raceFirst(ports.changed, Effect.sleep(Duration.millis(wait)));
    }
  });

/**
 * The wait behind a busy answer to the loader's drain, holding the crew the drain held, if it held
 * it ({@link updateCrewHold}): a turn the crew sends on its own waits, so the turns running end,
 * the Mate goes quiet ({@link awaitUpdateQuiet}) and the loader is woken (`wake`). Without the hold
 * a crew that hands its next turn on as one ends may never be quiet: an automatic update waits so
 * only through its patience. The hold lasts until a newer drain takes it over, which interrupts
 * this wait and so releases nothing, or until `deadline`; then the crew goes on and the wait goes
 * on without it. A person's work is never held, a running turn never cut.
 */
export const holdUntilNextDrain = (
  ports: {
    readonly changed: Effect.Effect<void>;
    readonly quiet: Effect.Effect<UpdateQuietFacts>;
    readonly release: Effect.Effect<void>;
    readonly wake: Effect.Effect<void>;
  },
  deadline: Duration.Input = MATE_UPDATE_DRAIN_DEADLINE,
  quiet: Duration.Input = MATE_UPDATE_QUIET,
): Effect.Effect<void> =>
  Effect.scoped(
    Effect.gen(function* () {
      const bound = yield* Effect.forkScoped(
        Effect.sleep(deadline).pipe(Effect.andThen(ports.release)),
      );
      yield* awaitUpdateQuiet(ports, quiet);
      yield* ports.wake;
      // Held until the loader's drain, which the wake brings, takes the hold over.
      yield* Fiber.join(bound);
    }),
  );

/**
 * The crew hold a drain takes. An update the person asked for, or a forced one, holds a working
 * crew at once. The organisation's automatic update holds it only once it has waited {@link
 * MATE_UPDATE_CREW_PATIENCE} on this server, counted from `firstDrainAt`, the first drain request
 * this server process received: an update applies by restarting the server, so a restart starts
 * the count afresh, and a newer release does not. Before that the drain and the wait behind its
 * busy answer run without a hold, and the update takes the first moment the Mate is idle and
 * quiet.
 *
 * A drain without the hold starts by letting go of any hold left before it: the route ended the
 * older wait that owned it, and this drain takes its place. Its own release is nothing: the crew
 * hold is one flag, so a release from this drain's end, its deadline or the wait behind its answer
 * would otherwise let go of the hold a later drain, past its patience, took.
 */
export const updateCrewHold = (
  update: { readonly automatic: boolean; readonly force: boolean; readonly firstDrainAt: number },
  crew: { readonly hold: Effect.Effect<void>; readonly release: Effect.Effect<void> },
): Effect.Effect<{ readonly hold: Effect.Effect<void>; readonly release: Effect.Effect<void> }> =>
  Effect.map(Clock.currentTimeMillis, (now) =>
    !update.automatic ||
    update.force ||
    now - update.firstDrainAt >= Duration.toMillis(MATE_UPDATE_CREW_PATIENCE)
      ? crew
      : { hold: crew.release, release: Effect.void },
  );

/**
 * Every owner must affirm idle, including the completed native-close receipt. Each blocker is
 * named once, at its first place: the engine proof reads the pump twice and the drain's final
 * proof joins the engine's list again, and repeats would crowd zcp's capped deferral reason.
 */
export function joinUpdateIdleFacts(...facts: ReadonlyArray<UpdateIdleFacts>): UpdateIdleFacts {
  return {
    idle: facts.every((fact) => fact.idle),
    blockers: [...new Set(facts.flatMap((fact) => fact.blockers))],
  };
}

/** zcp keeps at most this many bytes of a drain's `why` (zcp `docs/mate-contract.md`, The updater seam). */
const UPDATE_WHY_BYTES = 300;

/**
 * A refused drain's `why`: one line, in the person's words, of the work it waited on, which zcp
 * keeps as the update's `postponedWhy` for the version row. A conversation's turn, else its
 * question to the person, leads, after its conversation id and `: ` (the seam's leading `<id>: `),
 * so a client can stop that conversation's run. Any other work is said once, by its crewmate when
 * one is named, else plainly; a session a restart would not resume (the only blocker left once no
 * work is) is said as the conversation lost. None for a drain that waited on nothing (the
 * organisation's word, not the Mate's work).
 */
export function updateHeldWhy(
  waitedOn: ReadonlyArray<string>,
  nameOf: (conversationId: string) => string | undefined,
): string | undefined {
  if (waitedOn.length === 0) return undefined;
  const held = waitedOn.flatMap((blocker) => {
    const named = /^(\S+): (.+)$/u.exec(blocker);
    return named === null ? [] : [{ id: named[1]!, reason: named[2]! }];
  });
  const turn = held.find(({ reason }) => reason === "active run" || reason === "accepted run");
  const asks = held.find(({ reason }) => reason === "open request");
  // Other work, then a session a restart would not resume, named by its crewmate where it has
  // one; neither leads with its id, since no Stop ends a step under way or an idle session.
  const work = waitedOn.filter((blocker) => !overridableBlocker(blocker) && blocker !== QUIET);
  const crewmateWork = held
    .filter(({ reason }) => !overridableBlocker(reason))
    .map(({ id }) => nameOf(id))
    .find((name) => name !== undefined);
  const resume = held.find(({ reason }) => overridableBlocker(reason));
  const resumeName = resume === undefined ? undefined : nameOf(resume.id);
  const words =
    turn !== undefined
      ? `${turn.id}: ${possessive(nameOf(turn.id))} turn hasn't finished`
      : asks !== undefined
        ? `${asks.id}: ${possessive(nameOf(asks.id))} question waits for an answer`
        : crewmateWork !== undefined
          ? `${crewmateWork}'s work hasn't finished`
          : work.length > 0
            ? "Work the Mate started hasn't finished"
            : waitedOn.some(overridableBlocker)
              ? resumeName === undefined
                ? "The Mate would lose track of a conversation"
                : `${resumeName} would lose track of the conversation`
              : "A turn ended less than a minute ago";
  const bytes = new TextEncoder().encode(words);
  return bytes.length <= UPDATE_WHY_BYTES
    ? words
    : new TextDecoder().decode(bytes.slice(0, UPDATE_WHY_BYTES)).replace(/�$/u, "");
}

const possessive = (name: string | undefined) => (name === undefined ? "A" : `${name}'s`);
