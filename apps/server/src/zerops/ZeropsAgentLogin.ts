/**
 * Server-driven agent login sessions (S7 follow-up F8).
 *
 * The `ZeropsAgentAuthCard`'s "Sign in" button used to type the login
 * command straight into the user's own terminal and leave everything else
 * to the user reading the CLI's own output. This module replaces that: the
 * SERVER opens a dedicated terminal, writes the login command, and walks
 * the CLI's output itself — the same job the Zerops GUI's own
 * `zcp-agent-auth-dialog` walker does, ported to run here instead of in a
 * browser tab (`zeropsAgentLoginOutputParser.ts` / `zeropsAgentLoginWalker.ts`
 * / `zeropsAgentLoginHandlers.ts`).
 *
 * Claude's and Antigravity's code comes back the way the GUI dialog takes
 * it: the person pastes it into a field, and {@link ZeropsAgentLogin}
 * `submitCode` types it into the login terminal, then Enter. Pasting straight into the terminal pane works
 * just the same. The code is written to the PTY and nowhere else — never the
 * feed, a span or a log.
 *
 * Every `start` begins in a fresh terminal: the previous attempt's CLI may
 * still be running (a wrong code leaves Claude at "Press Enter to retry"), and
 * a login command typed into it would land in its prompt. The command is
 * written as `<login command>; exit`, so the terminal's process ends with the
 * CLI: an exit the walker has not already turned into `succeeded` or `failed`
 * fails the login with how it ended, instead of leaving it at `menu` or
 * `awaiting-browser` with nothing left to answer it — unless it came after the
 * CLI showed its link or prompt and the agent's own check, run in the scratch
 * home, says it signed in: a CLI's last line is not always one the walker
 * knows.
 *
 * Each login gets at most one active session at a time, held from the moment
 * `start` takes it. A second `start` while the first still prepares its home
 * or opens its terminal is refused (`unavailable`): both would sign in in the
 * one scratch home. A `start` on a login whose session is running just
 * returns its terminal address without sending a second command into the
 * same shell. A finished session (`succeeded` / `failed` / `cancelled`) is
 * removed from the active set, so a later `start` opens a fresh one.
 *
 * A sign-in belongs to the person who started it, not to the connection they
 * started it on: they leave for the provider's page, where a phone soon drops
 * the hidden tab's connection. It runs on in this server's own scope, at most
 * {@link SIGN_IN_WITHIN}, and any page of theirs finds it where they left it.
 * Only they may enter its code or act on its terminal (`terminalIsFor`), and
 * another person's `start` ends it. One that ended while they were away, by this server's
 * stop or after the hour, opens as failed after any restart, saying so, until they start
 * again or put it away (`zeropsSignInAttempts`).
 *
 * A login is an agent's default one, keyed by the agent id, or one beyond the
 * defaults (crew mode's *Runs on*, `ZeropsLogins`), keyed by its own id: the
 * same walker, in its own terminal. Its success asks its own check, never its
 * agent's.
 *
 * Every sign-in's CLI runs in a scratch home (`zeropsLoginHomes`), never the
 * home its login works with: a success moves the new credential across inside
 * the save of its signer (`SignInStore.save`) before the check runs. A cancel,
 * a failure, an exit or a restart leaves the login as it was.
 *
 * ## Fiber lifecycle — a deliberate simplification
 *
 * Every active session forks one small `Stream.debounce`-driven "stall
 * timer" fiber (`Effect.forkDetach`) that presses Enter through an
 * unrecognized TUI screen after a second of silence, mirroring the GUI
 * walker's own `setTimeout`/`clearTimeout` stall timer — armed only for an
 * agent whose login opens on menus (`pressEnterWhenStalled`). This codebase
 * has a documented scheduler issue in this pinned Effect build around
 * INTERRUPTING a `Stream.debounce`-driven fiber via a scope close or a
 * racing second fiber (`ZeropsAgentAuth.ts`'s own header comments). Rather
 * than risk that class of bug, a session's stall fiber is never explicitly
 * interrupted — `dispose` only removes the session from the active map and
 * unsubscribes its terminal-output listener. The stall fiber keeps running
 * in the background, but checks the session's identity `token` before
 * every action and becomes permanently inert once that token no longer
 * matches the active session (a fresh `start` for the same agent, or none
 * at all). For a user-initiated, occasional flow like signing in, the tiny
 * amount of retained memory across a very long server lifetime is an
 * accepted trade-off against a scheduler crash.
 */

import type {
  TerminalError,
  TerminalSessionInput,
  ZeropsAgentAuthSnapshot,
  ZeropsAgentId,
  ZeropsAgentLoginStartResult,
  ZeropsAgentLoginState,
  ZeropsLogin,
  ZeropsLoginAccount,
} from "@t3tools/contracts";
import type { SignInEnd } from "@t3tools/shared/mateLink";
import { latestSucceededSignIn } from "@t3tools/shared/zeropsAgentAuth";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { ServerConfig } from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import { TerminalManager } from "../terminal/Manager.ts";
import { subscribeBeforeSnapshot } from "../utils/subscribeBeforeSnapshot.ts";
import { ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { resolveLoginTarget, verifyAgentIn, withLogins, ZeropsLogins } from "./ZeropsLogins.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { isOffboarder, loginActRefusal, type LoginAsker } from "./loginActs.ts";
import {
  type SessionSubject,
  ZEROPS_AGENT_LOGIN_COMMANDS,
  ZeropsAgentLoginError,
  type ZeropsUserId,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import type { AgentAuthVerification } from "./ZeropsAgentAuthVerify.ts";
import { ZEROPS_AGENT_LOGIN_HANDLERS } from "./zeropsAgentLoginHandlers.ts";
import {
  type LoginWalkerOutput,
  stallLoginAction,
  stepLoginOutput,
} from "./zeropsAgentLoginWalker.ts";
import { makeLoginHomes, type LoginHomes, type LoginHomeTarget } from "./zeropsLoginHomes.ts";
import { AUTOMATED_MATE_SIGNS_NOBODY_IN, ZeropsAutomation } from "./ZeropsAutomation.ts";
import {
  makeSignInAttempts,
  type SignInAttemptStore,
  ZeropsSignInAttempts,
} from "./zeropsSignInAttempts.ts";
import { ZeropsSignIns, type SignInStore } from "./zeropsSignIns.ts";
import { subscribeChanges } from "./zeropsChanges.ts";

/** How long a burst of terminal output coalesces into one stall countdown — mirrors the GUI walker's `STALL_TIMEOUT_MS`. */
const STALL_TIMEOUT_MS = 1000;
/** Keeps a pathological non-terminating stream from growing the buffer without bound. */
const MAX_BUFFER_LENGTH = 8000;
const BUFFER_TRIM_KEEP = 4000;

/**
 * The gap between a submitted code and its Enter. The GUI dialog measured
 * that a terminal pipeline can drop an Enter arriving in the same chunk as
 * the code (frontend-legacy `SEND_CODE_NEWLINE_DELAY_MS`), and Claude's
 * prompt treats one chunk as a paste.
 */
const CODE_ENTER_DELAY = Duration.millis(100);

/** A sign-in in one of these has ended: it names no starter who alone may act on it. */
export const FINISHED_SIGN_IN: ReadonlySet<ZeropsAgentLoginState["phase"]> = new Set([
  "succeeded",
  "failed",
  "cancelled",
]);

/** Phases in which a paste-code login's CLI is waiting at its code prompt — it prints the prompt right under the URL. */
const AWAITING_CODE_PHASES: ReadonlySet<ZeropsAgentLoginState["phase"]> = new Set([
  "awaiting-browser",
  "awaiting-code",
]);

/**
 * How long a login's CLI may run without showing its link or prompt before the sign-in fails and
 * says so. Its page came within 10 s in every measured run, also of a machine held for 3 s.
 */
const PAGE_WITHIN = Duration.minutes(1);

/** How long a CLI has to answer a code: Claude's takes seconds, and an answer the walker does not know never comes. */
const CODE_ANSWERED_WITHIN = Duration.minutes(1);

/** How long after its page a sign-in waits for its person before it ends and lets an update by. */
const SIGN_IN_WITHIN = Duration.hours(1);

const EXPIRED_LINE = "The sign-in wasn't finished within an hour. Start it again.";

/** What an attempt that ended before this server's start says; a plain failure the page words itself. */
const ENDED_LINES: Partial<Record<SignInEnd, string>> = {
  restarted:
    "This Mate restarted before the sign-in finished. Your account is not connected yet. Start it again.",
  expired: EXPIRED_LINE,
};

/** Phases after the CLI showed its link or prompt: an exit from one may have signed in. */
const SHOWN_PHASES: ReadonlySet<ZeropsAgentLoginState["phase"]> = new Set([
  "awaiting-browser",
  "awaiting-code",
  "verifying-code",
]);

/** The sshfs-mounted project root every mate terminal defaults to — matches `AGENT_LOGIN_CWD` in the web's (now-deleted) direct-typing path. */
const AGENT_LOGIN_CWD = "/var/www";

/**
 * How long a login's credential must stay gone before its kept sign-in goes with it: a CLI that
 * removes its credential before it writes the new one reads absent for a moment, and that moment
 * must not leave the login nobody's.
 */
const CREDENTIAL_GONE_AFTER = Duration.seconds(10);

/** Terminals are grouped by their login, using the terminal transport's group field. */
export const loginTerminal = (key: string): TerminalSessionInput => ({
  threadId: `agent-login:${key}`,
  terminalId: "sign-in",
});

/**
 * A login beyond the defaults (`ZeropsLogins`): its id, and what its CLI
 * runs with — the home that makes it that login.
 */
export interface LoginTarget {
  readonly id: string;
  readonly env: Readonly<Record<string, string>>;
}

/** Login state by agent id for the default logins, and by login id for every other. */
export type ZeropsAgentLoginByAgent = Readonly<Record<string, ZeropsAgentLoginState | undefined>>;

const EMPTY_LOGIN_BY_AGENT: ZeropsAgentLoginByAgent = {
  "claude-code": undefined,
  codex: undefined,
  antigravity: undefined,
  grok: undefined,
};

/**
 * Projects a `login` field onto each row of `snapshot` from `logins` — the
 * pure half of the merge `ws.ts` performs to combine `ZeropsAgentAuth`'s
 * feed with this module's, so the client keeps reading one
 * `subscribeZeropsAgentAuth` stream.
 */
const mergeAgentAuthLogin = (
  snapshot: ZeropsAgentAuthSnapshot,
  logins: ZeropsAgentLoginByAgent,
): ZeropsAgentAuthSnapshot => ({
  ...snapshot,
  agents: snapshot.agents.map((agent) => ({ ...agent, login: logins[agent.agentId] })),
});

/**
 * The one snapshot `subscribeZeropsAgentAuth` publishes: the agent rows with
 * their default logins' walker state ({@link mergeAgentAuthLogin}), and every
 * login listed (`ZeropsLogins.withLogins`) — the defaults from those rows,
 * every other login with its own walker state, keyed by its id, each with the
 * account it last said it is (`accounts`).
 */
export const combineAgentAuth = (
  snapshot: ZeropsAgentAuthSnapshot,
  extras: ReadonlyArray<ZeropsLogin>,
  logins: ZeropsAgentLoginByAgent,
  accounts?: Readonly<Record<string, ZeropsLoginAccount>>,
): ZeropsAgentAuthSnapshot =>
  withLogins(
    mergeAgentAuthLogin(snapshot, logins),
    extras.map((row) => {
      const login = logins[row.id];
      return login === undefined ? row : { ...row, login };
    }),
    accounts,
  );

/**
 * Field-by-field equality for one agent's login state (S7 fix2 finding 2) —
 * every field the wire type carries: `phase`, `url`, `code`, `message`,
 * `terminal`, `startedAt`. Mirrors `ZeropsAgentAuth.ts`'s own
 * `snapshotsEqual`/`agentAuthEqual` dedup pattern.
 */
const loginStateEqual = (a: ZeropsAgentLoginState, b: ZeropsAgentLoginState): boolean =>
  a.phase === b.phase &&
  a.url === b.url &&
  a.code === b.code &&
  a.message === b.message &&
  a.terminal?.threadId === b.terminal?.threadId &&
  a.terminal?.terminalId === b.terminal?.terminalId &&
  a.startedBy === b.startedBy &&
  DateTime.Equivalence(a.startedAt, b.startedAt) &&
  a.lastSucceeded?.startedBy === b.lastSucceeded?.startedBy &&
  (a.lastSucceeded === undefined || b.lastSucceeded === undefined
    ? a.lastSucceeded === b.lastSucceeded
    : DateTime.Equivalence(a.lastSucceeded.startedAt, b.lastSucceeded.startedAt));

/**
 * `next`, carrying the latest attempt before it that succeeded (`lastSucceeded`) where it has not
 * succeeded itself: a sign-in started, cancelled or failed after another's success leaves that
 * success known until its record lands.
 */
function withLatestSuccess(
  before: ZeropsAgentLoginState | undefined,
  next: ZeropsAgentLoginState,
): ZeropsAgentLoginState {
  const { lastSucceeded: _carried, ...attempt } = next;
  if (next.phase === "succeeded") return attempt;
  const success = latestSucceededSignIn(before);
  return success === undefined ? attempt : { ...attempt, lastSucceeded: success };
}

export class ZeropsAgentLogin extends Context.Service<
  ZeropsAgentLogin,
  {
    readonly latest: Effect.Effect<ZeropsAgentLoginByAgent>;
    readonly changes: Stream.Stream<ZeropsAgentLoginByAgent>;
    readonly subscribe: Effect.Effect<
      {
        readonly latest: ZeropsAgentLoginByAgent;
        readonly changes: Stream.Stream<ZeropsAgentLoginByAgent>;
      },
      never,
      Scope.Scope
    >;
    /**
     * What `subscribeZeropsAgentAuth` publishes: the combined snapshot (`combineAgentAuth`)
     * first, then again whenever the agent rows, the further logins or a sign-in changes.
     */
    readonly authFeed: Stream.Stream<ZeropsAgentAuthSnapshot>;
    readonly start: (
      agentId: ZeropsAgentId,
      /**
       * The subject of the session driving this login, taken from the
       * authenticated session — never from the client's input, which could
       * name anyone. Its person (`zeropsUserIdOf`) is published as the login's
       * `startedBy` and kept as the signer once it succeeds; a session that is
       * no Zerops person publishes and keeps none.
       */
      subject: SessionSubject,
      /**
       * Absent: the agent's default login. Else a login beyond the defaults, an account of
       * `agentId` (`resolveLoginTarget`), resolved before anything else is asked.
       */
      loginId?: string,
    ) => Effect.Effect<ZeropsAgentLoginStartResult, TerminalError | ZeropsAgentLoginError>;
    /**
     * Ends the sign-in running on the login. A person may end only one they started
     * (`loginActs.ts`); the server ends any, and offboarding only one its people started. Its
     * starter's cancel of a failed one puts the failure away, and a person's cancel on an account
     * that never signed in takes the account with it (`ZeropsLogins.forgetUnused`).
     */
    readonly cancel: (
      agentId: ZeropsAgentId,
      asker: LoginAsker,
      loginId?: string,
    ) => Effect.Effect<void, TerminalError | ZeropsAgentLoginError>;
    /** Ends every running sign-in whose starter `leaves`: offboarding's, signed in before or not. */
    readonly endSignInsOf: (leaves: (person: ZeropsUserId) => boolean) => Effect.Effect<void>;
    /**
     * Types `code` into the login's terminal, then Enter. Fails with
     * `not-awaiting-code` unless a paste-code login (Claude Code, Antigravity)
     * is at its prompt, and refuses `asker` unless they started the sign-in (`loginActs.ts`).
     */
    readonly submitCode: (
      agentId: ZeropsAgentId,
      code: string,
      asker: SessionSubject,
      loginId?: string,
    ) => Effect.Effect<void, TerminalError | ZeropsAgentLoginError>;
    /** Whether `subject` may act on terminal `threadId`: a running sign-in's is its starter's. */
    readonly terminalIsFor: (threadId: string, subject: SessionSubject) => boolean;
  }
>()("t3/zerops/ZeropsAgentLogin") {}

export interface ZeropsAgentLoginOptions {
  readonly terminalManager: Pick<
    TerminalManager["Service"],
    "open" | "write" | "attachStream" | "close"
  >;
  readonly zeropsAgentAuth: Pick<ZeropsAgentAuth["Service"], "recheckNow">;
  /**
   * Resolves a login beyond the defaults a sign-in starts for, re-checks it once it signs in and
   * forgets it where its only sign-in is cancelled; absent, only default logins run.
   */
  readonly zeropsLogins?: Pick<ZeropsLogins["Service"], "recheckNow" | "resolve" | "forgetUnused">;
  readonly isZeropsEnvironment: boolean;
  /** Where each sign-in's CLI runs: a scratch home, so no attempt touches the credential in use. */
  readonly homes: LoginHomes;
  /**
   * Asks the agent's own CLI, run with a sign-in's environment, whether it is signed in
   * (`ZeropsLogins.verifyAgentIn`): read when the CLI exits after its link or prompt without a
   * line the walker knows. Absent, such an exit fails the sign-in.
   */
  readonly verifySignIn?: (
    agentId: ZeropsAgentId,
    env: Readonly<Record<string, string>>,
  ) => Effect.Effect<AgentAuthVerification>;
  /**
   * Who signed each login in last (`zeropsSignIns`), written with every success. Absent, nobody's
   * sign-in is recorded.
   */
  readonly signIns?: SignInStore;
  /** Each attempt, kept for HQ's log (`zeropsSignInAttempts`). Absent, kept by this process alone. */
  readonly attempts?: SignInAttemptStore;
  /**
   * Whether each login holds a credential, by signer key, as the feeds read it: a login whose
   * credential goes takes its kept sign-in with it. Absent, nothing is cleared.
   */
  readonly credentialsHeld?: Stream.Stream<ReadonlyArray<readonly [string, boolean]>>;
  /** Defaults to {@link CREDENTIAL_GONE_AFTER}; shortened by tests on a live clock. */
  readonly credentialGoneAfter?: Duration.Duration;
  /**
   * Whether this Mate is automated (`ZeropsAutomation`): one signs nobody in. Absent, it never is.
   */
  readonly automated?: Effect.Effect<boolean>;
}

interface FeedState {
  readonly logins: ZeropsAgentLoginByAgent;
}

/** A `start` holding its login while it prepares the scratch home and opens the terminal. */
interface ReservedSession {
  readonly status: "reserved";
  /** Only the start holding this may discard the scratch home, put the login back or let go. */
  readonly token: symbol;
  readonly startedBy: ZeropsUserId | undefined;
  /** Its person left or cancelled while it opened: the start undoes itself, never going live. */
  readonly ended?: true;
}

interface ActiveSession {
  readonly status: "live";
  readonly agentId: ZeropsAgentId;
  readonly terminal: TerminalSessionInput;
  /** Identity marker — every deferred/background action checks this against the CURRENT map entry before acting (see the module header). */
  readonly token: symbol;
  readonly bufferRef: Ref.Ref<string>;
  readonly stallQueue: Queue.Queue<void>;
  readonly unsubscribeOutput: () => void;
  /** The Zerops user id of whoever started this login — see `ZeropsAgentLoginState.startedBy`. */
  readonly startedBy: ZeropsUserId | undefined;
  /** The login its scratch home is for. */
  readonly home: LoginHomeTarget;
  /** What its CLI runs with: the scratch home, where its own check asks too. */
  readonly env: Readonly<Record<string, string>>;
}

/** How a login process ended, for the message a failed login carries. */
const exitDetail = (ended: {
  readonly exitCode: number | null;
  readonly exitSignal: number | null;
}): string =>
  ended.exitCode !== null
    ? `exit code ${ended.exitCode}`
    : ended.exitSignal !== null
      ? `signal ${ended.exitSignal}`
      : "no exit status";

const appendAndTrim = (buffer: string, chunk: string): string => {
  const next = buffer + chunk;
  return next.length > MAX_BUFFER_LENGTH ? next.slice(-BUFFER_TRIM_KEEP) : next;
};

export const make = (options: ZeropsAgentLoginOptions) =>
  Effect.gen(function* () {
    const {
      terminalManager,
      zeropsAgentAuth,
      zeropsLogins,
      isZeropsEnvironment: enabled,
      homes,
      verifySignIn,
      signIns,
      credentialsHeld,
      credentialGoneAfter = CREDENTIAL_GONE_AFTER,
      automated = Effect.succeed(false),
    } = options;
    const changes = yield* PubSub.sliding<ZeropsAgentLoginByAgent>(4);
    const subscribeMutex = yield* Semaphore.make(1);
    const targetOf = (
      agentId: ZeropsAgentId,
      loginId: string | undefined,
    ): Effect.Effect<LoginTarget | undefined, ZeropsAgentLoginError> =>
      loginId === undefined
        ? Effect.succeed(undefined)
        : zeropsLogins === undefined
          ? Effect.fail(
              new ZeropsAgentLoginError({
                reason: "unknown-login",
                detail: "No such login of this agent on this project.",
              }),
            )
          : resolveLoginTarget(zeropsLogins, agentId, loginId);

    if (!enabled) {
      const latest = Effect.succeed(EMPTY_LOGIN_BY_AGENT);
      const unavailable = new ZeropsAgentLoginError({
        reason: "unavailable",
        detail: "This environment does not offer a server-driven login.",
      });
      return {
        latest,
        changes: Stream.fromPubSub(changes),
        subscribe: subscribeBeforeSnapshot(changes, latest, subscribeMutex),
        start: (agentId, _subject, loginId) =>
          Effect.andThen(targetOf(agentId, loginId), Effect.fail(unavailable)),
        cancel: () => Effect.fail(unavailable),
        endSignInsOf: () => Effect.void,
        submitCode: () => Effect.fail(unavailable),
        terminalIsFor: () => true,
      } satisfies Omit<ZeropsAgentLogin["Service"], "authFeed">;
    }

    const attempts =
      options.attempts ??
      (yield* makeSignInAttempts({
        kept: [],
        keep: () => Effect.void,
        id: Effect.succeed("unkept"),
      }));
    const state = yield* Ref.make<FeedState>({
      logins: {
        ...EMPTY_LOGIN_BY_AGENT,
        ...Object.fromEntries(
          attempts.unfinished.map(({ key, ended, startedAt, startedBy }) => [
            key,
            { phase: "failed" as const, message: ENDED_LINES[ended.how], startedAt, startedBy },
          ]),
        ),
      },
    });
    const own = yield* Effect.scope;
    // A login whose credential goes takes its kept sign-in with it: from the first reading
    // without one (a credential gone while the server was down), or one seen to go — once the
    // absence still stands CREDENTIAL_GONE_AFTER on, and no sign-in was kept meanwhile. Not
    // from a reading that never had one, which is every sign-in's own first moments.
    if (signIns !== undefined && credentialsHeld !== undefined) {
      const held = new Map<string, boolean>();
      /** Each absence's own mark: any reading of the credential since ends the wait on it. */
      const absences = new Map<string, symbol>();
      const letGoUnlessBack = (key: string, absence: symbol) =>
        Effect.gen(function* () {
          const kept = (yield* signIns.signedAt)[key];
          yield* Effect.sleep(credentialGoneAfter);
          if (absences.get(key) !== absence || (yield* signIns.signedAt)[key] !== kept) return;
          yield* signIns.clear(key);
        });
      yield* credentialsHeld.pipe(
        Stream.runForEach((rows) =>
          Effect.forEach(rows, ([key, now]) => {
            const before = held.get(key);
            held.set(key, now);
            if (now) {
              absences.delete(key);
              return Effect.void;
            }
            if (before === false) return Effect.void;
            const absence = Symbol(key);
            absences.set(key, absence);
            return Effect.forkScoped(letGoUnlessBack(key, absence)).pipe(Effect.asVoid);
          }),
        ),
        Effect.catchCause((cause) =>
          Effect.logWarning("zerops agent login: credential watch stopped", { cause }),
        ),
        Effect.forkScoped,
      );
    }
    // Plain Map, not a Ref — mirrors `ZeropsAgentAuth.ts`'s own
    // `providerCheckQueues`: session bookkeeping is fiber/queue handles,
    // never decoded/compared as data, so a Ref buys nothing here.
    const sessions = new Map<string, ReservedSession | ActiveSession>();
    // This server's stop closes each terminal: that end is the stop's, never the sign-in's failure.
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        for (const [key, { token }] of sessions) disposeSession(key, token);
      }),
    );

    /** The login's session once its terminal is open, if it is still the attempt `token` names. */
    const liveSession = (key: string, token: symbol): ActiveSession | undefined => {
      const session = sessions.get(key);
      return session?.status === "live" && session.token === token ? session : undefined;
    };

    const publish = Ref.get(state).pipe(
      Effect.flatMap((current) => PubSub.publish(changes, current.logins)),
      Effect.asVoid,
    );

    /**
     * Skips the update+publish when `login` is field-by-field identical to
     * what is already stored for this agent (S7 fix2 finding 2): a login
     * session in `menu`/`awaiting-browser` re-feeds an unrecognized TUI
     * screen's output on every PTY chunk — a live-observed redraw republished
     * 15 identical `menu` states in 4.5s. `handleOutputChunk` reconstructs a
     * full `ZeropsAgentLoginState` on every chunk regardless of whether the
     * walker actually found a transition, so the dedup has to live here,
     * not at the call site.
     */
    const setLoginState = (key: string, login: ZeropsAgentLoginState) =>
      Effect.gen(function* () {
        const before = (yield* Ref.get(state)).logins[key];
        const carried = withLatestSuccess(before, login);
        if (before !== undefined && loginStateEqual(before, carried)) {
          return;
        }
        yield* Ref.update(state, (current) => ({
          logins: { ...current.logins, [key]: carried },
        }));
        yield* publish;
        if (AWAITING_CODE_PHASES.has(carried.phase)) yield* attempts.reach(key, "page");
      });

    /**
     * Puts a login back as it stood before an attempt that never started: the person who signed
     * it in last is what the gate goes by, and an attempt that failed to start changes nothing.
     */
    const restoreLoginState = (key: string, before: ZeropsAgentLoginState | undefined) =>
      Ref.update(state, (current) => ({
        logins: { ...current.logins, [key]: before },
      })).pipe(Effect.andThen(publish));

    /** Removes the session, reserved or live, from the active map and stops its output listener — see the module header for why the stall fiber is left running. */
    const disposeSession = (key: string, token: symbol) => {
      const session = sessions.get(key);
      if (session !== undefined && session.token === token) {
        sessions.delete(key);
        if (session.status === "live") session.unsubscribeOutput();
      }
    };

    const fireStall = (key: string, token: symbol): Effect.Effect<void> =>
      Effect.gen(function* () {
        const session = liveSession(key, token);
        if (session === undefined) {
          return;
        }
        const login = (yield* Ref.get(state)).logins[key];
        if (login === undefined) {
          return;
        }
        const action = stallLoginAction(login.phase);
        if (action.write === undefined) {
          return;
        }
        yield* terminalManager
          .write({ ...session.terminal, data: action.write })
          .pipe(Effect.ignore);
        if (action.clearBuffer) {
          yield* Ref.set(session.bufferRef, "");
        }
      });

    /** Carries a walker step into the login's state, and ends the session on its verdict. */
    const settle = (
      key: string,
      token: symbol,
      session: ActiveSession,
      before: ZeropsAgentLoginState | undefined,
      stepped: LoginWalkerOutput,
    ): Effect.Effect<void> =>
      Effect.gen(function* () {
        // The credential its CLI wrote moves into the login's own home before anything hears of
        // the success; a success that wrote none fails, and the login stays as it was.
        const result =
          stepped.nextPhase === "succeeded"
            ? yield* homes
                .commit(session.home, (moveCredential) => {
                  // A cancel while the success waited for its credential has the last word.
                  const move = Effect.suspend(() =>
                    sessions.get(key)?.token === token
                      ? moveCredential
                      : Effect.fail(
                          new ZeropsAgentLoginError({
                            reason: "unavailable",
                            detail: "The sign-in was cancelled.",
                          }),
                        ),
                  );
                  // A session that is no Zerops person leaves no signer, never the one before it.
                  const by = session.startedBy;
                  return signIns === undefined
                    ? move
                    : signIns.save(key, by === undefined ? undefined : { by }, move);
                })
                .pipe(
                  Effect.as(stepped),
                  Effect.catch((error) =>
                    Effect.succeed({
                      ...stepped,
                      nextPhase: "failed" as const,
                      message: error.detail,
                    }),
                  ),
                )
            : stepped;
        // A cancelled sign-in has already said how it ended.
        if (sessions.get(key)?.token !== token) {
          return;
        }

        const credentialCommitted = result.nextPhase === "succeeded";
        if (credentialCommitted) {
          // The re-check republishes the login with who signed it in. A login beyond the
          // defaults is its own feed's to re-check.
          yield* key === session.agentId
            ? zeropsAgentAuth.recheckNow(session.agentId)
            : (zeropsLogins?.recheckNow(key) ?? Effect.void);
        }

        yield* setLoginState(key, {
          phase: result.nextPhase,
          url: result.url ?? before?.url,
          code: result.code ?? before?.code,
          message: result.message,
          terminal: session.terminal,
          startedAt: before?.startedAt ?? (yield* DateTime.now),
          startedBy: session.startedBy,
        });

        if (result.armStall) {
          yield* Queue.offer(session.stallQueue, undefined);
        }

        if (result.nextPhase === "succeeded" || result.nextPhase === "failed") {
          disposeSession(key, token);
          // The CLI answers its prompt's code wherever it was entered, the terminal too.
          if (
            before !== undefined &&
            AWAITING_CODE_PHASES.has(before.phase) &&
            ZEROPS_AGENT_LOGIN_HANDLERS[session.agentId].flowMode === "paste-code"
          )
            yield* attempts.reach(key, "code");
          yield* attempts.end(key, credentialCommitted ? "signed-in" : "failed");
          // Claude stays at its prompt on either verdict, and a running terminal holds the Mate's
          // update.
          yield* terminalManager.close(session.terminal).pipe(Effect.ignore);
          yield* homes.discard(key);
        }
      });

    const handleOutputChunk = (key: string, token: symbol, chunk: string): Effect.Effect<void> =>
      Effect.gen(function* () {
        const session = liveSession(key, token);
        if (session === undefined) {
          return;
        }
        const buffer = appendAndTrim(yield* Ref.get(session.bufferRef), chunk);
        const before = (yield* Ref.get(state)).logins[key];
        const phase = before?.phase ?? "menu";
        const handler = ZEROPS_AGENT_LOGIN_HANDLERS[session.agentId];
        const stepped = stepLoginOutput({ phase, handler, buffer });

        yield* Ref.set(session.bufferRef, stepped.clearBuffer ? "" : buffer);

        if (stepped.write !== undefined) {
          yield* terminalManager.write({ ...session.terminal, data: stepped.write }).pipe(
            Effect.ignore({
              log: "Warn",
              message: "agent login: a reply to the login did not reach its terminal",
            }),
          );
        }

        yield* settle(key, token, session, before, stepped);
      });

    /** The sign-in is over and failed: its session and scratch home go, and it says why. */
    const failSession = (
      key: string,
      session: ActiveSession,
      message: string,
      how: "failed" | "expired" = "failed",
    ) =>
      Effect.gen(function* () {
        disposeSession(key, session.token);
        yield* attempts.end(key, how);
        yield* homes.discard(key);
        const before = (yield* Ref.get(state)).logins[key];
        yield* setLoginState(key, {
          phase: "failed",
          message,
          terminal: session.terminal,
          startedAt: before?.startedAt ?? (yield* DateTime.now),
          startedBy: session.startedBy,
        });
      });

    /**
     * The login's process ended while the walker still waited on it — it
     * crashed, was killed, quit on a screen the walker did not recognize, or
     * its terminal closed. The login is over: nothing it printed later could move it on. Only an
     * exit (`exited`), never a closed terminal, may have finished the sign-in.
     */
    const handleEnd = (
      key: string,
      token: symbol,
      detail: string,
      exited: boolean,
    ): Effect.Effect<void> =>
      Effect.gen(function* () {
        const session = liveSession(key, token);
        if (session === undefined) {
          return;
        }
        const shown = (yield* Ref.get(state)).logins[key];
        // An exit after the link or prompt may have signed in on a line the walker does not know:
        // the agent's own check, in the scratch home, has the last word.
        if (
          exited &&
          verifySignIn !== undefined &&
          shown !== undefined &&
          SHOWN_PHASES.has(shown.phase)
        ) {
          yield* setLoginState(key, { ...shown, phase: "verifying-code", message: undefined });
          const verification = yield* verifySignIn(session.agentId, session.env);
          // A cancel while the check ran has the last word.
          if (liveSession(key, token) === undefined) {
            return;
          }
          if (verification.status === "authenticated") {
            return yield* settle(key, token, session, shown, {
              nextPhase: "succeeded",
              clearBuffer: true,
              armStall: false,
            });
          }
        }
        yield* failSession(
          key,
          session,
          `The sign-in ended before it finished (${detail}). Start it again.`,
        );
      });

    /** Ends a sign-in whose CLI ran {@link PAGE_WITHIN} without showing its link or prompt. */
    const endWithoutPage = (key: string, token: symbol): Effect.Effect<void> =>
      Effect.gen(function* () {
        const session = liveSession(key, token);
        const phase = (yield* Ref.get(state)).logins[key]?.phase;
        if (session === undefined || phase !== "menu") return;
        yield* failSession(
          key,
          session,
          "The sign-in brought no page within a minute. Start it again.",
        );
        yield* terminalManager.close(session.terminal).pipe(Effect.ignore);
      });

    /** Ends a sign-in whose CLI left a code unanswered for {@link CODE_ANSWERED_WITHIN}. */
    const endUnanswered = (key: string, token: symbol): Effect.Effect<void> =>
      Effect.gen(function* () {
        const session = liveSession(key, token);
        const phase = (yield* Ref.get(state)).logins[key]?.phase;
        if (session === undefined || phase !== "verifying-code") return;
        yield* failSession(
          key,
          session,
          "The code brought no answer within a minute. Start it again.",
        );
        yield* terminalManager.close(session.terminal).pipe(Effect.ignore);
      });

    /** Ends a sign-in its person left unfinished for {@link SIGN_IN_WITHIN}. */
    const endUnfinished = (key: string, token: symbol): Effect.Effect<void> =>
      Effect.gen(function* () {
        const session = liveSession(key, token);
        if (session === undefined) return;
        yield* failSession(key, session, EXPIRED_LINE, "expired");
        yield* terminalManager.close(session.terminal).pipe(Effect.ignore);
      });

    /** Ends the running sign-in for a person: the login reads cancelled, nothing of it stays. */
    const stop = (key: string, session: ActiveSession) =>
      Effect.gen(function* () {
        disposeSession(key, session.token);
        yield* attempts.end(key, "cancelled");
        const startedAt = (yield* Ref.get(state)).logins[key]?.startedAt ?? (yield* DateTime.now);
        yield* setLoginState(key, {
          phase: "cancelled",
          terminal: session.terminal,
          startedAt,
          startedBy: session.startedBy,
        });
        yield* terminalManager.write({ ...session.terminal, data: "\x03" }).pipe(Effect.ignore);
        yield* terminalManager.close(session.terminal).pipe(Effect.ensuring(homes.discard(key)));
      }).pipe(Effect.uninterruptible);

    const endSignInsOf = (leaves: (person: ZeropsUserId) => boolean) =>
      Effect.gen(function* () {
        // Read again after each close: another of their sign-ins can start or go live meanwhile.
        for (;;) {
          let next: readonly [string, ActiveSession] | undefined;
          for (const [key, session] of sessions) {
            if (session.startedBy === undefined || !leaves(session.startedBy)) continue;
            if (session.status === "reserved") sessions.set(key, { ...session, ended: true });
            else next ??= [key, session];
          }
          if (next === undefined) return;
          yield* stop(...next).pipe(
            Effect.ignore({
              log: "Warn",
              message: "agent login: a sign-in of a person who left kept its terminal",
            }),
          );
        }
      });

    const attachTerminalListener = (key: string, token: symbol, terminal: TerminalSessionInput) =>
      terminalManager.attachStream(terminal, (event) =>
        event.type === "output"
          ? handleOutputChunk(key, token, event.data)
          : event.type === "exited"
            ? handleEnd(key, token, exitDetail(event), true)
            : event.type === "closed"
              ? handleEnd(key, token, "its terminal closed", false)
              : Effect.void,
      );

    const start = (
      agentId: ZeropsAgentId,
      subject: SessionSubject,
      loginId?: string,
    ): Effect.Effect<ZeropsAgentLoginStartResult, TerminalError | ZeropsAgentLoginError> =>
      Effect.gen(function* () {
        const login = yield* targetOf(agentId, loginId);
        if (yield* automated) {
          return yield* new ZeropsAgentLoginError({
            reason: "automated",
            detail: AUTOMATED_MATE_SIGNS_NOBODY_IN,
          });
        }
        const key = login?.id ?? agentId;
        const terminal = loginTerminal(key);
        const token = Symbol(key);
        const startedBy = zeropsUserIdOf(subject);
        const home: LoginHomeTarget = {
          agentId,
          key,
          ...(login === undefined ? {} : { env: login.env }),
        };

        const attempt = Effect.gen(function* () {
          const startedAt = yield* DateTime.now;
          yield* attempts.begin({ key, agentId, startedAt, startedBy });
          yield* setLoginState(key, { phase: "starting", startedAt, startedBy });
          // A fresh PTY and no replayed history — see the module header.
          yield* terminalManager.close({ ...terminal, deleteHistory: true }).pipe(Effect.ignore);
          const env = yield* homes.prepare(home);
          // Opened by the server: no connection's end closes it.
          yield* terminalManager.open({ ...terminal, cwd: AGENT_LOGIN_CWD, env });
          // The shell exits with the CLI, so the terminal's own `exited`
          // event is the end of the login process, however it ended.
          yield* terminalManager.write({
            ...terminal,
            data: `${ZEROPS_AGENT_LOGIN_COMMANDS[agentId]}; exit\r`,
          });

          const bufferRef = yield* Ref.make("");
          const stallQueue = yield* Queue.unbounded<void>();
          const unsubscribeOutput = yield* attachTerminalListener(key, token, terminal);
          const reserved = sessions.get(key);
          if (reserved?.status === "reserved" && reserved.ended) {
            unsubscribeOutput();
            return yield* new ZeropsAgentLoginError({
              reason: "unavailable",
              detail: "This sign-in ended while it was starting.",
            });
          }

          sessions.set(key, {
            status: "live",
            agentId,
            terminal,
            token,
            bufferRef,
            stallQueue,
            unsubscribeOutput,
            startedBy,
            home,
            env,
          });

          yield* Stream.fromQueue(stallQueue).pipe(
            Stream.debounce(Duration.millis(STALL_TIMEOUT_MS)),
            Stream.mapEffect(() => fireStall(key, token)),
            Stream.runDrain,
            Effect.ignoreCause({ log: "Warn", message: "agent login: the stall timer stopped" }),
            Effect.forkDetach,
          );

          yield* setLoginState(key, { phase: "menu", terminal, startedAt, startedBy });
          yield* Effect.sleep(PAGE_WITHIN).pipe(
            Effect.andThen(Effect.uninterruptible(endWithoutPage(key, token))),
            Effect.andThen(Effect.sleep(SIGN_IN_WITHIN)),
            Effect.andThen(Effect.uninterruptible(endUnfinished(key, token))),
            Effect.forkIn(own),
          );
          // Arms the FIRST countdown too — mirrors the GUI walker sending
          // the command and immediately being subject to the stall timer —
          // for a login that opens on menus: another CLI can take longer than
          // a second to print its link, and reads a stray Enter as its answer.
          if (ZEROPS_AGENT_LOGIN_HANDLERS[agentId].pressEnterWhenStalled) {
            yield* Queue.offer(stallQueue, undefined);
          }
          return { terminal };
        });

        // The key is taken in the same step it is found free, and the attempt's cleanup is in
        // place before anything can interrupt it.
        return yield* Effect.uninterruptibleMask((restore) =>
          Effect.gen(function* () {
            const running = sessions.get(key);
            if (running?.status === "live" && running.startedBy !== startedBy) {
              yield* stop(key, running);
            }
            const existing = sessions.get(key);
            if (existing?.status === "live") {
              return { terminal: existing.terminal };
            }
            if (existing !== undefined) {
              return yield* new ZeropsAgentLoginError({
                reason: "unavailable",
                detail: "This sign-in is already starting. Try again in a moment.",
              });
            }
            sessions.set(key, { status: "reserved", token, startedBy });
            const before = (yield* Ref.get(state)).logins[key];
            return yield* restore(attempt).pipe(
              // Its person hears why from this call: nothing waits for them to put it away.
              Effect.tapError(() =>
                attempts.end(key, "failed").pipe(Effect.andThen(attempts.putAway(key))),
              ),
              // A failed or interrupted attempt leaves the login as it was. The key is let go of
              // last: a start after that prepares a scratch home this one no longer discards.
              Effect.onError(() =>
                restoreLoginState(key, before).pipe(
                  Effect.andThen(terminalManager.close(terminal).pipe(Effect.ignore)),
                  Effect.andThen(homes.discard(key)),
                  Effect.ensuring(Effect.sync(() => disposeSession(key, token))),
                ),
              ),
            );
          }),
        );
      }).pipe(
        // The attempt is the server's, not this call's: a connection that ends leaves it running.
        Effect.forkIn(own),
        Effect.flatMap(Fiber.join),
      );

    /** Who started the sign-in still running on the login; none once it finished. */
    const runningStarter = (key: string) =>
      Ref.get(state).pipe(
        Effect.map(({ logins }) => {
          const login = logins[key];
          return login === undefined || FINISHED_SIGN_IN.has(login.phase)
            ? undefined
            : login.startedBy;
        }),
      );

    const cancel = (
      agentId: ZeropsAgentId,
      asker: LoginAsker,
      loginId?: string,
    ): Effect.Effect<void, TerminalError | ZeropsAgentLoginError> =>
      Effect.gen(function* () {
        const key = loginId ?? agentId;
        const starter = yield* runningStarter(key);
        const refusal = loginActRefusal("cancel", { starter }, asker);
        if (refusal !== undefined) return yield* refusal;
        if (isOffboarder(asker) && starter !== undefined && !asker.ends(starter)) return;
        const session = sessions.get(key);
        if (session?.status === "live") yield* stop(key, session);
        if (typeof asker !== "string") return;
        const person = zeropsUserIdOf(asker);
        if (session?.status === "reserved") {
          if (session.startedBy !== person) return;
          sessions.set(key, { ...session, ended: true });
        }
        const login = (yield* Ref.get(state)).logins[key];
        if (session === undefined && login?.phase === "failed" && login.startedBy === person) {
          yield* attempts.putAway(key);
          yield* setLoginState(key, { ...login, phase: "cancelled" });
        }
        if (loginId !== undefined) yield* zeropsLogins?.forgetUnused(loginId) ?? Effect.void;
      });

    const submitCode = (
      agentId: ZeropsAgentId,
      code: string,
      asker: SessionSubject,
      loginId?: string,
    ): Effect.Effect<void, TerminalError | ZeropsAgentLoginError> =>
      Effect.gen(function* () {
        const key = loginId ?? agentId;
        const refusal = loginActRefusal(
          "enter-code",
          { starter: yield* runningStarter(key) },
          asker,
        );
        if (refusal !== undefined) return yield* refusal;
        const session = sessions.get(key);
        const login = (yield* Ref.get(state)).logins[key];
        if (
          session?.status !== "live" ||
          login === undefined ||
          ZEROPS_AGENT_LOGIN_HANDLERS[agentId].flowMode !== "paste-code" ||
          !AWAITING_CODE_PHASES.has(login.phase)
        ) {
          return yield* new ZeropsAgentLoginError({
            reason: "not-awaiting-code",
            detail: "This sign-in is not waiting for a code. Start it again.",
          });
        }
        // Uninterruptible: a connection dropped on the way would leave the login checking a code
        // its CLI never got whole.
        yield* Effect.gen(function* () {
          // What the CLI printed before the code — its prompt, an earlier
          // attempt's error — must not read as the answer to this one.
          yield* Ref.set(session.bufferRef, "");
          yield* setLoginState(key, { ...login, phase: "verifying-code", message: undefined });
          yield* attempts.reach(key, "code");
          yield* Effect.sleep(CODE_ANSWERED_WITHIN).pipe(
            Effect.andThen(Effect.uninterruptible(endUnanswered(key, session.token))),
            Effect.forkIn(own),
          );
          yield* terminalManager.write({ ...session.terminal, data: code });
          yield* Effect.sleep(CODE_ENTER_DELAY);
          yield* terminalManager.write({ ...session.terminal, data: "\r" });
        }).pipe(
          Effect.uninterruptible,
          // Back to the prompt only if nothing has moved the login on since.
          Effect.tapError(() =>
            Ref.get(state).pipe(
              Effect.flatMap((current) =>
                current.logins[key]?.phase === "verifying-code"
                  ? setLoginState(key, login)
                  : Effect.void,
              ),
            ),
          ),
        );
      });

    const latest = Ref.get(state).pipe(Effect.map((current) => current.logins));

    return {
      latest,
      changes: Stream.fromPubSub(changes),
      subscribe: subscribeBeforeSnapshot(changes, latest, subscribeMutex),
      start,
      cancel,
      endSignInsOf,
      submitCode,
      terminalIsFor: (threadId, subject) =>
        ![...sessions.values()].some(
          (session) =>
            session.status === "live" &&
            session.terminal.threadId === threadId &&
            session.startedBy !== zeropsUserIdOf(subject),
        ),
    } satisfies Omit<ZeropsAgentLogin["Service"], "authFeed">;
  });

/**
 * The feed of {@link combineAgentAuth}: one snapshot from the sources' first values, then
 * one more, read afresh from all of them, each time any of them changes. `accounts` names each
 * login's account (the sign-in records); without it none is named.
 */
export const agentAuthFeed = (
  agentAuth: Pick<ZeropsAgentAuth["Service"], "latest" | "subscribe">,
  logins: Pick<ZeropsLogins["Service"], "latest" | "subscribe">,
  agentLogin: Pick<ZeropsAgentLogin["Service"], "latest" | "subscribe">,
  accounts?: Pick<SignInStore, "accounts" | "changes">,
): Stream.Stream<ZeropsAgentAuthSnapshot> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const authSub = yield* agentAuth.subscribe;
      const loginSub = yield* agentLogin.subscribe;
      const extrasSub = yield* logins.subscribe;
      // Subscribed before the first read, so no account kept after it goes unheard.
      const accountChanges =
        accounts === undefined
          ? Stream.empty
          : Stream.fromEffectRepeat(yield* subscribeChanges([accounts.changes]));
      const readAccounts = accounts?.accounts ?? Effect.succeed({});
      const recombine = Effect.all([
        agentAuth.latest,
        logins.latest,
        agentLogin.latest,
        readAccounts,
      ]).pipe(
        Effect.map(([snapshot, extras, byAgent, named]) =>
          combineAgentAuth(snapshot, extras, byAgent, named),
        ),
      );
      const initial = combineAgentAuth(
        authSub.latest,
        extrasSub.latest,
        loginSub.latest,
        yield* readAccounts,
      );
      const changes = Stream.mergeAll(
        [
          Stream.map(authSub.changes, () => undefined),
          Stream.map(loginSub.changes, () => undefined),
          Stream.map(extrasSub.changes, () => undefined),
          Stream.map(accountChanges, () => undefined),
        ],
        { concurrency: "unbounded" },
      ).pipe(Stream.mapEffect(() => recombine));
      return Stream.concat(Stream.make(initial), changes);
    }),
  );

/**
 * Whether each login holds a credential, by signer key, as far as it is known: the agents' own
 * by their credential file (read before the feed starts), the further logins by their own
 * checks' answers only — a row listed before its first check answers says nothing yet.
 */
function credentialsHeldOf(
  agentAuth: Pick<ZeropsAgentAuth["Service"], "latest" | "changes">,
  logins: Pick<ZeropsLogins["Service"], "credentials">,
): Stream.Stream<ReadonlyArray<readonly [string, boolean]>> {
  const agents = Stream.concat(Stream.fromEffect(agentAuth.latest), agentAuth.changes).pipe(
    Stream.map((snapshot) =>
      snapshot.available
        ? snapshot.agents.map((agent) => [agent.agentId, agent.credPresent] as const)
        : [],
    ),
  );
  return Stream.merge(agents, logins.credentials);
}

export const layer = Layer.effect(
  ZeropsAgentLogin,
  Effect.gen(function* () {
    const terminalManager = yield* TerminalManager;
    const zeropsAgentAuth = yield* ZeropsAgentAuth;
    const zeropsLogins = yield* ZeropsLogins;
    const config = yield* ServerConfig;
    const signIns = yield* ZeropsSignIns;
    const automation = yield* ZeropsAutomation;
    const attempts = yield* ZeropsSignInAttempts;
    const login = yield* make({
      terminalManager,
      zeropsAgentAuth,
      zeropsLogins,
      isZeropsEnvironment: isZeropsEnvironment(config),
      homes: yield* makeLoginHomes(config.homeDir),
      verifySignIn: verifyAgentIn(
        yield* ProcessRunner.ProcessRunner,
        yield* ChildProcessSpawner.ChildProcessSpawner,
        yield* SecureRandom.SecureRandom,
        config.cwd,
      ),
      signIns,
      attempts,
      credentialsHeld: credentialsHeldOf(zeropsAgentAuth, zeropsLogins),
      automated: automation.automated,
    });
    return {
      ...login,
      authFeed: agentAuthFeed(zeropsAgentAuth, zeropsLogins, login, signIns),
    };
  }),
).pipe(Layer.provide(ProcessRunner.layer));
