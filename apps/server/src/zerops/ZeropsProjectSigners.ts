/**
 * ZeropsProjectSigners — whose login a turn would spend, and the gate that asks.
 *
 * ## Whose a login is
 *
 * An agent CLI's credential is a *personal* one: under the vendors' consumer
 * terms a subscription login is yours to use on your own machines and nobody
 * else's. A Zerops project has members, though, and everyone who can open this
 * Mate reaches the same agent — so the product has to know whose identity a
 * turn is about to spend, and refuse the ones that are not theirs (D6).
 *
 * The record is what this server saw: the person whose door session started
 * the sign-in that succeeded here (`ZeropsAgentLogin`), kept in the server's
 * state directory (`zeropsSignIns`) — how it outlives a restart. No project
 * member writes it by API, and neither does the app. Forging it needs access to
 * this container, which already holds the login's credential.
 *
 * Said out loud, because it matters: this is a guardrail, not a lock. Everyone
 * who can open a Mate can also write in it and open a terminal as the agent's
 * user, so any of them could copy the credential file. What D6 buys is that an
 * org owner or admin does not run a colleague's agent by habit or by accident,
 * and that there is a record of who signed it in. It does not claim to stop
 * theft.
 *
 * ## Who may still use it
 *
 * Whether a person who signed a login here may still run turns on it is not this record's: HQ
 * answers it as that person (`ZeropsSignerStanding`), for a turn no session of theirs stands
 * behind on that login (X3) and for offboarding, which signs every login of a person it hears has
 * lost the project out (`ZeropsOffboarding`, X4). HQ answers only for the signers it records: a
 * turn on a login nobody signed (a project token, an agent with no sign-in) asks nobody and runs
 * while its project exists.
 *
 * @module ZeropsProjectSigners
 */
import type {
  ZeropsAgentAuth,
  ZeropsAgentId,
  ZeropsAgentLoginState,
  ZeropsLoginState,
  ZeropsUserId,
} from "@t3tools/contracts";
import {
  loginTurnRefusal,
  classifyZeropsAgentAuth,
  type TurnRefusal,
  type ZeropsAgentAuthFields,
} from "@t3tools/shared/zeropsAgentAuth";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { subscribeChanges } from "./zeropsChanges.ts";
import { ZeropsSignIns, type SignInRecords } from "./zeropsSignIns.ts";

/**
 * Signer key → the Zerops user id of whoever this server saw sign that login
 * in. The keys are the agent ids for the default logins and the login's
 * own id for every other one (`zeropsLoginIds.ts`).
 */
export type ProjectSigners = Readonly<Record<string, ZeropsUserId>>;

/** The signers out of the sign-ins this server kept. */
const signersOf = (records: SignInRecords): ProjectSigners =>
  Object.fromEntries(Object.entries(records).map(([key, record]) => [key, record.by]));

/**
 * How long a turn waits on a code being checked whose outcome decides it: a success makes the
 * login its person's, a failure leaves it the signer's before. The CLI writes the credential
 * before the walker sees the success, so a turn admitted meanwhile could run on the new person's
 * credential — or refuse that very person a second before their sign-in lands (live runs,
 * 2026-09-30 and 2026-10-01).
 */
export const SIGN_IN_CHECK_WAIT = Duration.seconds(30);

/** A login as it stands now, and when it may have changed (`ZeropsAgentLogin`'s pair). */
export interface CurrentLogin {
  readonly latest: Effect.Effect<ZeropsAgentLoginState | undefined>;
  readonly changes: Stream.Stream<unknown>;
}

export class ZeropsProjectSigners extends Context.Service<
  ZeropsProjectSigners,
  {
    /** Whose each login is, by this server's sign-ins (`zeropsSignIns`). */
    readonly signers: Effect.Effect<ProjectSigners>;
    /** Fires after each sign-in record is written or cleared: `signers` may have moved. */
    readonly changes: Stream.Stream<void>;
    /**
     * {@link turnRefusal} for this session on `agentId`, against who this server saw sign it in;
     * a login with no signer is nobody's. While a code is being checked on it whose outcome
     * decides this turn, the turn waits up to {@link SIGN_IN_CHECK_WAIT} for the check to settle,
     * then goes by the sign-in it left.
     */
    readonly turnRefusal: (input: {
      readonly agentId: ZeropsAgentId;
      readonly agent: ZeropsAgentAuthFields & Pick<ZeropsAgentAuth, "flagToken">;
      /** The person the turn is for (`principalUserId`). */
      readonly person: ZeropsUserId | undefined;
      /** The agent's server-driven login as this server holds it (`ZeropsAgentLogin`). */
      readonly login?: ZeropsAgentLoginState | undefined;
      /** That login as it stands now, read again at each change while the turn waits on it. */
      readonly currentLogin?: CurrentLogin | undefined;
    }) => Effect.Effect<TurnRefusal | undefined>;
    /** {@link loginTurnRefusal} for this session on the login keyed `key`, as `turnRefusal`. */
    readonly loginRefusal: (input: {
      readonly key: string;
      readonly state: ZeropsLoginState;
      readonly token: boolean;
      /** The person the turn is for (`principalUserId`). */
      readonly person: ZeropsUserId | undefined;
      /** That login's server-driven sign-in as this server holds it (`ZeropsAgentLogin`). */
      readonly login?: ZeropsAgentLoginState | undefined;
      /** That login as it stands now, read again at each change while the turn waits on it. */
      readonly currentLogin?: CurrentLogin | undefined;
    }) => Effect.Effect<TurnRefusal | undefined>;
  }
>()("t3/zerops/ZeropsProjectSigners") {}

export const make = Effect.gen(function* () {
  const signIns = yield* ZeropsSignIns;

  const signers: ZeropsProjectSigners["Service"]["signers"] = signIns.load.pipe(
    Effect.map(signersOf),
  );

  /**
   * `base` against the signer of `key`, with the sign-in this server walks for that login. A
   * code being checked decides the turn when its person's success would change the answer — it
   * is this person's own sign-in over somebody else's, or somebody else's over this person's:
   * the turn waits for the check to settle, re-reading the login and the signer at each change of
   * either, up to {@link SIGN_IN_CHECK_WAIT}. A check still deciding then refuses. A login at
   * its menu, its page or its code prompt has written nothing, and holds no turn.
   */
  const gateSignedIn = (
    key: string,
    input: {
      readonly state: ZeropsLoginState;
      readonly token: boolean;
      /** The person the turn is for (`principalUserId`). */
      readonly person: ZeropsUserId | undefined;
      readonly login: ZeropsAgentLoginState | undefined;
      readonly currentLogin?: CurrentLogin | undefined;
    },
  ) =>
    Effect.gen(function* () {
      const person =
        input.person !== undefined && input.person.length > 0 ? input.person : undefined;
      const decides = (
        login: ZeropsAgentLoginState | undefined,
        signer: ZeropsUserId | undefined,
      ) =>
        !input.token &&
        person !== undefined &&
        login?.phase === "verifying-code" &&
        (login.startedBy === person) !== (signer === person);
      const { state, token } = input;
      const signedIn = state === "authorized" || state === "registering";
      const base = (signer: ZeropsUserId | undefined) =>
        loginTurnRefusal({ state, token, signer, person });
      let login = input.login;
      let signer = (yield* signers)[key];
      const refusal: TurnRefusal | undefined = base(signer);
      if (!signedIn || !decides(login, signer)) return refusal;
      const look = Effect.gen(function* () {
        if (input.currentLogin !== undefined) login = yield* input.currentLogin.latest;
        signer = (yield* signers)[key];
      });
      yield* Effect.scoped(
        Effect.gen(function* () {
          // Subscribed before the look, so no change after it goes unheard.
          const moved = yield* subscribeChanges([
            signIns.changes,
            ...(input.currentLogin === undefined ? [] : [input.currentLogin.changes]),
          ]);
          yield* look;
          while (decides(login, signer)) yield* moved.pipe(Effect.andThen(look));
        }),
      ).pipe(Effect.timeoutOrElse({ duration: SIGN_IN_CHECK_WAIT, orElse: () => Effect.void }));
      return decides(login, signer)
        ? (base(signer) ?? { kind: "someone-else" as const })
        : base(signer);
    });

  const gateTurn: ZeropsProjectSigners["Service"]["turnRefusal"] = ({
    agentId,
    agent,
    person,
    login,
    currentLogin,
  }) =>
    gateSignedIn(agentId, {
      state: classifyZeropsAgentAuth(agent).kind,
      token: agent.flagToken,
      person,
      login,
      currentLogin,
    });

  const gateLogin: ZeropsProjectSigners["Service"]["loginRefusal"] = ({
    key,
    state,
    token,
    person,
    login,
    currentLogin,
  }) =>
    gateSignedIn(key, {
      state,
      token,
      person,
      login,
      currentLogin,
    });

  return ZeropsProjectSigners.of({
    signers,
    changes: signIns.changes,
    turnRefusal: gateTurn,
    loginRefusal: gateLogin,
  });
});

export const layer = Layer.effect(ZeropsProjectSigners, make);
