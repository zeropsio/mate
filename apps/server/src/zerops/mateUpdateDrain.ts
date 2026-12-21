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
 * crew ({@link holdsCrew}): until then the crew works on and the update takes the first idle,
 * quiet moment, so a release published mid-piece never freezes reviews and next pieces.
 */
const MATE_UPDATE_CREW_PATIENCE = Duration.hours(1);

/** The blocker an automatic update waits on through that quiet minute. */
const QUIET = "a quiet minute after the last turn";

/** A wait's reading: what holds the update, and whether holding the crew helps ({@link holdsCrew}). */
export interface UpdateWaitFacts extends UpdateIdleFacts {
  readonly holdsCrew: boolean;
}

/** What an automatic update waits on before it closes admission. */
interface UpdateQuietFacts extends UpdateWaitFacts {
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

/** The crew hold: taken, a turn the crew sends on its own waits; released, the turns it held go. */
interface CrewHoldPorts {
  readonly hold: Effect.Effect<void>;
  readonly release: Effect.Effect<void>;
}

/**
 * The crew hold as a wait's readings decide it ({@link holdsCrew}): taken or let go as the work
 * that keeps the Mate busy changes, each only when the decision does. A turn running is never cut.
 */
const followCrewHold = (ports: CrewHoldPorts) => {
  let held: boolean | undefined;
  return (holds: boolean) =>
    Effect.suspend(() => {
      if (holds === held) return Effect.void;
      held = holds;
      return holds ? ports.hold : ports.release;
    });
};

export interface DrainPorts extends CrewHoldPorts {
  /**
   * Each reading says whether the drain holds the crew ({@link holdsCrew}), which it follows from
   * then on. Under the loader a busy answer leaves the hold as it stands: the wait behind that
   * answer ({@link holdUntilNextDrain}) follows it from there. Any other end of a drain that did
   * not drain releases it.
   */
  readonly facts: Effect.Effect<UpdateWaitFacts>;
  readonly begin: Effect.Effect<void>;
  readonly cancel: Effect.Effect<void>;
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
   * ({@link holdUntilNextDrain}) then wakes the loader, the crew held meanwhile while that helps.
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
  const followCrew = followCrewHold(ports);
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
        yield* followCrew(read.holdsCrew);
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
    const wait = Effect.gen(function* () {
      while (true) {
        if (ports.quiet !== undefined && !(yield* awaitQuiet(ports.quiet))) return false;
        yield* ports.begin;
        while (true) {
          const facts = yield* ports.facts;
          yield* followCrew(facts.holdsCrew);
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
 * past its last turn, each reading told to `followCrew`. Then the caller writes one `wake` request.
 */
export const awaitUpdateQuiet = (
  ports: {
    readonly changed: Effect.Effect<void>;
    readonly quiet: Effect.Effect<UpdateQuietFacts>;
    readonly followCrew: (holds: boolean) => Effect.Effect<void>;
  },
  quiet: Duration.Input = MATE_UPDATE_QUIET,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const quietMs = Duration.toMillis(quiet);
    while (true) {
      const read = yield* ports.quiet;
      yield* ports.followCrew(read.holdsCrew);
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
 * The wait behind a busy answer to the loader's drain, holding the crew while that helps ({@link
 * holdsCrew}): a turn the crew sends on its own waits, so the turns running end, the Mate goes
 * quiet ({@link awaitUpdateQuiet}) and the loader is woken (`wake`). Without the hold a crew that
 * hands its next turn on as one ends may never be quiet: an automatic update waits so only through
 * its patience. The hold, as it stands at the wake, lasts until a newer drain takes it over, which
 * interrupts this wait and so releases nothing, or until `deadline`; then the crew goes on and the
 * wait goes on without it. A person's work is never held, a running turn never cut.
 */
export const holdUntilNextDrain = (
  ports: CrewHoldPorts & {
    readonly changed: Effect.Effect<void>;
    readonly quiet: Effect.Effect<UpdateQuietFacts>;
    readonly wake: Effect.Effect<void>;
  },
  deadline: Duration.Input = MATE_UPDATE_DRAIN_DEADLINE,
  quiet: Duration.Input = MATE_UPDATE_QUIET,
): Effect.Effect<void> =>
  Effect.scoped(
    Effect.gen(function* () {
      let bounded = false;
      const follow = followCrewHold(ports);
      const bound = yield* Effect.forkScoped(
        Effect.sleep(deadline).pipe(
          Effect.andThen(
            Effect.suspend(() => {
              bounded = true;
              return ports.release;
            }),
          ),
        ),
      );
      yield* awaitUpdateQuiet(
        {
          changed: ports.changed,
          quiet: ports.quiet,
          followCrew: (holds) => (bounded ? Effect.void : follow(holds)),
        },
        quiet,
      );
      yield* ports.wake;
      // Held until the loader's drain, which the wake brings, takes the hold over.
      yield* Fiber.join(bound);
    }),
  );

/** What holds an update, by its owner, as a drain reads it (`readMateUpdateOwners`). */
export interface UpdateOwnerFacts {
  /**
   * The engine's: each conversation's run, question and session, led by its id (`<id>: `), and the
   * machinery that carries them (effects in flight, provider events).
   */
  readonly engine: UpdateIdleFacts;
  /** Live provider processes, which follow the conversations' runs. */
  readonly provider: UpdateIdleFacts;
  /** The crews' own operations. */
  readonly crew: UpdateIdleFacts;
  /** The person's work outside any conversation: terminals, a client's operation, agent logins. */
  readonly terminals: UpdateIdleFacts;
  readonly clients: UpdateIdleFacts;
  readonly logins: UpdateIdleFacts;
}

/** Every owner's facts as one proof, the engine's first. */
export const joinUpdateOwners = (owners: UpdateOwnerFacts): UpdateIdleFacts =>
  joinUpdateIdleFacts(
    owners.engine,
    owners.terminals,
    owners.provider,
    owners.clients,
    owners.crew,
    owners.logins,
  );

/** A blocker's conversation and reason, by the seam's leading `<id>: `; none for any other. */
const conversationBlocker = (blocker: string) => {
  const named = /^(\S+): (.+)$/u.exec(blocker);
  return named === null ? undefined : { id: named[1]!, reason: named[2]! };
};

/**
 * The blockers with a conversation's run or question first, in their own order otherwise: the
 * loader writes only the first one into `waiting.mate`, and that one is the wait a person can end
 * by stopping the run (the web's "Stop it").
 */
export const stoppableFirst = (waitedOn: ReadonlyArray<string>): ReadonlyArray<string> => {
  const stoppable = (blocker: string) => {
    const reason = conversationBlocker(blocker)?.reason;
    return reason === "active run" || reason === "accepted run" || reason === "open request";
  };
  return [...waitedOn.filter(stoppable), ...waitedOn.filter((blocker) => !stoppable(blocker))];
};

/**
 * Whether a drain holds the crew now: a turn the crew sends on its own waits, so a crew that
 * hands itself turn after turn finds a moment with none running. That helps only while the crew's
 * own work is all that keeps the Mate busy: no other conversation's run, question or session, and
 * nothing of the person's outside a conversation (a terminal, a client's operation, an agent
 * login). The machinery that carries the conversations' work (provider processes, effects in
 * flight, the crews' operations) and the quiet minute decide nothing. A wait reads it again at
 * every change, so the hold comes and goes with the work.
 *
 * The organisation's automatic update holds only once it has waited {@link
 * MATE_UPDATE_CREW_PATIENCE} on this server, counted from `firstDrainAt`, the first drain request
 * this server process received: an update applies by restarting the server, so a restart starts
 * the count afresh, and a newer release does not. Before that the update takes the first moment the
 * Mate is idle and quiet. One the person asked for, or a forced one, holds whenever it helps.
 */
export function holdsCrew(input: {
  readonly update: {
    readonly automatic: boolean;
    readonly force: boolean;
    readonly firstDrainAt: number;
  };
  readonly now: number;
  readonly owners: UpdateOwnerFacts;
  /** The crewmates' conversations. */
  readonly crew: ReadonlySet<string>;
}): boolean {
  const { update, owners } = input;
  const patient =
    update.automatic &&
    !update.force &&
    input.now - update.firstDrainAt < Duration.toMillis(MATE_UPDATE_CREW_PATIENCE);
  if (patient || !owners.terminals.idle || !owners.clients.idle || !owners.logins.idle)
    return false;
  return owners.engine.blockers.every((blocker) => {
    const named = conversationBlocker(blocker);
    return named === undefined || input.crew.has(named.id);
  });
}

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
 * A refused drain's `why`: one line, in the person's words, of the work it waited on, for the
 * caller to say why the update waits (the release loader reads `blockers` instead). A conversation's turn, else its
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
    const named = conversationBlocker(blocker);
    return named === undefined ? [] : [named];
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
