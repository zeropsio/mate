/**
 * Registers the Zerops feed RPCs (`zerops.lifecycle.get`,
 * `zerops.agentLogin.start`/`cancel`/`submitCode`/`signOut`,
 * `zerops.login.add`/`remove`, `subscribeZeropsLifecycle`,
 * `subscribeZeropsAgentAuth`) — pulled out of the
 * giant `WsRpcGroup.of({...})` literal in `ws.ts` so the zone owns its own
 * RPC wiring (audit C4). Same handlers, same instrumentation, same scopes —
 * `auth/RpcAuthorization.ts` still owns the scope table, unchanged. S8b adds
 * its stream and input RPC here when it lands.
 */
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import type { RpcAdmit } from "../RpcUpdateAdmission.ts";
import type { ZeropsSetup } from "./ZeropsSetup.ts";
import type { ZeropsMateUpdate } from "./ZeropsMateUpdate.ts";
import * as ZeropsAgentAuth from "./ZeropsAgentAuth.ts";
import * as ZeropsAgentLoginModule from "./ZeropsAgentLogin.ts";
import * as ZeropsBrowserStreamModule from "./ZeropsBrowserStream.ts";
import type * as ZeropsConnectionsModule from "./ZeropsConnections.ts";
import type * as ZeropsComputersModule from "./ZeropsComputers.ts";
import {
  AuthExecOperateScope,
  AuthOrchestrationReadScope,
  type AuthSessionId,
  EnvironmentAuthorizationError,
  type SessionSubject,
  WS_METHODS,
  type WsRpcGroup,
  ZeropsGrantExtensionError,
  ZeropsGrantExtensionUnansweredError,
  type ZeropsMateUpdateInput,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import * as ZeropsDataConsoleModule from "./ZeropsDataConsole.ts";
import type * as ZeropsFrameCheckModule from "./ZeropsFrameCheck.ts";
import type * as ZeropsMatePeersModule from "./ZeropsMatePeers.ts";
import type * as ZeropsGitRemoteProbeModule from "./ZeropsGitRemoteProbe.ts";
import * as ZeropsLifecycle from "./ZeropsLifecycle.ts";
import * as ZeropsLoginsModule from "./ZeropsLogins.ts";
import type * as ZeropsMateAttentionModule from "./ZeropsMateAttention.ts";
import * as ZeropsSignOutModule from "./ZeropsSignOut.ts";

type ZeropsRpcTag =
  | typeof WS_METHODS.zeropsStandUpRetry
  | typeof WS_METHODS.zeropsAgentAuthCheck
  | typeof WS_METHODS.zeropsAgentLoginStart
  | typeof WS_METHODS.zeropsAgentLoginCancel
  | typeof WS_METHODS.zeropsAgentLoginSubmitCode
  | typeof WS_METHODS.zeropsAgentLoginSignOut
  | typeof WS_METHODS.zeropsLoginAdd
  | typeof WS_METHODS.zeropsLoginRemove
  | typeof WS_METHODS.subscribeZeropsLifecycle
  | typeof WS_METHODS.subscribeZeropsMateCopies
  | typeof WS_METHODS.subscribeZeropsAgentAuth
  | typeof WS_METHODS.subscribeZeropsStandUpVerdict
  | typeof WS_METHODS.subscribeZeropsBrowserStream
  | typeof WS_METHODS.subscribeZeropsComputers
  | typeof WS_METHODS.zeropsComputerAct
  | typeof WS_METHODS.zeropsComputerPicture
  | typeof WS_METHODS.zeropsMateUpdate
  | typeof WS_METHODS.zeropsMateCheckUpdate
  | typeof WS_METHODS.zeropsExtendGrant
  | typeof WS_METHODS.zeropsDataConsoleCall
  | typeof WS_METHODS.zeropsGitProbeRemote
  | typeof WS_METHODS.zeropsFrameCheck
  | typeof WS_METHODS.zeropsMatePeers
  | typeof WS_METHODS.subscribeZeropsDataConsole;

type ZeropsRpc = Extract<RpcGroup.Rpcs<typeof WsRpcGroup>, { readonly _tag: ZeropsRpcTag }>;

/**
 * The handler function types `WsRpcGroup.of({...})` expects for exactly
 * these five tags. `Rpc.ToHandlerFn`'s own `Services` parameter defaults to
 * `any`; every collaborator here is already a resolved service (no `R` left
 * to satisfy), so it is pinned to `never` instead — an `any` requirements
 * channel is a type error in this codebase (`effect(anyInRequirementsChannel)`).
 */
export type ZeropsRpcHandlers = {
  readonly [Current in ZeropsRpc as Current["_tag"]]: Rpc.ToHandlerFn<Current, never>;
};

export interface RegisterZeropsRpcDeps {
  readonly zeropsSetup?: ZeropsSetup["Service"] | undefined;
  readonly zeropsLifecycle: ZeropsLifecycle.ZeropsLifecycle["Service"];
  readonly zeropsAgentAuth: ZeropsAgentAuth.ZeropsAgentAuth["Service"];
  readonly zeropsAgentLogin: ZeropsAgentLoginModule.ZeropsAgentLogin["Service"];
  readonly zeropsSignOut: ZeropsSignOutModule.ZeropsSignOut["Service"];
  readonly zeropsLogins: ZeropsLoginsModule.ZeropsLogins["Service"];
  /** The Mate's attention, the same instance the link to HQ sends up. */
  readonly zeropsMateAttention: ZeropsMateAttentionModule.ZeropsMateAttention["Service"];
  readonly zeropsBrowserStream: ZeropsBrowserStreamModule.ZeropsBrowserStream["Service"];
  readonly zeropsComputers: ZeropsComputersModule.ZeropsComputers["Service"];
  readonly zeropsMateUpdate: ZeropsMateUpdate["Service"];
  /** Whether this server is running inside a Zerops project (spec-mate.md §2.9 MU-2). */
  readonly isZeropsEnvironment: boolean;
  /** This server's own version, read before `zcp mate update` runs. */
  readonly serverVersion: string;
  /** This server's boot: every answer to Update names it, so a reboot is judged against it. */
  readonly bootId?: string | undefined;
  readonly zeropsDataConsole: ZeropsDataConsoleModule.ZeropsDataConsole["Service"];
  readonly zeropsGitRemoteProbe: ZeropsGitRemoteProbeModule.ZeropsGitRemoteProbe["Service"];
  readonly zeropsFrameCheck: ZeropsFrameCheckModule.ZeropsFrameCheck["Service"];
  readonly zeropsMatePeers: ZeropsMatePeersModule.ZeropsMatePeers["Service"];
  /**
   * The connecting session's subject — the Zerops user id the door put on the
   * grant. Taken from the authenticated session in `ws.ts`, never from RPC
   * input: a client that could name its own subject could claim to be anyone.
   */
  readonly subject: SessionSubject;
  /** The connection these calls arrive on, from `ws.ts`, never from RPC input. */
  readonly connectionId: AuthSessionId;
  /** The registry that admitted this connection on HQ's ticket, which a fresh one extends; none where no ticket did. */
  readonly zeropsConnections?: ZeropsConnectionsModule.ZeropsConnections["Service"] | undefined;
  /** The update admission: while a Mate update waits, a call that changes something is refused. */
  readonly admit: RpcAdmit;
}

/**
 * `zerops.mate.update`'s handler (spec-mate.md §2.9 MU-2): offered only
 * inside a Zerops project with `zcp` on PATH — the RPC not being offered at
 * all, or the caller lacking `exec:operate`, surfaces as
 * {@link EnvironmentAuthorizationError}. The verb itself is
 * {@link ZeropsMateUpdate}'s `update`; every answer names this server's version
 * and boot, so the client judges a reboot against them.
 */
const runZeropsMateUpdate = (
  deps: Pick<
    RegisterZeropsRpcDeps,
    "zeropsMateUpdate" | "isZeropsEnvironment" | "serverVersion" | "bootId"
  >,
  input: ZeropsMateUpdateInput,
) =>
  Effect.gen(function* () {
    if (!deps.isZeropsEnvironment) {
      return yield* new EnvironmentAuthorizationError({
        message: "zerops.mate.update is only available inside a Zerops project.",
        requiredScope: AuthExecOperateScope,
      });
    }
    const result = yield* deps.zeropsMateUpdate.update(input);
    const boot = deps.bootId === undefined ? {} : { bootId: deps.bootId };
    return { ...result, ...boot, serverVersion: deps.serverVersion };
  });

/**
 * `zerops.mate.checkUpdate`'s handler (spec-mate.md §2.9, "on demand"): the
 * same offered-only-inside-a-Zerops-project gate as
 * {@link runZeropsMateUpdate}, but a read — it re-reads the manifest via
 * {@link ZeropsMateUpdate}'s `check` and never runs `zcp mate update`
 * itself. `undefined` (MU-3, nothing to report) maps to `null`, never
 * fabricated.
 */
const runZeropsMateCheckUpdate = (
  deps: Pick<RegisterZeropsRpcDeps, "zeropsMateUpdate" | "isZeropsEnvironment">,
) =>
  Effect.gen(function* () {
    if (!deps.isZeropsEnvironment) {
      return yield* new EnvironmentAuthorizationError({
        message: "zerops.mate.checkUpdate is only available inside a Zerops project.",
        requiredScope: AuthExecOperateScope,
      });
    }
    const result = yield* deps.zeropsMateUpdate.check;
    return result ?? null;
  });

/**
 * `zerops.grant.extend`'s handler: the fresh ticket extends the connection the call arrives on
 * (`deps.connectionId`, never input), as {@link ZeropsConnectionsModule.ZeropsConnections}'s
 * `extend` decides. Without a registry the RPC is not offered here.
 */
const runZeropsExtendGrant = (
  deps: Pick<RegisterZeropsRpcDeps, "zeropsConnections" | "connectionId">,
  input: { readonly ticket: string },
) =>
  Effect.gen(function* () {
    if (deps.zeropsConnections === undefined) {
      return yield* new EnvironmentAuthorizationError({
        message: "zerops.grant.extend is only available inside a Zerops project.",
        requiredScope: AuthOrchestrationReadScope,
      });
    }
    const extended = yield* deps.zeropsConnections.extend(deps.connectionId, input.ticket);
    if (extended.kind === "unanswered") {
      return yield* new ZeropsGrantExtensionUnansweredError({
        message:
          "The ticket went unanswered. Present a fresh ticket while this connection remains open.",
      });
    }
    if (extended.kind === "refused") {
      return yield* new ZeropsGrantExtensionError({
        message: "The ticket does not extend this connection; reconnect with a new ticket.",
      });
    }
    return { grantSeconds: extended.grantSeconds };
  });

/** Registers the Zerops feed RPCs. Called once from `ws.ts`. */
export const registerZeropsRpc = (deps: RegisterZeropsRpcDeps): ZeropsRpcHandlers => {
  const {
    zeropsLifecycle,
    zeropsAgentAuth,
    zeropsAgentLogin,
    zeropsSignOut,
    zeropsLogins,
    zeropsBrowserStream,
    zeropsComputers,
    zeropsDataConsole,
    zeropsGitRemoteProbe,
    zeropsFrameCheck,
    zeropsMatePeers,
    subject,
    admit,
  } = deps;

  return {
    [WS_METHODS.zeropsStandUpRetry]: () => {
      // The record names its asker as HQ does, by Zerops user id; a session that carries none
      // (a non-Zerops session) has no setup of its own to start again.
      const person = zeropsUserIdOf(subject);
      return admit(
        WS_METHODS.zeropsStandUpRetry,
        person === undefined || deps.zeropsSetup === undefined
          ? Effect.succeed(false)
          : deps.zeropsSetup.retry(person),
      );
    },
    [WS_METHODS.zeropsAgentAuthCheck]: (input) =>
      admit(
        WS_METHODS.zeropsAgentAuthCheck,
        input.loginId === undefined
          ? zeropsAgentAuth.check(input.agentId, subject)
          : zeropsLogins.check(input.agentId, input.loginId, subject),
      ),
    [WS_METHODS.zeropsAgentLoginStart]: (input) =>
      admit(
        WS_METHODS.zeropsAgentLoginStart,
        zeropsAgentLogin.start(input.agentId, subject, input.loginId),
      ),
    [WS_METHODS.zeropsAgentLoginCancel]: (input) =>
      admit(
        WS_METHODS.zeropsAgentLoginCancel,
        zeropsAgentLogin.cancel(input.agentId, subject, input.loginId),
      ),
    // The code rides only into the login terminal: no span attribute or log
    // line here names it.
    [WS_METHODS.zeropsAgentLoginSubmitCode]: (input) =>
      admit(
        WS_METHODS.zeropsAgentLoginSubmitCode,
        zeropsAgentLogin.submitCode(input.agentId, input.code, subject, input.loginId),
      ),
    [WS_METHODS.zeropsAgentLoginSignOut]: (input) =>
      admit(
        WS_METHODS.zeropsAgentLoginSignOut,
        Effect.flatMap(
          zeropsSignOut.signOut(
            input.loginId === undefined ? { agentId: input.agentId } : { loginId: input.loginId },
            subject,
          ),
          ZeropsSignOutModule.signOutAnswer,
        ),
      ),
    // The API key rides only into the settings' secret store: no span
    // attribute or log line here names it.
    [WS_METHODS.zeropsLoginAdd]: (input) =>
      admit(WS_METHODS.zeropsLoginAdd, zeropsLogins.add(input, subject)),
    [WS_METHODS.zeropsLoginRemove]: (input) =>
      admit(WS_METHODS.zeropsLoginRemove, zeropsSignOut.remove(input.id, subject)),
    [WS_METHODS.subscribeZeropsLifecycle]: (input) =>
      Stream.unwrap(
        Effect.map(zeropsLifecycle.subscribe(input.threadId), ({ latest, changes }) =>
          Stream.concat(Stream.make(latest), changes),
        ),
      ),
    [WS_METHODS.subscribeZeropsMateCopies]: () =>
      Stream.unwrap(
        Effect.map(zeropsLifecycle.subscribeCopies, ({ latest, changes }) =>
          Stream.concat(Stream.make(latest), changes),
        ),
      ),
    [WS_METHODS.subscribeZeropsAgentAuth]: (_input) => zeropsAgentLogin.authFeed,
    // A server with no setup of its own (outside Zerops) has no verdict to say.
    [WS_METHODS.subscribeZeropsStandUpVerdict]: (_input) =>
      deps.zeropsSetup === undefined
        ? Stream.make({ verdict: null })
        : deps.zeropsSetup.verdictChanges,
    [WS_METHODS.subscribeZeropsBrowserStream]: (input) =>
      Stream.unwrap(zeropsBrowserStream.subscribe).pipe(
        Stream.filter((event) => input.callFrames === true || event.type !== "call-result"),
      ),
    [WS_METHODS.subscribeZeropsComputers]: (input) =>
      Stream.unwrap(zeropsComputers.subscribe(input)),
    [WS_METHODS.zeropsComputerAct]: (input) =>
      admit(WS_METHODS.zeropsComputerAct, zeropsComputers.act(input)),
    [WS_METHODS.zeropsComputerPicture]: (input) => zeropsComputers.picture(input),
    [WS_METHODS.zeropsMateUpdate]: (input) =>
      admit(WS_METHODS.zeropsMateUpdate, runZeropsMateUpdate(deps, input)),
    [WS_METHODS.zeropsMateCheckUpdate]: (_input) => runZeropsMateCheckUpdate(deps),
    [WS_METHODS.zeropsExtendGrant]: (input) => runZeropsExtendGrant(deps, input),
    [WS_METHODS.zeropsDataConsoleCall]: (input) => zeropsDataConsole.call(input),
    [WS_METHODS.zeropsGitProbeRemote]: (input) => zeropsGitRemoteProbe.probe(input),
    [WS_METHODS.zeropsFrameCheck]: (input) => zeropsFrameCheck.check(input),
    [WS_METHODS.zeropsMatePeers]: (_input) => zeropsMatePeers.peers,
    [WS_METHODS.subscribeZeropsDataConsole]: (_input) => Stream.unwrap(zeropsDataConsole.subscribe),
  } satisfies ZeropsRpcHandlers;
};
