import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import type * as CodexClient from "effect-codex-app-server/client";
import type * as CodexErrors from "effect-codex-app-server/errors";

/** A login to one server under way in a Codex session: its address, then how it ended. */
interface CodexMcpLogin {
  readonly started: Deferred.Deferred<string, CodexErrors.CodexAppServerError>;
  readonly ended: Deferred.Deferred<void, Error>;
}

/**
 * A Codex session's MCP sign-ins, at most one login per server at a time. The app-server's
 * `mcpServer/oauthLogin/completed` names the server, so the login under way is the one it ends.
 * A press while a login is pending joins it: same address, same ending. Codex itself starts
 * another login for a server whose login is pending, with its own listener, and ends each on its
 * own, a login timed out included (rust-v0.177.1 app-server/src/request_processors/mcp_processor.rs
 * 327–381; rmcp-client/src/perform_oauth_login.rs 747–748, 813–816), so a second Codex login
 * would let the first one's ending answer the second.
 *
 * A login's request runs in `scope`, past a press that stops waiting: the login it starts is
 * still known by its address when the next press comes.
 */
export const makeCodexMcpLogins = Effect.fn("makeCodexMcpLogins")(function* (
  client: CodexClient.CodexAppServerClient["Service"],
  scope: Scope.Scope,
) {
  const pending = new Map<string, CodexMcpLogin>();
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
  const answer = (login: CodexMcpLogin) =>
    Effect.map(Deferred.await(login.started), (authorizationUrl) => ({
      authorizationUrl,
      completed: Deferred.await(login.ended),
    }));
  return {
    /** `mcpServer/oauth/login` for `params.name`, or the login to it already under way. */
    login: (params: {
      readonly name: string;
      readonly threadId: string;
      readonly timeoutSecs: number;
    }) =>
      Effect.suspend(() => {
        const found = pending.get(params.name);
        if (found !== undefined) return answer(found);
        const login: CodexMcpLogin = {
          started: Deferred.makeUnsafe(),
          ended: Deferred.makeUnsafe(),
        };
        pending.set(params.name, login);
        return client.request("mcpServer/oauth/login", params).pipe(
          Effect.map((response) => response.authorizationUrl),
          Effect.onExit((exit) => {
            // A login Codex refused never started: the next press asks again.
            if (exit._tag === "Failure" && pending.get(params.name) === login) {
              pending.delete(params.name);
            }
            return Deferred.done(login.started, exit);
          }),
          Effect.forkIn(scope),
          Effect.andThen(answer(login)),
        );
      }),
  };
});
