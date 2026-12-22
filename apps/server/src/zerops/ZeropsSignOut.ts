/**
 * ZeropsSignOut — the one sign-out of a login on this Mate, by its key: an
 * agent's own login (its agent id) or a login beyond the defaults
 * (`ZeropsLogins`, crew mode's *Runs on*, PRD §2.3). `zerops.agentLogin.signOut`
 * runs it for whoever asks; offboarding (`ZeropsOffboarding`) runs it for every
 * login of a person this project no longer opens for (X4). Both mean the same:
 * the login works for nobody afterwards.
 *
 * Steps, in order:
 *  a. refuse what has no sign-in of a person to end: an agent authorized by a
 *     project token (it belongs to the project, as `ZeropsProjectSigners`'
 *     D6 reasoning has it), an API-key login (a person removes it; offboarding
 *     stops its sessions and forgets it with its key), a login this project does
 *     not have, and as a login an agent's own (it is signed out as the agent,
 *     never removed);
 *  b. cancel the login's running server-driven login session
 *     (`ZeropsAgentLogin.cancel`); offboarding leaves one started by a person it does not end
 *     (`Offboarder`): the new owner's own sign-in runs in its scratch home, untouched by the rest;
 *  c. stop every live provider session running on it — required, not
 *     optional: measured live 2026-09-22 on project 111111, a running turn
 *     keeps working after its credential file is replaced (the provider holds
 *     its token in memory). The Mate engine stops every session on the
 *     login's instances (`stopSessionsOnEngine`);
 *  d. run the CLI's own logout in the login's home (`claude auth logout`,
 *     `codex logout`, `grok logout`; `agy` has none);
 *     if there is none, it fails, or the credential is still there
 *     afterwards, remove the file;
 *  e. an agent's own login: `ZeropsAgentAuth.invalidatePendingMark`, so a probe
 *     already in flight cannot re-mark the platform flag, then
 *     `ZeropsAgentFlag.clearSignedIn` deletes it;
 *  f. re-check the login, so every reader sees it signed out now.
 *
 * Every step after (a) is best-effort: logged, never thrown, so one that
 * stumbles (a login session that will not cancel, a stop that errors, a logout
 * that fails, a flag the API will not delete) leaves no stale state standing
 * behind it.
 *
 * The record of who signed the login in (`zeropsSignIns`) is left alone: the
 * login walker's credential watch lets it go with the credential, a record
 * without a credential names nobody, and the next sign-in replaces it.
 *
 * @module ZeropsSignOut
 */
import {
  defaultInstanceIdForAgent,
  type SessionSubject,
  ZeropsAgentId,
  ZeropsAgentLoginError,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";

import { ServerConfig } from "../config.ts";
import { MateEngine, type MateEngineService } from "../engine/MateEngine.ts";
import * as ProcessRunner from "../processRunner.ts";
import { agentSigner, ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { ZeropsAgentFlag } from "./ZeropsAgentFlag.ts";
import { ZeropsAgentLogin } from "./ZeropsAgentLogin.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import {
  BY_SERVER,
  isOffboarder,
  loginActRefusal,
  type LoginAct,
  type LoginAsker,
} from "./loginActs.ts";
import {
  agentCredentialSegments,
  loginSigner,
  mateLoginCredentialPath,
  mateLoginEnvironment,
  type MateLogin,
  ZeropsLogins,
} from "./ZeropsLogins.ts";

/** A login to sign out: an agent's own, or one beyond the defaults by its id. */
export type SignOutTarget = { readonly agentId: ZeropsAgentId } | { readonly loginId: string };

/** Where each agent CLI keeps its own login's credential, under the home directory. */
/** One argv invocation per agent — never a shell string. `agy` has no logout: its file goes. */
const LOGOUT_COMMAND: Readonly<
  Record<
    ZeropsAgentId,
    { readonly command: string; readonly args: ReadonlyArray<string> } | undefined
  >
> = {
  "claude-code": { command: "claude", args: ["auth", "logout"] },
  codex: { command: "codex", args: ["logout"] },
  antigravity: undefined,
  grok: { command: "grok", args: ["logout"] },
};

/** Generous for a CLI logout, and each exits fast when signed out. */
const LOGOUT_TIMEOUT = Duration.seconds(15);
const LOGOUT_MAX_OUTPUT_BYTES = 16 * 1024;

/** The default instances' ids — an agent's own logins, never removed. */
const DEFAULT_LOGIN_IDS: ReadonlySet<string> = new Set(
  ZeropsAgentId.literals.map(defaultInstanceIdForAgent),
);

/** A login's home for its CLI: the agent's own login runs in the default one. */
export interface LoginHome {
  readonly agent: ZeropsAgentId;
  /** The login's own home; none for an agent's own login. */
  readonly home: string | undefined;
}

/**
 * Step (c): the Mate engine stops every live session on the target's instances. An agent's own login is its default
 * instance, under either spelling a session may carry; any other login is its
 * own instance.
 */
export const stopSessionsOnEngine =
  (engine: Pick<MateEngineService, "stopSessionsOn">) =>
  (target: SignOutTarget): Effect.Effect<void> =>
    engine.stopSessionsOn(
      "agentId" in target
        ? [...new Set([defaultInstanceIdForAgent(target.agentId), target.agentId])]
        : [target.loginId],
      "sign-out",
    );

export class ZeropsSignOut extends Context.Service<
  ZeropsSignOut,
  {
    /**
     * Signs `target` out everywhere it reaches; fails only with step (a)'s refusal, or where
     * `asker` is a person other than its signer (`loginActs.ts`).
     */
    readonly signOut: (
      target: SignOutTarget,
      asker: LoginAsker,
    ) => Effect.Effect<void, ZeropsAgentLoginError>;
    /**
     * Signs a login beyond the defaults out (an account), then forgets it: its instance, its key,
     * its home. Refused to a person other than its signer (`loginActs.ts`).
     */
    readonly remove: (
      loginId: string,
      asker: SessionSubject,
    ) => Effect.Effect<void, ZeropsAgentLoginError>;
  }
>()("t3/zerops/ZeropsSignOut") {}

export interface ZeropsSignOutOptions {
  readonly isZeropsEnvironment: boolean;
  readonly zeropsAgentAuth: Pick<
    ZeropsAgentAuth["Service"],
    "latest" | "recheckNow" | "invalidatePendingMark"
  >;
  readonly zeropsAgentLogin: Pick<ZeropsAgentLogin["Service"], "cancel">;
  readonly zeropsAgentFlag: Pick<ZeropsAgentFlag["Service"], "clearSignedIn">;
  readonly zeropsLogins: Pick<
    ZeropsLogins["Service"],
    "latest" | "resolve" | "recheckNow" | "forget"
  >;
  /** Step (c): every live session on the target stopped (`stopSessionsOnEngine`). */
  readonly stopSessions: (target: SignOutTarget) => Effect.Effect<void>;
  /** The CLI's own logout once, in the login's home. `success: false` covers every failure. */
  readonly runLogout: (login: LoginHome) => Effect.Effect<{ readonly success: boolean }>;
  /** Where an agent's own login keeps its credential. */
  readonly agentCredentialPath: (agentId: ZeropsAgentId) => string;
  readonly credentialExists: (path: string) => Effect.Effect<boolean, PlatformError.PlatformError>;
  readonly removeCredential: (path: string) => Effect.Effect<void, PlatformError.PlatformError>;
}

const logAndContinue = (label: string, target: SignOutTarget) => (cause: unknown) =>
  Effect.logWarning(`zerops sign-out: ${label}`, { ...target, cause });

const unavailableError = new ZeropsAgentLoginError({
  reason: "unavailable",
  detail: "This environment does not offer a server-driven sign-out.",
});

/** The service where there is no Zerops project: nothing to sign out or remove. */
export const unavailable = ZeropsSignOut.of({
  signOut: () => Effect.fail(unavailableError),
  remove: () => Effect.fail(unavailableError),
});

export const make = (options: ZeropsSignOutOptions) => {
  if (!options.isZeropsEnvironment) return Effect.succeed(unavailable);
  const {
    zeropsAgentAuth,
    zeropsAgentLogin,
    zeropsAgentFlag,
    zeropsLogins,
    stopSessions,
    runLogout,
    agentCredentialPath,
    credentialExists,
    removeCredential,
  } = options;

  /** Who this server saw sign the login in: an agent's own from its row, another from its own. */
  const signedInBy = (target: SignOutTarget) =>
    "agentId" in target
      ? Effect.map(zeropsAgentAuth.latest, (snapshot) => agentSigner(snapshot, target.agentId))
      : Effect.map(zeropsLogins.latest, (rows) => loginSigner(rows, target.loginId));

  /**
   * Whether a person offboarding does not end has signed the login in since it began: their
   * sign-in ran on (step (b)) and finished while the sessions stopped, and its credential stays.
   */
  const signedInAnew = (target: SignOutTarget, asker: LoginAsker) =>
    isOffboarder(asker)
      ? Effect.map(signedInBy(target), (signer) => signer !== undefined && !asker.ends(signer))
      : Effect.succeed(false);

  /**
   * Steps (c) and (d): its sessions stopped, its CLI logged out, a credential left removed.
   * Answers whether the login ended: one signed in anew meanwhile stands.
   */
  const endSessionsAndLogOut = (
    target: SignOutTarget,
    asker: LoginAsker,
    login: LoginHome,
    credential: string,
  ) =>
    Effect.gen(function* () {
      // `catchCause`: the one step that dispatches through orchestration, for possibly several
      // threads at once — a stop going wrong must still never lose the steps after it.
      yield* stopSessions(target).pipe(
        Effect.catchCause(logAndContinue("could not stop live provider sessions", target)),
      );
      if (yield* signedInAnew(target, asker)) return false;
      const logout = yield* runLogout(login);
      if (yield* signedInAnew(target, asker)) return false;
      // A file whose presence cannot be read may still hold the login: it is removed too.
      const left = logout.success ? yield* Effect.result(credentialExists(credential)) : undefined;
      const credentialLeft = left === undefined || left._tag === "Failure" || left.success;
      if (credentialLeft) {
        yield* removeCredential(credential).pipe(
          Effect.catch(logAndContinue("could not remove the credential file", target)),
        );
      }
      return true;
    });

  /** Who ends the running sign-in: a person's sign-out ends any, offboarding only its people's. */
  const endsSignIn = (asker: LoginAsker) => (isOffboarder(asker) ? asker : BY_SERVER);

  const signOutAgent = (agentId: ZeropsAgentId, asker: LoginAsker) =>
    Effect.gen(function* () {
      const target = { agentId };
      const snapshot = yield* zeropsAgentAuth.latest;
      if (snapshot.agents.find((entry) => entry.agentId === agentId)?.flagToken) {
        return yield* new ZeropsAgentLoginError({
          reason: "token-authorized",
          detail:
            "This agent is authorized with a project token, which belongs to the project — there is nothing to sign out.",
        });
      }
      yield* zeropsAgentLogin
        .cancel(agentId, endsSignIn(asker))
        .pipe(Effect.catch(logAndContinue("could not cancel the login session", target)));
      const ended = yield* endSessionsAndLogOut(
        target,
        asker,
        { agent: agentId, home: undefined },
        agentCredentialPath(agentId),
      );
      if (!ended) return;
      // BEFORE clearing the flag: a probe in flight when sign-out started must not re-mark the
      // flag this step is about to clear once it finally answers "authenticated".
      yield* zeropsAgentAuth.invalidatePendingMark(agentId);
      yield* zeropsAgentFlag
        .clearSignedIn(agentId)
        .pipe(Effect.catch(logAndContinue("could not clear the platform flag", target)));
      yield* zeropsAgentAuth.recheckNow(agentId);
    });

  /** A login beyond the defaults, known to this project. */
  const known = (loginId: string) =>
    Effect.gen(function* () {
      if (DEFAULT_LOGIN_IDS.has(loginId)) {
        return yield* new ZeropsAgentLoginError({
          reason: "default-login",
          detail: "This is the agent's own login: sign it out, it cannot be removed.",
        });
      }
      const login = yield* zeropsLogins.resolve(loginId);
      if (login === undefined) {
        return yield* new ZeropsAgentLoginError({
          reason: "unknown-login",
          detail: "No such login on this project.",
        });
      }
      return login;
    });

  /** Steps (b)–(d) for a login beyond the defaults; an API key has only sessions to stop. */
  const endLogin = (login: MateLogin, asker: LoginAsker) =>
    Effect.gen(function* () {
      const target = { loginId: login.id };
      if (login.kind === "subscription") {
        yield* zeropsAgentLogin
          .cancel(login.agent, endsSignIn(asker), login.id)
          .pipe(Effect.catch(logAndContinue("could not cancel the login session", target)));
      }
      if (login.kind === "apiKey") {
        yield* stopSessions(target).pipe(
          Effect.catchCause(logAndContinue("could not stop live provider sessions", target)),
        );
        return;
      }
      yield* endSessionsAndLogOut(
        target,
        asker,
        { agent: login.agent, home: login.home },
        mateLoginCredentialPath(login),
      );
    });

  const refusedTo = (act: LoginAct, target: SignOutTarget, asker: LoginAsker) =>
    Effect.gen(function* () {
      const refusal = loginActRefusal(act, { signer: yield* signedInBy(target) }, asker);
      if (refusal !== undefined) return yield* refusal;
    });

  const signOut: ZeropsSignOut["Service"]["signOut"] = (target, asker) =>
    refusedTo("sign-out", target, asker).pipe(
      Effect.andThen(
        "agentId" in target
          ? signOutAgent(target.agentId, asker)
          : Effect.gen(function* () {
              const login = yield* known(target.loginId);
              if (login.kind === "apiKey") {
                if (isOffboarder(asker)) {
                  yield* endLogin(login, asker);
                  return yield* zeropsLogins.forget(login.id);
                }
                return yield* new ZeropsAgentLoginError({
                  reason: "invalid-login",
                  detail: "An API key has no sign-in to end: remove the login instead.",
                });
              }
              yield* endLogin(login, asker);
              yield* zeropsLogins.recheckNow(login.id);
            }),
      ),
    );

  const remove: ZeropsSignOut["Service"]["remove"] = (loginId, asker) =>
    Effect.gen(function* () {
      yield* refusedTo("remove", { loginId }, asker);
      const login = yield* known(loginId);
      yield* endLogin(login, asker);
      yield* zeropsLogins.forget(login.id);
    });

  return Effect.succeed(ZeropsSignOut.of({ signOut, remove }));
};

/**
 * Shares the SAME `ZeropsAgentAuth` / `ZeropsAgentLogin` / `ZeropsAgentFlag` /
 * `ZeropsLogins` instances every other Zerops feed uses: they are
 * requirements here, never provided by this layer, so `zeropsFeedsLayer.ts`'s
 * one construction of each is what runs. A second copy would cancel logins and
 * re-check auth against a feed nothing else reads.
 */
export const layer = Layer.effect(
  ZeropsSignOut,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const processRunner = yield* ProcessRunner.ProcessRunner;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const homeDir = config.homeDir;

    const engine = yield* MateEngine;
    const stopSessions = stopSessionsOnEngine(engine);

    return yield* make({
      isZeropsEnvironment: isZeropsEnvironment(config),
      zeropsAgentAuth: yield* ZeropsAgentAuth,
      zeropsAgentLogin: yield* ZeropsAgentLogin,
      zeropsAgentFlag: yield* ZeropsAgentFlag,
      zeropsLogins: yield* ZeropsLogins,
      stopSessions,
      runLogout: (login) => {
        const logout = LOGOUT_COMMAND[login.agent];
        if (logout === undefined) return Effect.succeed({ success: false });
        const { command, args } = logout;
        return processRunner
          .run({
            command,
            args,
            cwd: config.cwd,
            ...(login.home === undefined
              ? {}
              : { env: { ...mateLoginEnvironment({ agent: login.agent, home: login.home }) } }),
            timeout: LOGOUT_TIMEOUT,
            timeoutBehavior: "timedOutResult",
            maxOutputBytes: LOGOUT_MAX_OUTPUT_BYTES,
            outputMode: "truncate",
          })
          .pipe(
            Effect.map((result) => ({ success: result.code === 0 })),
            Effect.tapError((cause) =>
              Effect.logWarning("zerops sign-out: logout spawn failed", { ...login, cause }),
            ),
            Effect.orElseSucceed(() => ({ success: false })),
          );
      },
      agentCredentialPath: (agentId) => path.join(homeDir, ...agentCredentialSegments(agentId)),
      credentialExists: (file) => fs.exists(file),
      removeCredential: (file) => fs.remove(file, { force: true }),
    });
  }),
).pipe(Layer.provide(ProcessRunner.layer));
