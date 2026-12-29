import type { CrewHold, UpdateIdleFacts } from "../update/MateUpdateDrain.ts";
import { overridableBlocker, UNRESPONSIVE_RUN } from "../update/NativeResume.ts";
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

/** The blocker an automatic update waits on through that quiet minute. */
const QUIET = "a quiet minute after the last turn";
/** The same minute, where a person's step on a design came after the last turn. */
const DRAWN = "a quiet minute after the last step on a design";
/** A design drawn here that is not saved yet (`Designs.updateFacts`): bounded by the save's pace. */
export const DESIGN_UNSAVED = "a design not saved yet";

/** A wait's reading: what holds the update, and what of the crew it holds ({@link crewHoldOf}). */
export interface UpdateWaitFacts extends UpdateIdleFacts {
  readonly crewHold: CrewHold;
}

/** What an automatic update waits on before it closes admission. */
interface UpdateQuietFacts extends UpdateWaitFacts {
  /** When the Mate's last turn ended (epoch ms); absent when it has had none. */
  readonly lastTurnEndedAt: number | undefined;
  /**
   * When a person's last step on a design came (epoch ms); absent when none has since the start.
   * It holds the quiet minute as a turn's end does: a person at work is not restarted under.
   */
  readonly lastStepAt?: number | undefined;
}

/** How long, from `now`, until the Mate has been quiet for `quietMs`: 0 once it has. */
function quietWaitMs(input: {
  readonly lastTurnEndedAt: number | undefined;
  readonly lastStepAt?: number | undefined;
  readonly refusedAt: number | undefined;
  readonly now: number;
  readonly quietMs: number;
}): number {
  const since = Math.max(
    input.lastTurnEndedAt ?? -Infinity,
    input.lastStepAt ?? -Infinity,
    input.refusedAt ?? -Infinity,
  );
  return Math.max(0, since + input.quietMs - input.now);
}

/** The crew hold: what it holds of the crew's own sends waits; released, all of it goes. */
interface CrewHoldPorts {
  readonly hold: (what: Exclude<CrewHold, "none">) => Effect.Effect<void>;
  readonly release: Effect.Effect<void>;
}

/**
 * The crew hold as a wait's readings decide it ({@link crewHoldOf}): taken or let go as the work
 * that keeps the Mate busy changes, each only when the decision does. A turn running is never cut.
 */
const followCrewHold = (ports: CrewHoldPorts) => {
  let held: CrewHold | undefined;
  return (holds: CrewHold) =>
    Effect.suspend(() => {
      if (holds === held) return Effect.void;
      held = holds;
      return holds === "none" ? ports.release : ports.hold(holds);
    });
};

export interface DrainPorts extends CrewHoldPorts {
  /**
   * Each reading says what of the crew the drain holds ({@link crewHoldOf}), which it follows from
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
        yield* followCrew(read.crewHold);
        if (!read.idle) {
          yield* waitOn(read);
          if (ports.atOnce === true) return false;
          yield* ports.changed;
          continue;
        }
        const wait = quietWaitMs({
          lastTurnEndedAt: read.lastTurnEndedAt,
          lastStepAt: read.lastStepAt,
          refusedAt,
          now,
          quietMs,
        });
        if (wait === 0) return true;
        const drawn = (read.lastStepAt ?? -Infinity) > (read.lastTurnEndedAt ?? -Infinity);
        yield* waitOn({ idle: false, blockers: [drawn ? DRAWN : QUIET] });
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
          yield* followCrew(facts.crewHold);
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
    readonly followCrew: (holds: CrewHold) => Effect.Effect<void>;
  },
  quiet: Duration.Input = MATE_UPDATE_QUIET,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const quietMs = Duration.toMillis(quiet);
    while (true) {
      const read = yield* ports.quiet;
      yield* ports.followCrew(read.crewHold);
      if (!read.idle) {
        yield* ports.changed;
        continue;
      }
      const now = yield* Clock.currentTimeMillis;
      const wait = quietWaitMs({
        lastTurnEndedAt: read.lastTurnEndedAt,
        lastStepAt: read.lastStepAt,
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
 * crewHoldOf}): a turn the crew sends on its own waits, so the turns running end, the Mate goes
 * quiet ({@link awaitUpdateQuiet}) and the loader is woken (`wake`). Without the hold a crew that
 * hands its next turn on as one ends is quiet only once its run ends or waits: an automatic update
 * comes then. The hold, as it stands at the wake, lasts until a newer drain takes it over, which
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
  /** A design drawn here and not saved yet (`Designs.updateFacts`). */
  readonly designs: UpdateIdleFacts;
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
    owners.designs,
  );

/** A blocker's conversation and reason, by the seam's leading `<id>: `; none for any other. */
const conversationBlocker = (blocker: string) => {
  const named = /^(\S+): (.+)$/u.exec(blocker);
  return named === null ? undefined : { id: named[1]!, reason: named[2]! };
};

/**
 * The blockers with a conversation's run or question first, in their own order otherwise: the
 * loader writes only the first one into `waiting.mate`, and that one is the wait a person can end
 * by stopping the run (the web's "Open it" leads to it).
 */
export const stoppableFirst = (waitedOn: ReadonlyArray<string>): ReadonlyArray<string> => {
  const stoppable = (blocker: string) => {
    const reason = conversationBlocker(blocker)?.reason;
    return (
      reason === "active run" ||
      reason === "accepted run" ||
      reason === "open request" ||
      reason === UNRESPONSIVE_RUN
    );
  };
  return [...waitedOn.filter(stoppable), ...waitedOn.filter((blocker) => !stoppable(blocker))];
};

/**
 * What of the crew a drain holds now. Held whole ("crew"), a turn the crew sends on its own waits,
 * so a crew that hands itself turn after turn finds a moment with none running. That helps only while the crew's
 * own work is all that keeps the Mate busy: no other conversation's run, question or session, and
 * nothing of the person's outside a conversation (a terminal, a client's operation, an agent
 * login). The machinery that carries the conversations' work (provider processes, effects in
 * flight, the crews' operations) and the quiet minute decide nothing. A wait reads it again at
 * every change, so the hold comes and goes with the work.
 *
 * The organisation's automatic update never holds a crew: a crewmate's turn runs longer than any
 * hold may last, so each release would stop the crew's reviews and next pieces, over and over, and
 * seldom find its moment. It takes the first one the Mate is idle and quiet: the crew's run ended,
 * or waits. One the person asked for, or a forced one, holds the crew whenever that helps, and its
 * reports to the Mate all along: each would start the Mate's next turn behind the one running, and
 * the update would wait on that one too.
 */
export function crewHoldOf(input: {
  readonly update: { readonly automatic: boolean; readonly force: boolean };
  readonly owners: UpdateOwnerFacts;
  /** The crewmates' conversations. */
  readonly crew: ReadonlySet<string>;
}): CrewHold {
  const { update, owners } = input;
  if (update.automatic && !update.force) return "none";
  if (!owners.terminals.idle || !owners.clients.idle || !owners.logins.idle || !owners.designs.idle)
    return "reports";
  const crewsAlone = owners.engine.blockers.every((blocker) => {
    const named = conversationBlocker(blocker);
    return named === undefined || input.crew.has(named.id);
  });
  return crewsAlone ? "crew" : "reports";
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
  const silent = held.find(({ reason }) => reason === UNRESPONSIVE_RUN);
  const asks = held.find(({ reason }) => reason === "open request");
  // Other work, then a session a restart would not resume, named by its crewmate where it has
  // one; neither leads with its id, since no Stop ends a step under way or an idle session.
  const work = waitedOn.filter(
    (blocker) =>
      !overridableBlocker(blocker) &&
      blocker !== QUIET &&
      blocker !== DRAWN &&
      blocker !== DESIGN_UNSAVED,
  );
  const crewmateWork = held
    .filter(({ reason }) => !overridableBlocker(reason))
    .map(({ id }) => nameOf(id))
    .find((name) => name !== undefined);
  const resume = held.find(({ reason }) => overridableBlocker(reason));
  const resumeName = resume === undefined ? undefined : nameOf(resume.id);
  const words =
    turn !== undefined
      ? `${turn.id}: ${possessive(nameOf(turn.id))} turn hasn't finished`
      : silent !== undefined
        ? `${silent.id}: ${possessive(nameOf(silent.id))} turn stopped answering`
        : asks !== undefined
          ? `${asks.id}: ${possessive(nameOf(asks.id))} question waits for an answer`
          : crewmateWork !== undefined
            ? `${crewmateWork}'s work hasn't finished`
            : work.length > 0
              ? "Work the Mate started hasn't finished"
              : waitedOn.includes(DESIGN_UNSAVED)
                ? "A design isn't saved yet"
                : waitedOn.some(overridableBlocker)
                  ? resumeName === undefined
                    ? "The Mate would lose track of a conversation"
                    : `${resumeName} would lose track of the conversation`
                  : waitedOn.includes(DRAWN)
                    ? "A design changed less than a minute ago"
                    : "A turn ended less than a minute ago";
  const bytes = new TextEncoder().encode(words);
  return bytes.length <= UPDATE_WHY_BYTES
    ? words
    : new TextDecoder().decode(bytes.slice(0, UPDATE_WHY_BYTES)).replace(/�$/u, "");
}

const possessive = (name: string | undefined) => (name === undefined ? "A" : `${name}'s`);
