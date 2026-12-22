import { expect, it } from "@effect/vitest";
import {
  AuthSessionId,
  SessionSubject,
  TerminalSessionLookupError,
  ZeropsAgentLoginStartInput,
  type TerminalSessionInput,
  type TerminalSessionSnapshot,
  ZeropsUserId,
  zeropsSubjectOf,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import { make, type ZeropsAgentLoginOptions } from "../ZeropsAgentLogin.ts";
import { make as makeOffboarding } from "../ZeropsOffboarding.ts";
import { make as makeSignOut } from "../ZeropsSignOut.ts";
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
        closeOpenedBy: () => Effect.succeed(0),
      };
      const login = yield* make({
        terminalManager,
        zeropsAgentAuth: { recheckNow: () => Effect.void },
        zeropsLogins: {
          recheckNow: () => Effect.void,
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
          commit: () => Effect.void,
          discard: () => Effect.void,
        },
        isZeropsEnvironment: true,
      });
      const connection = { id: AuthSessionId.make("browser"), scope: yield* Effect.scope };
      const subject = SessionSubject.make("test-person");
      const loginId = "codex-work";
      const request = yield* Schema.decodeEffect(ZeropsAgentLoginStartInput)({
        agentId: "codex",
        loginId,
      });
      const defaultLogin = yield* login.start(request.agentId, subject, connection);
      const result = yield* login.start(request.agentId, subject, connection, request.loginId);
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

/** A Mate's login walker over a terminal whose CLI prints nothing, and the terminals it closed. */
const silentLogin = Effect.gen(function* () {
  const closed: Array<string> = [];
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
      attachStream: () => Effect.succeed(() => {}),
      close: ({ threadId, deleteHistory }) =>
        Effect.sync(() => {
          if (deleteHistory !== true) closed.push(threadId);
        }),
      closeOpenedBy: () => Effect.succeed(0),
    },
    zeropsAgentAuth: { recheckNow: () => Effect.void },
    homes: {
      prepare: () => Effect.succeed({}),
      commit: () => Effect.void,
      discard: () => Effect.void,
    },
    isZeropsEnvironment: true,
  });
  const connection = { id: AuthSessionId.make("browser"), scope: yield* Effect.scope };
  const start = (person: ZeropsUserId) =>
    login.start("claude-code", zeropsSubjectOf(person), connection);
  const standing = Effect.map(login.latest, (logins) => logins["claude-code"]);
  return { login, start, standing, closed };
});

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | if (isOffboarder(asker) && starter !== undefined && !asker.ends(starter)) return; → if (false) return;
it.effect(
  "ZS-HANDOVER-SIGN-IN: A new owner's own sign-in, started while the hand-over reaches the Mate, runs on as the former owner's login is signed out, and one the former owner started ends; breaks: the new owner's first press on Sign in is cancelled under them",
  () =>
    Effect.gen(function* () {
      const former = ZeropsUserId.make("u-former");
      const next = ZeropsUserId.make("u-next");
      for (const [starter, phase] of [
        [next, "menu"],
        [former, "cancelled"],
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
          signers: Effect.succeed({ "claude-code": former }),
          owner: Ref.get(owner),
          signIns: yield* memorySignInStore(),
          logins: Effect.succeed([]),
          signOut: signOut.signOut,
        });
        yield* offboarding.checkNow;
        yield* start(starter);
        yield* Ref.set(owner, next);
        expect(yield* offboarding.checkNow).toBe(1);
        expect(stopped).toEqual(["claude-code"]);
        expect((yield* standing)?.phase).toBe(phase);
      }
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
