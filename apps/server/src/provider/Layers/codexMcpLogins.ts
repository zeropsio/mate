import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Scope from "effect/Scope";
import type * as CodexClient from "effect-codex-app-server/client";
import type * as CodexErrors from "effect-codex-app-server/errors";

import { ProviderMcpError } from "../../spi/mcpControl.ts";

/**
 * A login to one server under way in a Codex session: its address, then how it ended. `landed`
 * once Mate handed Codex its landing: the address is used up.
 */
interface CodexMcpLogin {
  readonly started: Deferred.Deferred<string, LoginStartError>;
  readonly ended: Deferred.Deferred<void, Error>;
  landed: boolean;
}

/** A press's login: open at its address, or landed, its ending all that is left. */
export type CodexMcpLoginStart =
  | {
      readonly kind: "open";
      readonly authorizationUrl: string;
      readonly completed: Effect.Effect<void, Error>;
    }
  | { readonly kind: "landed"; readonly ended: Effect.Effect<void, Error> };

type LoginStartError = CodexErrors.CodexAppServerError | ProviderMcpError;

/**
 * How long Codex may take to answer a login request: a press's own limit (`LIVE_CALL_TIMEOUT` in
 * spi/mcpLive.ts). Codex bounds only the wait for the browser, not the setup before it
 * (rust-v0.177.1 rmcp-client/src/perform_oauth_login.rs 236–283) nor the token exchange after it
 * (826–853), so a login that hangs there is dropped here, at this bound or at the finish's.
 */
const LOGIN_START_TIMEOUT_SECONDS = 15;

/**
 * A Codex session's MCP sign-ins, at most one login per server at a time. The app-server's
 * `mcpServer/oauthLogin/completed` names the server, so the login under way is the one it ends.
 * A press while a login is pending joins it: same address, same ending. Once its landing is
 * handed over (the finish starts, after the relay), a press joins only its ending: the address
 * is used up, and a fresh login meanwhile would take the landed one's completion. Codex itself starts
 * another login for a server whose login is pending, with its own listener, and ends each on its
 * own, a login timed out included (rust-v0.177.1 app-server/src/request_processors/mcp_processor.rs
 * 327–381; rmcp-client/src/perform_oauth_login.rs 747–748, 813–816), so a second Codex login
 * would let the first one's ending answer the second.
 *
 * A login's request runs in `scope`, past a press that stops waiting: the login it starts is
 * still known by its address when the next press comes. A login whose request or finish ran out
 * of time is dropped, so the next press starts a fresh one. When the session ends, every login
 * still pending ends as failed: nothing will complete it.
 */
export const makeCodexMcpLogins = Effect.fn("makeCodexMcpLogins")(function* (
  client: CodexClient.CodexAppServerClient["Service"],
  scope: Scope.Scope,
) {
  const pending = new Map<string, CodexMcpLogin>();
  yield* Scope.addFinalizer(
    scope,
    Effect.suspend(() => {
      const left = [...pending.values()];
      pending.clear();
      return Effect.forEach(
        left,
        (login) => Deferred.fail(login.ended, new Error("the agent stopped")),
        {
          discard: true,
        },
      );
    }),
  );
  yield* client.handleServerNotification("mcpServer/oauthLogin/completed", (payload) =>
    Effect.suspend(() => {
      const login = pending.get(payload.name);
      if (login === undefined) return Effect.void;
      pending.delete(payload.name);
      return payload.success
        ? Deferred.succeed(login.ended, undefined)
        : Deferred.fail(login.ended, new Error(payload.error ?? "the sign-in did not finish"));
    }).pipe(Effect.asVoid),
  );
  const drop = (name: string, login: CodexMcpLogin) =>
    Effect.sync(() => {
      if (pending.get(name) === login) pending.delete(name);
    });
  const answer = (
    name: string,
    login: CodexMcpLogin,
  ): Effect.Effect<CodexMcpLoginStart, LoginStartError> =>
    Effect.map(Deferred.await(login.started), (authorizationUrl) => ({
      kind: "open" as const,
      authorizationUrl,
      // The finish, after the relay. One that gave up on the ending leaves the login to Codex:
      // the next press starts anew.
      completed: Effect.suspend(() => {
        login.landed = true;
        return Deferred.await(login.ended).pipe(Effect.onInterrupt(() => drop(name, login)));
      }),
    }));
  return {
    /** `mcpServer/oauth/login` for `params.name`, or the login to it already under way. */
    login: (params: {
      readonly name: string;
      readonly threadId: string;
      readonly timeoutSecs: number;
    }): Effect.Effect<CodexMcpLoginStart, LoginStartError> =>
      Effect.suspend((): Effect.Effect<CodexMcpLoginStart, LoginStartError> => {
        const found = pending.get(params.name);
        if (found?.landed === true) {
          return Effect.succeed({ kind: "landed" as const, ended: Deferred.await(found.ended) });
        }
        if (found !== undefined) return answer(params.name, found);
        const login: CodexMcpLogin = {
          started: Deferred.makeUnsafe(),
          ended: Deferred.makeUnsafe(),
          landed: false,
        };
        pending.set(params.name, login);
        return client.request("mcpServer/oauth/login", params).pipe(
          Effect.map((response) => response.authorizationUrl),
          Effect.timeoutOrElse({
            duration: Duration.seconds(LOGIN_START_TIMEOUT_SECONDS),
            orElse: () =>
              Effect.fail(
                new ProviderMcpError({
                  detail: `Codex didn't start the sign-in in ${String(LOGIN_START_TIMEOUT_SECONDS)} seconds`,
                }),
              ),
          }),
          // A login Codex refused or never answered: the next press asks again.
          Effect.onExit((exit) =>
            (exit._tag === "Failure" ? drop(params.name, login) : Effect.void).pipe(
              Effect.andThen(Deferred.done(login.started, exit)),
            ),
          ),
          Effect.forkIn(scope),
          Effect.andThen(answer(params.name, login)),
        );
      }),
  };
});
