import { expect, it } from "@effect/vitest";
import {
  SessionSubject,
  type TerminalAttachStreamEvent,
  TerminalSessionLookupError,
  ZeropsAgentLoginStartInput,
  type TerminalSessionInput,
  type TerminalSessionSnapshot,
  ZeropsUserId,
  zeropsSubjectOf,
} from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as TestClock from "effect/testing/TestClock";

import { make, type ZeropsAgentLoginOptions } from "../ZeropsAgentLogin.ts";
import { make as makeOffboarding } from "../ZeropsOffboarding.ts";
import { make as makeSignOut } from "../ZeropsSignOut.ts";
import { makeSignInAttempts, type SignInAttemptStore } from "../zeropsSignInAttempts.ts";
import { memorySignInStore } from "../zeropsSignIns.ts";

const addressOf = ({ threadId, terminalId }: TerminalSessionInput) =>
  JSON.stringify([threadId, terminalId]);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | return { terminal }; → return { terminal: loginTerminal(agentId) };
it.effect(
  "ZS13: A Mate starts a sign-in without a conversation and returns the address its sign-in view can attach to, including for a further login of the same agent",
  () =>
    Effect.gen(function* () {
      const terminals = new Map<string, TerminalSessionSnapshot>();
      const terminalManager: ZeropsAgentLoginOptions["terminalManager"] = {
        open: ({ threadId, terminalId, cwd }) =>
          Effect.sync(() => {
            const snapshot: TerminalSessionSnapshot = {
              threadId,
              terminalId,
              cwd,
              worktreePath: null,
              status: "running",
              pid: 1,
              history: "",
              exitCode: null,
              exitSignal: null,
              label: "Sign-in",
              updatedAt: "2026-11-20T10:00:00.000Z",
            };
            terminals.set(addressOf(snapshot), snapshot);
            return snapshot;
          }),
        write: (input) =>
          Effect.suspend(() => {
            const address = addressOf(input);
            const session = terminals.get(address);
            if (session === undefined) return Effect.fail(new TerminalSessionLookupError(input));
            terminals.set(address, { ...session, history: session.history + input.data });
            return Effect.void;
          }),
        attachStream: (input, listener) =>
          Effect.suspend(() => {
            const snapshot = terminals.get(addressOf(input));
            return snapshot === undefined
              ? Effect.fail(new TerminalSessionLookupError(input))
              : listener({ type: "snapshot", snapshot }).pipe(Effect.as(() => {}));
          }),
        close: () => Effect.void,
      };
      const login = yield* make({
        terminalManager,
        zeropsAgentAuth: { recheckNow: () => Effect.void },
        zeropsLogins: {
          recheckNow: () => Effect.void,
          forgetUnused: () => Effect.void,
          resolve: (id) =>
            Effect.succeed({
              id,
              agent: "codex",
              kind: "subscription",
              label: "work",
              home: "/home/zerops/.mate/logins/codex-work",
              keyStored: false,
            }),
        },
        homes: {
          prepare: () => Effect.succeed({}),
          commit: (_target, install) => install(Effect.void),
          discard: () => Effect.void,
        },
        isZeropsEnvironment: true,
      });
      const subject = SessionSubject.make("test-person");
      const loginId = "codex-work";
      const request = yield* Schema.decodeEffect(ZeropsAgentLoginStartInput)({
        agentId: "codex",
        loginId,
      });
      const defaultLogin = yield* login.start(request.agentId, subject);
      const result = yield* login.start(request.agentId, subject, request.loginId);
      expect(result.terminal).not.toEqual(defaultLogin.terminal);
      expect((yield* login.latest)[loginId]?.terminal).toEqual(result.terminal);

      const attached = yield* Ref.make<TerminalSessionSnapshot | null>(null);
      yield* terminalManager.attachStream(result.terminal, (event) =>
        event.type === "snapshot" ? Ref.set(attached, event.snapshot) : Effect.void,
      );
      expect(yield* Ref.get(attached)).toMatchObject({
        ...result.terminal,
        status: "running",
        history: "codex login --device-auth; exit\r",
      });
    }).pipe(Effect.scoped),
);

/** A Mate's login walker over a terminal whose CLI prints what `say` gives, and the terminals it closed. */
const makeLogin = Effect.fn(function* (
  attempts?: SignInAttemptStore,
  {
    prepared = Effect.void,
    closing = () => Effect.void,
    stays = false,
  }: {
    prepared?: Effect.Effect<void>;
    closing?: (threadId: string) => Effect.Effect<void>;
    stays?: boolean;
  } = {},
) {
  const closed: Array<string> = [];
  const discarded: Array<string> = [];
  let heard: ((event: TerminalAttachStreamEvent) => Effect.Effect<void>) | undefined;
  const login = yield* make({
    terminalManager: {
      open: ({ threadId, terminalId, cwd }) =>
        Effect.succeed({
          threadId,
          terminalId,
          cwd,
          worktreePath: null,
          status: "running",
          pid: 1,
          history: "",
          exitCode: null,
          exitSignal: null,
          label: "Sign-in",
          updatedAt: "2026-12-22T08:45:05.000Z",
        }),
      write: () => Effect.void,
      attachStream: (_input, listener) =>
        Effect.sync(() => {
          heard = listener;
          return () => {
            heard = undefined;
          };
        }),
      close: ({ threadId, terminalId, deleteHistory }) =>
        Effect.suspend(() => {
          if (deleteHistory === true) return Effect.void;
          if (stays) {
            return Effect.fail(
              new TerminalSessionLookupError({ threadId, terminalId: terminalId ?? "" }),
            );
          }
          closed.push(threadId);
          return closing(threadId);
        }),
    },
    zeropsAgentAuth: { recheckNow: () => Effect.void },
    homes: {
      prepare: () => Effect.as(prepared, {}),
      commit: (_target, install) => install(Effect.void),
      discard: (key) =>
        Effect.sync(() => {
          discarded.push(key);
        }),
    },
    isZeropsEnvironment: true,
    ...(attempts === undefined ? {} : { attempts }),
  });
  /** The login's terminal says or does something, while anybody listens. */
  const say = (event: { type: "output"; data: string } | { type: "closed" }) =>
    Effect.suspend(
      () =>
        heard?.({ threadId: "agent-login:claude-code", terminalId: "sign-in", ...event }) ??
        Effect.void,
    );
  const start = (person: ZeropsUserId) => login.start("claude-code", zeropsSubjectOf(person));
  const standing = Effect.map(login.latest, (logins) => logins["claude-code"]);
  return { login, start, say, standing, closed, discarded };
});

const silentLogin = makeLogin();
const CLAUDE_PAGE =
  "https://claude.example/oauth/authorize?state=1\r\nPaste code here if prompted > ";

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | if (isOffboarder(asker) && starter !== undefined && !asker.ends(starter)) return; → if (false) return;
it.effect(
  "ZS-HANDOVER-SIGN-IN: A new owner's own sign-in, started while the hand-over reaches the Mate, runs on as the former owner's login is signed out, and one the former owner started ends, on a Mate nobody signed in too; breaks: the new owner's first press on Sign in is cancelled under them, or the former owner approves on the provider's page and the Mate is theirs again",
  () =>
    Effect.gen(function* () {
      const former = ZeropsUserId.make("u-former");
      const next = ZeropsUserId.make("u-next");
      for (const [starter, phase, signers] of [
        [next, "menu", { "claude-code": former }],
        [former, "cancelled", { "claude-code": former }],
        [former, "cancelled", {}],
      ] as const) {
        const { login, start, standing } = yield* silentLogin;
        const owner = yield* Ref.make(former);
        const stopped: Array<string> = [];
        const signOut = yield* makeSignOut({
          isZeropsEnvironment: true,
          zeropsAgentAuth: {
            latest: Effect.succeed({ available: true, agents: [] }),
            recheckNow: () => Effect.void,
            invalidatePendingMark: () => Effect.void,
          },
          zeropsAgentLogin: login,
          zeropsAgentFlag: { clearSignedIn: () => Effect.void },
          zeropsLogins: {
            latest: Effect.succeed([]),
            resolve: () => Effect.succeed(undefined),
            recheckNow: () => Effect.void,
            standing: () => Effect.succeed(undefined),
            forget: () => Effect.void,
          },
          stopSessions: (target) =>
            Effect.sync(() => {
              stopped.push("agentId" in target ? target.agentId : target.loginId);
            }),
          runLogout: () => Effect.succeed({ success: true }),
          agentCredentialPath: (agentId) => agentId,
          credentialExists: () => Effect.succeed(false),
          removeCredential: () => Effect.void,
        });
        const offboarding = yield* makeOffboarding({
          signers: Effect.succeed(signers),
          owner: Ref.get(owner),
          signIns: yield* memorySignInStore(),
          logins: Effect.succeed([]),
          signOut: signOut.signOut,
          endSignInsOf: login.endSignInsOf,
        });
        yield* offboarding.checkNow;
        yield* start(starter);
        yield* Ref.set(owner, next);
        yield* offboarding.checkNow;
        expect(stopped).toEqual(Object.keys(signers));
        expect((yield* standing)?.phase).toBe(phase);
      }
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | if (reserved?.status === "reserved" && reserved.ended) { → if (false) {
it.effect(
  "ZS-HANDOVER-OPENING: A sign-in still opening its terminal as its person leaves never starts, and its terminal and scratch home go; breaks: they approve on the provider's page after the hand-over and the Mate keeps their account",
  () =>
    Effect.gen(function* () {
      const former = ZeropsUserId.make("u-former");
      const opening = yield* Deferred.make<void>();
      const gate = yield* Deferred.make<void>();
      const { login, start, standing, closed, discarded } = yield* makeLogin(undefined, {
        prepared: Effect.andThen(Deferred.succeed(opening, undefined), Deferred.await(gate)),
      });
      const started = yield* start(former).pipe(Effect.forkChild({ startImmediately: true }));
      yield* Deferred.await(opening);
      yield* login.endSignInsOf((person) => person === former);
      yield* Deferred.succeed(gate, undefined);
      expect(Exit.isFailure(yield* Fiber.await(started))).toBe(true);
      expect(yield* standing).toBeUndefined();
      expect(closed).toEqual(["agent-login:claude-code"]);
      expect(discarded).toEqual(["claude-code"]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | if (session.startedBy !== person) return; → return;
it.effect(
  "ZS-CANCEL-OPENING: A sign-in its person cancels while its terminal still opens never starts; breaks: a dialog closed right after its press leaves the sign-in running, and the agent reads signing in for an hour",
  () =>
    Effect.gen(function* () {
      const person = ZeropsUserId.make("u-ada");
      const opening = yield* Deferred.make<void>();
      const gate = yield* Deferred.make<void>();
      const { login, start, standing } = yield* makeLogin(undefined, {
        prepared: Effect.andThen(Deferred.succeed(opening, undefined), Deferred.await(gate)),
      });
      const started = yield* start(person).pipe(Effect.forkChild({ startImmediately: true }));
      yield* Deferred.await(opening);
      yield* login.cancel("claude-code", zeropsSubjectOf(person));
      yield* Deferred.succeed(gate, undefined);
      expect(Exit.isFailure(yield* Fiber.await(started))).toBe(true);
      expect(yield* standing).toBeUndefined();
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | if (next === undefined) return; → if (next === undefined || next[0] !== "claude-code") return;
it.effect(
  "ZS-HANDOVER-SECOND: Every sign-in of a person who leaves ends, also one that starts or finishes opening while another of theirs closes; breaks: they approve the second one on the provider's page after the hand-over and the Mate keeps their account",
  () =>
    Effect.gen(function* () {
      const former = ZeropsUserId.make("u-former");
      for (const [begins, phase] of [
        ["before", undefined],
        ["meanwhile", "cancelled"],
      ] as const) {
        const [opening, opens, closing, closes] = yield* Effect.all([
          Deferred.make<void>(),
          Deferred.make<void>(),
          Deferred.make<void>(),
          Deferred.make<void>(),
        ]);
        let waits = false;
        const { login, start } = yield* makeLogin(undefined, {
          prepared: Effect.suspend(() =>
            waits
              ? Effect.andThen(Deferred.succeed(opening, undefined), Deferred.await(opens))
              : Effect.void,
          ),
          closing: (threadId) =>
            threadId === "agent-login:claude-code"
              ? Effect.andThen(Deferred.succeed(closing, undefined), Deferred.await(closes))
              : Effect.void,
        });
        yield* start(former);
        waits = begins === "before";
        const second = login
          .start("codex", zeropsSubjectOf(former))
          .pipe(Effect.forkChild({ startImmediately: true }));
        const before = begins === "before" ? yield* second : undefined;
        if (before !== undefined) yield* Deferred.await(opening);
        const ended = yield* login
          .endSignInsOf((person) => person === former)
          .pipe(Effect.forkChild({ startImmediately: true }));
        yield* Deferred.await(closing);
        yield* Deferred.succeed(opens, undefined);
        yield* Fiber.await(before ?? (yield* second));
        yield* Deferred.succeed(closes, undefined);
        yield* Fiber.join(ended);
        expect((yield* login.latest).codex?.phase).toBe(phase);
      }
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | .pipe(Effect.ensuring(homes.discard(key))); → .pipe(Effect.tap(() => homes.discard(key)));
it.effect(
  "ZS-HANDOVER-TERMINAL-STAYS: A sign-in of a person who left loses its scratch home also when its terminal would not close; breaks: what they had signed in there stays in the Mate",
  () =>
    Effect.gen(function* () {
      const former = ZeropsUserId.make("u-former");
      const { login, start, discarded } = yield* makeLogin(undefined, { stays: true });
      yield* start(former);
      yield* login.endSignInsOf((person) => person === former);
      expect(discarded).toEqual(["claude-code"]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | Effect.andThen(Effect.uninterruptible(endWithoutPage(key, token))), → Effect.andThen(Effect.void),
it.effect(
  "ZS-NO-PAGE: A sign-in whose CLI shows neither its page nor its prompt for a minute fails, saying so, and its terminal closes; breaks: the person waits on a starting sign-in with no end",
  () =>
    Effect.gen(function* () {
      const { start, standing, closed } = yield* silentLogin;
      yield* start(ZeropsUserId.make("u-next"));
      yield* TestClock.adjust("59 seconds");
      expect((yield* standing)?.phase).toBe("menu");
      yield* TestClock.adjust("2 seconds");
      expect(yield* standing).toMatchObject({
        phase: "failed",
        message: "The sign-in brought no page within a minute. Start it again.",
      });
      expect(closed).toEqual(["agent-login:claude-code"]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/zeropsAgentLoginHandlers.ts | partialCodePattern: /doesn.t\s*look\s*like\s*the\s*full\s*code/i, → partialCodePattern: /(?!)/,
it.effect(
  "ZS-CODE-ANSWERED: A pasted code the CLI calls a part of one fails at once, saying to copy all of it, and one it leaves unanswered fails after a minute, its terminal closed either way; breaks: the card checks a wrong code without end, or its CLI, asking for another, keeps the Mate from updating",
  () =>
    Effect.gen(function* () {
      const person = ZeropsUserId.make("u-next");
      for (const { answer, after, message } of [
        {
          answer: "\u2718That doesn't look like the full code.\r\n  Copy\u001b[8Gall of it.",
          after: "0 seconds",
          message:
            "That was only a part of the code. Start it again and copy all of it, including the # in the middle.",
        },
        {
          answer: "",
          after: "1 minute",
          message: "The code brought no answer within a minute. Start it again.",
        },
      ] as const) {
        const { login, start, say, standing, closed } = yield* makeLogin();
        yield* start(person);
        yield* say({ type: "output", data: CLAUDE_PAGE });
        const entered = yield* login
          .submitCode("claude-code", "a-part", zeropsSubjectOf(person))
          .pipe(Effect.forkChild);
        yield* TestClock.adjust("1 second");
        yield* Fiber.join(entered);
        expect((yield* standing)?.phase).toBe("verifying-code");
        yield* say({ type: "output", data: answer });
        yield* TestClock.adjust(after);
        expect(yield* standing).toMatchObject({ phase: "failed", message });
        expect(closed).toEqual(["agent-login:claude-code"]);
      }
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | AWAITING_CODE_PHASES.has(before.phase) && → before.phase === "starting" &&
it.effect(
  "ZS-CODE-TYPED: A code entered in the sign-in's terminal counts as one entered on its card; breaks: HQ reads that the person never came back with a code",
  () =>
    Effect.gen(function* () {
      const attempts = yield* makeSignInAttempts({
        kept: [],
        keep: () => Effect.void,
        id: Effect.succeed("attempt-1"),
      });
      const { start, say } = yield* makeLogin(attempts);
      yield* start(ZeropsUserId.make("u-next"));
      yield* say({ type: "output", data: CLAUDE_PAGE });
      yield* say({ type: "output", data: "That doesn't look like the full code." });
      expect(yield* attempts.ended).toMatchObject([{ reached: "code", ended: { how: "failed" } }]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | }).pipe(Effect.uninterruptible); → });
it.effect(
  "ZS-CUT: A cancel or a code whose connection drops on its way goes through; breaks: the sign-in stands running or checking with nothing left to end it",
  () =>
    Effect.gen(function* () {
      const person = ZeropsUserId.make("u-next");
      for (const [act, ends, phase] of [
        ["cancel", "0 seconds", "cancelled"],
        ["code", "2 minutes", "failed"],
      ] as const) {
        const kept = yield* Deferred.make<void>();
        const waits = yield* Ref.make(false);
        const attempts = yield* makeSignInAttempts({
          kept: [],
          keep: () =>
            Effect.andThen(Ref.get(waits), (wait) => (wait ? Deferred.await(kept) : Effect.void)),
          id: Effect.succeed("attempt-1"),
        });
        const { login, start, say, standing, closed } = yield* makeLogin(attempts);
        yield* start(person);
        yield* say({ type: "output", data: CLAUDE_PAGE });
        yield* Ref.set(waits, true);
        const pressed = yield* (
          act === "cancel"
            ? login.cancel("claude-code", zeropsSubjectOf(person))
            : login.submitCode("claude-code", "a-code", zeropsSubjectOf(person))
        ).pipe(Effect.forkChild({ startImmediately: true }));
        const dropped = yield* Fiber.interrupt(pressed).pipe(
          Effect.forkChild({ startImmediately: true }),
        );
        yield* Deferred.succeed(kept, undefined);
        yield* TestClock.adjust("1 second");
        yield* Fiber.join(dropped);
        yield* TestClock.adjust(ends);
        expect((yield* standing)?.phase).toBe(phase);
        expect(closed).toEqual(["agent-login:claude-code"]);
      }
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | Effect.andThen(Effect.uninterruptible(endUnfinished(key, token))), → Effect.andThen(Effect.void),
it.effect(
  "ZS-LEFT: A sign-in its person left at the provider's page still stands when they start it again, and ends an hour later, saying so; breaks: coming back finds the first step again, or a sign-in nobody finishes keeps the Mate from updating",
  () =>
    Effect.gen(function* () {
      const { start, say, standing, closed } = yield* makeLogin();
      const person = ZeropsUserId.make("u-next");
      yield* start(person);
      yield* say({ type: "output", data: CLAUDE_PAGE });
      const left = yield* standing;
      yield* TestClock.adjust("59 minutes");
      yield* start(person);
      expect(yield* standing).toEqual(left);
      yield* TestClock.adjust("2 minutes");
      expect(yield* standing).toMatchObject({
        phase: "failed",
        message: "The sign-in wasn't finished within an hour. Start it again.",
      });
      expect(closed).toEqual(["agent-login:claude-code"]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | session.startedBy !== zeropsUserIdOf(subject), → session.startedBy === undefined,
it.effect(
  "ZS-THEIRS: A running sign-in's terminal is its starter's alone, until another person starts their own there, which ends it; breaks: a colleague answers a sign-in somebody left, or it keeps them from signing in",
  () =>
    Effect.gen(function* () {
      const { login, start, standing, closed } = yield* makeLogin();
      const [first, next] = [ZeropsUserId.make("u-first"), ZeropsUserId.make("u-next")];
      const mayType = () =>
        [first, next].map((person) =>
          login.terminalIsFor("agent-login:claude-code", zeropsSubjectOf(person)),
        );
      yield* start(first);
      expect(mayType()).toEqual([true, false]);
      yield* start(next);
      expect(mayType()).toEqual([false, true]);
      expect((yield* standing)?.startedBy).toBe(next);
      expect(closed).toEqual(["agent-login:claude-code"]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | for (const [key, { token }] of sessions) disposeSession(key, token); → for (const [key] of sessions) void key;
it.effect(
  "ZS-RESTART: A sign-in the server's stop cut stands failed after every restart, saying so, until its person puts it away, and is told to HQ once as restarted, with how far it got; breaks: a Mate's update ends a sign-in without a word to its person or to HQ",
  () =>
    Effect.gen(function* () {
      const kept = yield* Ref.make<Parameters<typeof makeSignInAttempts>[0]["kept"]>([]);
      const store = Effect.flatMap(Ref.get(kept), (before) =>
        makeSignInAttempts({
          kept: before,
          keep: (all) => Ref.set(kept, all),
          id: Effect.succeed("attempt-1"),
        }),
      );
      const person = ZeropsUserId.make("u-next");
      const server = yield* Scope.make();
      const before = yield* makeLogin(yield* store).pipe(Scope.provide(server));
      yield* before.start(person);
      yield* before.say({ type: "output", data: CLAUDE_PAGE });
      const entered = yield* before.login
        .submitCode("claude-code", "a-code", zeropsSubjectOf(person))
        .pipe(Effect.forkChild);
      yield* TestClock.adjust("2 seconds");
      yield* Fiber.join(entered);
      yield* Scope.close(server, Exit.void);
      yield* before.say({ type: "closed" });

      const attempts = yield* store;
      const after = yield* makeLogin(attempts);
      expect(yield* after.standing).toMatchObject({
        phase: "failed",
        message:
          "This Mate restarted before the sign-in finished. Your account is not connected yet. Start it again.",
        startedBy: person,
      });
      expect(yield* attempts.ended).toMatchObject([
        { id: "attempt-1", reached: "code", ended: { how: "restarted", ms: 2000 } },
      ]);
      yield* attempts.told("attempt-1");

      const next = yield* store;
      const again = yield* makeLogin(next);
      expect(yield* again.standing).toEqual(yield* after.standing);
      expect(yield* next.ended).toEqual([]);
      yield* again.login.cancel("claude-code", zeropsSubjectOf(person));
      expect((yield* again.standing)?.phase).toBe("cancelled");
      expect(yield* Ref.get(kept)).toEqual([]);
    }).pipe(Effect.scoped),
);
