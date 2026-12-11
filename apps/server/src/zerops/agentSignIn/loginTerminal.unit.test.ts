import { expect, it } from "@effect/vitest";
import {
  AuthSessionId,
  SessionSubject,
  TerminalSessionLookupError,
  ZeropsAgentLoginStartInput,
  type TerminalSessionInput,
  type TerminalSessionSnapshot,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { make, type ZeropsAgentLoginOptions } from "../ZeropsAgentLogin.ts";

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
