/**
 * ZeropsTurnAdmission — decides whose login a run or a crew press may spend
 * (D6), through {@link ZeropsTurnAdmission.admitRun} and
 * {@link ZeropsTurnAdmission.admitOperator}.
 *
 * A turn starts only on an agent that is signed in on this project, and only
 * for the person who signed it in. A login beyond the defaults
 * (`ZeropsLogins`) is gated on its own state and its own signer — never its
 * agent's (D6 per login, PRD §2.3). Any other instance is gated as its
 * driver's default login. An agent Mate never signs anybody in to, and an
 * agent authorized by a token rather than by a personal login, are both
 * unaffected — a token belongs to the project.
 *
 * The record is what this server saw: the person whose session started the
 * sign-in that succeeded here, kept beside the logins' homes
 * (`zeropsSignIns`). A personal credential without a recorded signer counts as signed out. Whoever
 * enters the container through Zerops can rewrite the record, and can copy the login's credential
 * as well (`ZeropsProjectSigners`).
 *
 * A press on the crew that runs or changes it without starting a turn at once
 * — a task queued, a run resumed, a job changed — is judged by
 * {@link ZeropsTurnAdmission.admitOperator} on every login it reaches: whose
 * the login is, even while its credential fails. A login held by somebody else
 * refuses it in the words its turn would be refused in. A login nobody holds
 * can be signed in by whoever has the project's permission.
 *
 * A run asked for while the Mate holds only the key HQ handed it waits for the container's own: its
 * agent starts zcp, which reads the key once, from the env store.
 *
 * @module ZeropsTurnAdmission
 */
import {
  agentIdForDriverKind,
  agentIdForProviderInstance,
  type AgentAdmissionRefusal,
  defaultInstanceIdForAgent,
  type Principal,
  recordedPersonId,
  type RunTrigger,
  SessionSubject,
  startsForPerson,
  type ZeropsAgentId,
  type ZeropsLoginState,
  ZeropsUserId,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import { classifyZeropsAgentAuth } from "@t3tools/shared/zeropsAgentAuth";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerConfig from "../config.ts";
import { ProviderInstances } from "../spi/providerInstances.ts";
import {
  type AdmissionFacts,
  type AdmissionTarget,
  type AdmissionVerdict,
  admissionRefusalOf,
  admissionVerdict,
  asksStanding,
  loginRefusalMessage,
  type MessageAnswer,
  signInInProgress,
  turnRefusalMessage,
} from "./admission/admissionVerdict.ts";
import {
  changeNoticeOf,
  makeNoticeChangeRead,
  noticeDelivery,
} from "./admission/conflictNotice.ts";
import * as ZeropsAgentAuth from "./ZeropsAgentAuth.ts";
import { ZeropsAgentLogin } from "./ZeropsAgentLogin.ts";
import { ZeropsAutomation } from "./ZeropsAutomation.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { ZeropsLogins } from "./ZeropsLogins.ts";
import { untilNotOnlyHanded, ZeropsMateKey } from "./ZeropsMateKey.ts";
import { ZeropsProjectSigners } from "./ZeropsProjectSigners.ts";
import { ZeropsSignerStanding } from "./ZeropsSignerStanding.ts";
import { takenMessageOf } from "./work/WorkOwner.ts";

/**
 * Whom a turn is for.
 *
 * - `session`: a person's authenticated session, dispatching now; `subject`
 *   is the session's subject as the auth layer holds it.
 * - `crew`: a turn the crew dispatches later on a person's behalf;
 *   `startedBy` is that person's Zerops user id.
 * - `standup`: the stand-up this server starts for the person who asked for
 *   it (`ZeropsSetup`), `startedBy` theirs — no session of theirs sends it.
 *
 * - `task`: a task from outside an automated Mate took (`ZeropsTasks`), by
 *   HQ's id: it runs for nobody, on the organization's key only.
 * - `mate`: a message another Mate sent or a notice from HQ
 *   (`ZeropsMateMessages`), by HQ's id. `ownerUserId` is the owner HQ named
 *   when the Mate took it. A personal sign-in must belong to that owner; which
 *   message runs on which sign-in is `admissionVerdict`'s table.
 *
 * `crew` and `mate` have no session HQ would end: on a login their person signed,
 * a run starts only while HQ says that person may still run turns here (X3); on a
 * login nobody signed it runs while its project exists. `standup` asks HQ
 * nothing: adding the Mate is its person's own act, moments before, and adding
 * a Mate sets it up with no condition of its own.
 */
export type TurnPrincipal =
  | { readonly kind: "session"; readonly subject: SessionSubject }
  | { readonly kind: "crew"; readonly startedBy: ZeropsUserId }
  | { readonly kind: "standup"; readonly startedBy: ZeropsUserId }
  | { readonly kind: "task"; readonly taskId: string }
  | { readonly kind: "mate"; readonly messageId: string; readonly ownerUserId: ZeropsUserId };

/**
 * A person at the keyboard is their session; a crew wake is crew's, a task's run the task's, a
 * Mate's message's run that message's, for the owner HQ named as it was taken; every other wake a
 * stand-up's kind, for the person it continues. The engine is never a run's principal: none.
 */
export const turnPrincipalOf = (
  principal: Principal,
  trigger: RunTrigger,
): TurnPrincipal | null => {
  switch (principal.kind) {
    case "person":
      if (startsForPerson(trigger)) {
        return { kind: "session", subject: SessionSubject.make(principal.subject) };
      }
      return { kind: "standup", startedBy: recordedPersonId(principal.subject) };
    case "crew":
      return { kind: "crew", startedBy: recordedPersonId(principal.startedBy) };
    case "standup":
      return { kind: "standup", startedBy: recordedPersonId(principal.startedBy) };
    case "task":
      return { kind: "task", taskId: principal.taskId };
    case "mate":
      return {
        kind: "mate",
        messageId: principal.messageId,
        ownerUserId: ZeropsUserId.make(principal.ownerUserId),
      };
    default:
      return null;
  }
};

/** Admission's refusal: the sentence its person reads, the login it is about, and whether the door could not say now. */
export class TurnRefused extends Data.TaggedError("TurnRefused")<{
  readonly message: string;
  readonly agentAdmission?: AgentAdmissionRefusal | undefined;
  /** The door could not say now rather than gave a verdict: the engine asks such a run again (`RunRefused.undetermined`). */
  readonly undetermined?: true;
  readonly forNow?: true;
  /** What admission answers the refused message (principal `mate`). */
  readonly answer?: MessageAnswer;
}> {}

/** The Zerops user a principal stands for, or `undefined` when it names none. */
export function principalUserId(principal: TurnPrincipal): ZeropsUserId | undefined {
  switch (principal.kind) {
    case "task":
      return undefined;
    case "mate":
      return principal.ownerUserId;
    case "session":
      return zeropsUserIdOf(principal.subject);
    default:
      return principal.startedBy;
  }
}

/**
 * Whether a login beyond the defaults holds a credential here, by its state —
 * the client reads the same off it (`mateLoginAsAgentRow`): signed in, being
 * checked, or signed in and no longer working all hold one.
 */
const LOGIN_HOLDS_CREDENTIAL: Readonly<Record<ZeropsLoginState, boolean>> = {
  authorized: true,
  registering: true,
  "needs-reauth": true,
  reconnect: false,
  "not-authorized": false,
};

const HQ_HOLDS_CHANGE = "HQ does not ask this of the Mate now; its notice waits for HQ's word.";

export class ZeropsTurnAdmission extends Context.Service<
  ZeropsTurnAdmission,
  {
    /**
     * Fails with admission's refusal when `principal` may not operate one of
     * `instanceIds` (D6): a personal login held here whose recorded signer is
     * somebody else, or nobody. A login no credential holds, a token's and a
     * driver Mate signs nobody in to are nobody's, and pass.
     */
    /**
     * Fails with the refusal when `principal` may not start a run on
     * `instanceId` (D6): the Mate engine's admission, which names its instance. A run that
     * `opens` HQ's notice of a change starts only while HQ still asks it of this Mate.
     *
     * Crew turns and new Mate messages ask HQ for standing unless the caller supplies it.
     * An automatic retry of a Board brief always asks HQ.
     *
     * Answers whose login the run spends (`WhoseLogin` of `engine/ports.ts`), as `keepsLogin` does.
     */
    readonly admitRun: (input: {
      readonly briefLogin?: string;
      readonly instanceId: string;
      readonly principal: TurnPrincipal;
      readonly opens?: boolean;
      readonly standing?: (userId: ZeropsUserId) => Effect.Effect<AdmissionFacts["standing"]>;
    }) => Effect.Effect<string | undefined, TurnRefused>;
    /**
     * Fails with the refusal when the login of `instanceId` holds a credential `principal`, admitted
     * on it, did not sign: somebody else's sign-in, or one nobody is recorded for, landed since. A
     * login that holds none passes as `none`, and fails as its agent starts. It waits for no sign-in
     * and asks HQ nothing.
     */
    readonly keepsLogin: (input: {
      readonly instanceId: string;
      readonly principal: TurnPrincipal;
    }) => Effect.Effect<string | undefined, TurnRefused>;
    readonly admitOperator: (input: {
      readonly instanceIds: ReadonlyArray<string>;
      readonly principal: TurnPrincipal;
    }) => Effect.Effect<void, TurnRefused>;
  }
>()("t3/zerops/ZeropsTurnAdmission") {}

/** The instance a run on `instanceId` starts: the agent-auth spelling names the agent's default one. */
const runInstanceOf = (agentId: ZeropsAgentId, instanceId: string | undefined): string =>
  instanceId === undefined || instanceId === agentId
    ? defaultInstanceIdForAgent(agentId)
    : instanceId;

export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const agentAuth = yield* ZeropsAgentAuth.ZeropsAgentAuth;
  const projectSigners = yield* ZeropsProjectSigners;
  const signerStanding = yield* ZeropsSignerStanding;
  // The server-driven logins, as this server holds them: the agent-auth feed's rows carry none
  // (only the clients' stream is joined with them), and the gate waits on a login just made.
  const agentLogins = yield* ZeropsAgentLogin;
  const providerInstances = yield* ProviderInstances;
  const zeropsLogins = yield* ZeropsLogins;
  const sql = yield* SqlClient.SqlClient;
  const automation = yield* ZeropsAutomation;
  const mateKey = yield* ZeropsMateKey;
  const readNoticeChange = yield* makeNoticeChangeRead;

  /**
   * The agent an instance runs, by its driver — a second instance of a driver
   * is the same agent CLI on somebody's login. The instance id resolves when
   * no configured instance carries it: the agent-auth spelling
   * (`claude-code`) arrives on real threads too.
   */
  const agentIdOf = (instanceId: string | undefined) =>
    instanceId === undefined
      ? Effect.succeed(undefined)
      : providerInstances
          .driverKindOf(instanceId)
          .pipe(
            Effect.map(
              (driver) => agentIdForDriverKind(driver) ?? agentIdForProviderInstance(instanceId),
            ),
          );

  const targetOf = Effect.fnUntraced(function* (
    instanceId: string | undefined,
    principal: TurnPrincipal,
  ): Effect.fn.Return<AdmissionTarget> {
    const person = principalUserId(principal);
    const login = instanceId === undefined ? undefined : yield* zeropsLogins.resolve(instanceId);
    if (login !== undefined) {
      const row = (yield* zeropsLogins.latest).find((entry) => entry.id === login.id);
      const signIn = (yield* agentLogins.latest)[login.id];
      const refusal = yield* projectSigners.loginRefusal({
        key: login.id,
        // A login beyond the defaults needs its own signed-in row. A missing row refuses the turn.
        state: row?.state ?? "not-authorized",
        token: false,
        person,
        login: signIn,
        currentLogin: {
          latest: agentLogins.latest.pipe(Effect.map((logins) => logins[login.id])),
          changes: agentLogins.changes,
        },
      });
      return {
        kind: "login",
        login,
        refusal,
        signingIn: signInInProgress(row, signIn, person),
      };
    }

    const agentId = yield* agentIdOf(instanceId);
    if (agentId === undefined) {
      if (instanceId === undefined) return { kind: "none" };
      const live = yield* providerInstances.agentOf(instanceId);
      if (live !== undefined) return { kind: "none", listed: true, driver: live.driver };
      // The registry lists every configured instance before anyone reads it.
      return {
        kind: "none",
        listed: (yield* providerInstances.driverKindOf(instanceId)) !== undefined,
      };
    }
    const agent = yield* agentAuth.rowOn(agentId, runInstanceOf(agentId, instanceId));
    if (agent === undefined) return { kind: "unlisted-agent" };
    const signIn = (yield* agentLogins.latest)[agentId];
    const refusal = yield* projectSigners.turnRefusal({
      agentId,
      agent,
      person,
      login: signIn,
      currentLogin: {
        latest: agentLogins.latest.pipe(Effect.map((logins) => logins[agentId])),
        changes: agentLogins.changes,
      },
    });
    return {
      kind: "agent",
      agentId,
      token: agent.flagToken,
      refusal,
      signingIn: signInInProgress(
        { state: classifyZeropsAgentAuth(agent).kind, registration: agent.registration },
        signIn,
        person,
      ),
    };
  });

  const refuse = (message: string) => new TurnRefused({ message });

  const refusedOf = (verdict: Exclude<AdmissionVerdict, { readonly _tag: "Admit" }>) => {
    const answer = verdict.answer === undefined ? {} : { answer: verdict.answer };
    if (verdict._tag === "Undetermined") {
      return new TurnRefused({ message: verdict.message, undetermined: true, ...answer });
    }
    return new TurnRefused({
      message: verdict.message,
      ...answer,
      ...(verdict.agentAdmission ? { agentAdmission: verdict.agentAdmission } : {}),
      ...(verdict.forNow ? { forNow: true } : {}),
    });
  };

  const admitRun: ZeropsTurnAdmission["Service"]["admitRun"] = Effect.fnUntraced(function* ({
    instanceId,
    principal,
    opens,
    briefLogin,
    standing: standingFrom = principal.kind === "crew" || opens === true
      ? signerStanding.standing
      : () => Effect.succeed("unasked" as const),
  }) {
    if (!isZeropsEnvironment(config)) return undefined;
    yield* untilNotOnlyHanded(mateKey);
    const target = yield* targetOf(instanceId, principal);
    const taker = briefLogin === undefined ? undefined : principalUserId(principal);
    const standing =
      taker !== undefined
        ? yield* signerStanding.current(taker)
        : asksStanding(principal, target)
          ? yield* standingFrom(
              principal.kind === "crew" ? principal.startedBy : principal.ownerUserId,
            )
          : undefined;
    const organizationKeyOnly = principal.kind === "task" || (yield* automation.automated);
    // The message a Mate's run works, as the work owner holds it; unreadable, the door cannot say now.
    const mateMessage =
      principal.kind === "mate"
        ? yield* takenMessageOf(principal.messageId).pipe(
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.mapError(
              () =>
                new TurnRefused({
                  message: "The Mate's message could not be read; asked again.",
                  undetermined: true,
                }),
            ),
          )
        : undefined;
    const verdict = admissionVerdict({
      ...(briefLogin === undefined ? {} : { briefLogin }),
      principal,
      target,
      standing,
      organizationKeyOnly,
      mateMessage,
    });
    if (verdict._tag !== "Admit") return yield* refusedOf(verdict);
    // Admitted on a personal login is admitted as its signer.
    const whose =
      target.kind === "agent" && target.token
        ? "token"
        : target.kind === "agent" || target.kind === "login"
          ? principalUserId(principal)
          : undefined;
    const notice = opens === true ? changeNoticeOf(mateMessage) : undefined;
    if (mateMessage === undefined || notice === undefined) return whose;
    // Queued behind other work: HQ may have moved the change on since it let the notice in.
    if (noticeDelivery(mateMessage, yield* readNoticeChange(notice), undefined) !== "run")
      return yield* new TurnRefused({ message: HQ_HOLDS_CHANGE, forNow: true });
    return whose;
  });

  /**
   * Whose login `instanceId` is, judged as if it were signed in — a login
   * that holds a credential goes on to its token and its signer, exactly as a
   * turn on it would; one that holds none is nobody's. Resolved as a turn
   * resolves it: a login beyond the defaults by its own row, any other
   * instance by its driver's agent. Answers whose it is, and the refusal with
   * its words; nothing where the instance has no login.
   */
  const heldRefusal = Effect.fnUntraced(function* (instanceId: string, principal: TurnPrincipal) {
    const person = principalUserId(principal);
    const login = yield* zeropsLogins.resolve(instanceId);
    if (login !== undefined) {
      const row = (yield* zeropsLogins.latest).find((entry) => entry.id === login.id);
      const held = LOGIN_HOLDS_CREDENTIAL[row?.state ?? "not-authorized"];
      const refusal = yield* projectSigners.loginRefusal({
        key: login.id,
        state: held ? "authorized" : "not-authorized",
        token: false,
        person,
      });
      return {
        whose: held ? person : "none",
        held,
        ...(refusal === undefined
          ? {}
          : { refused: { id: login.id, refusal, message: loginRefusalMessage(login, refusal) } }),
      };
    }
    const agentId = yield* agentIdOf(instanceId);
    if (agentId === undefined) return undefined;
    const agent = yield* agentAuth.rowOn(agentId, runInstanceOf(agentId, instanceId));
    if (agent === undefined) return undefined;
    const refusal = yield* projectSigners.loginRefusal({
      key: agentId,
      state: agent.credPresent ? "authorized" : "not-authorized",
      token: agent.flagToken,
      person,
    });
    return {
      whose: agent.flagToken ? "token" : agent.credPresent ? person : "none",
      held: agent.credPresent,
      ...(refusal === undefined
        ? {}
        : { refused: { id: agentId, refusal, message: turnRefusalMessage(agentId, refusal) } }),
    };
  });

  const keepsLogin: ZeropsTurnAdmission["Service"]["keepsLogin"] = Effect.fnUntraced(function* ({
    instanceId,
    principal,
  }) {
    if (!isZeropsEnvironment(config)) return undefined;
    const found = yield* heldRefusal(instanceId, principal);
    if (found?.refused === undefined || !found.held) return found?.whose;
    const { id, refusal, message } = found.refused;
    return yield* new TurnRefused({ message, agentAdmission: admissionRefusalOf(id, refusal) });
  });

  const admitOperator: ZeropsTurnAdmission["Service"]["admitOperator"] = Effect.fnUntraced(
    function* ({ instanceIds, principal }) {
      if (!isZeropsEnvironment(config)) return;
      for (const instanceId of instanceIds) {
        const found = yield* heldRefusal(instanceId, principal);
        const refused = found?.refused;
        if (refused?.refusal.kind === "someone-else") return yield* refuse(refused.message);
      }
    },
  );

  return ZeropsTurnAdmission.of({ admitRun, keepsLogin, admitOperator });
});

export const layer = Layer.effect(ZeropsTurnAdmission, make);
