/**
 * The Zerops account session (DESIGN §4.1): one pure machine,
 * `transitionZeropsSession(state, event, ctx) → { state, effects }`, and the
 * driver that runs its effects over a tab's ports.
 *
 * - Zerops' session host names who is signed in. A tab opens that person's
 *   account on the host's answer. The tab's own `user/info` reads the
 *   person's record for its screens: it opens nothing, and one Zerops does
 *   not answer closes nothing. Until it answers, the tab draws the person as
 *   this browser keeps them (`zeropsSessionDrawn`). Only a session Zerops
 *   refuses, or answers for another person than the host named, signs the
 *   tab out.
 * - The owner record `{userId, loginGeneration}` sits beside the session key.
 *   A tab's own sign-in writes it with a new generation; a tab whose read of
 *   the person Zerops answered creates it once, under the refresh lock, only while it is
 *   missing. A refresh never changes it.
 * - A session another tab stores is adopted only after a probe with that
 *   session names this tab's principal and the owner record still carries
 *   this tab's generation (or none, for a session an older build stored).
 *   Anything else closes the account before the new session renders a frame.
 * - A session host that does not answer has not said that nobody is signed in: the tab waits in
 *   `host-silent`, ends no kept session, and asks again until the host answers.
 * - Every wait has an exit: an unreachable platform leaves `unavailable` and
 *   `adopting` on the retry ladder, on `online`, on a visible wake and on the
 *   person's Verify again. Only Zerops' own `notAuthorized` or a spent refresh token asks them to
 *   sign in.
 *
 * UI-free and platform-free: storage, locks, timers and the network are ports.
 */
import type { ZeropsUser } from "../api/account.ts";
import type { ZeropsPrincipalVerdict } from "../data/zeropsSession.ts";
import {
  INITIAL_BACKOFF,
  backoffOn,
  scheduleRetry,
  type Backoff,
  type RetryTrigger,
} from "../knowledge/retryPolicy.ts";
import type { ZeropsSession } from "../session.ts";

/** A session as Zerops' session host hands it over: it names its person. */
export type ZeropsHostSession = ZeropsSession & { readonly userId: string };

export const ZEROPS_SESSION_OWNER_STORAGE_KEY = "zerops-mate.zerops-session-owner.v1";

/** The Web Lock every owner-record creation runs under (DESIGN §6.7). */
export const ZEROPS_REFRESH_LOCK = "mate:zerops-refresh";

/** The login a stored session belongs to: the cross-tab epoch. */
export interface ZeropsSessionOwner {
  readonly userId: string;
  readonly loginGeneration: string;
}

export function parseZeropsSessionOwner(raw: string | null): ZeropsSessionOwner | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const { userId, loginGeneration } = parsed as Partial<ZeropsSessionOwner>;
    if (typeof userId !== "string" || !userId) return null;
    if (typeof loginGeneration !== "string" || !loginGeneration) return null;
    return { userId, loginGeneration };
  } catch {
    return null;
  }
}

/** The held token of an open account: current, or a stored one being verified. */
export type ZeropsTokenState =
  | { readonly status: "current" }
  | {
      readonly status: "adopting";
      readonly next: ZeropsHostSession;
      readonly backoff: Backoff;
      /** When the next probe is due after one failed; `null` while one is in flight. */
      readonly retryAt: number | null;
    };

export type ZeropsSessionState =
  | { readonly status: "booting" }
  /** The session host gave no answer: who is signed in is not known. */
  | {
      readonly status: "host-silent";
      readonly backoff: Backoff;
      /** When the host is asked again; `null` while an ask is out. */
      readonly retryAt: number | null;
    }
  | { readonly status: "signed-out" }
  /** This tab's own sign-in waits for its second factor. */
  | { readonly status: "second-factor" }
  | {
      readonly status: "verifying";
      readonly session: ZeropsHostSession;
      readonly backoff: Backoff;
      /** A timed, online or visible retry of a failed check: the failure stays shown meanwhile. */
      readonly retry?: true;
    }
  | {
      readonly status: "unavailable";
      readonly session: ZeropsHostSession;
      readonly backoff: Backoff;
      readonly retryAt: number;
    }
  | {
      readonly status: "signed-in";
      readonly user: ZeropsUser;
      /** `null` until the owner record gives this tab one. */
      readonly generation: string | null;
      readonly token: ZeropsTokenState;
    };

/** What sends a waiting session back to work. */
export type ZeropsSessionWake = "tick" | "online" | "visible";

type ZeropsSessionEvent =
  | { readonly type: "LOADED"; readonly session: ZeropsHostSession | null }
  | { readonly type: "HOST_SILENT" }
  | {
      readonly type: "VERIFIED";
      readonly session: ZeropsHostSession;
      readonly verdict: ZeropsPrincipalVerdict;
    }
  | {
      readonly type: "PROBED";
      readonly session: ZeropsHostSession;
      readonly verdict: ZeropsPrincipalVerdict;
      /** The owner record as it stood when the probe answered. */
      readonly owner: ZeropsSessionOwner | null;
    }
  | { readonly type: "OWNER_CLAIMED"; readonly owner: ZeropsSessionOwner }
  | { readonly type: "OWNER_CHANGED"; readonly owner: ZeropsSessionOwner | null }
  /** Another tab wrote the session key; `held` when this tab's client already holds `next`. */
  | {
      readonly type: "STORAGE_CHANGED";
      readonly next: ZeropsHostSession | null;
      readonly held: boolean;
    }
  /** This tab's own sign-in, 2FA, hand-over or registration completed. */
  | { readonly type: "SIGNED_IN"; readonly user: ZeropsUser; readonly generation: string }
  | { readonly type: "SECOND_FACTOR_REQUIRED" }
  /** A fresh read of the same person, with its memberships. */
  | { readonly type: "USER_UPDATED"; readonly user: ZeropsUser }
  /**
   * This tab's client dropped its session: the person signed out, or the
   * platform refused it by its own code (`notAuthorized`, or a refused renewal).
   */
  | { readonly type: "SESSION_ENDED"; readonly cause: "signed-out" | "refused" }
  | { readonly type: "WAKE"; readonly trigger: ZeropsSessionWake }
  /** The person pressed Verify again: what a wake does, at once and from the first rung. */
  | { readonly type: "VERIFY_AGAIN" };

type ZeropsSessionEffect =
  /** Ask the session host again who is signed in. */
  | { readonly kind: "ask-host" }
  /** Hold `session` in the client and read `user/info` with it, refreshing on a 401. */
  | { readonly kind: "verify"; readonly session: ZeropsHostSession }
  /** One `user/info` with `session`, nothing else; its answer is never rendered. */
  | { readonly kind: "probe"; readonly session: ZeropsHostSession }
  /** Hold `session` in place of the current token, for the same login. */
  | { readonly kind: "adopt"; readonly session: ZeropsHostSession }
  /** The client drops the session another tab removed. */
  | { readonly kind: "forget-session" }
  | { readonly kind: "open-account"; readonly userId: string }
  | { readonly kind: "close-account" }
  /**
   * The session host named `principal` (`null`: nobody signed in, or a login the platform
   * refused): an owner record naming anyone else is a login that ended or changed while no tab was
   * open, and that login's kept HQ sessions end, at HQ and here.
   */
  | { readonly kind: "end-stale-owner"; readonly principal: string | null }
  /** Under the refresh lock: take the record for `userId`, or create it when missing. */
  | { readonly kind: "claim-owner"; readonly userId: string }
  | { readonly kind: "write-owner"; readonly owner: ZeropsSessionOwner }
  | { readonly kind: "schedule"; readonly at: number }
  | { readonly kind: "cancel-schedule" }
  /** The platform refused this tab's session: ask the person to sign in again. */
  | { readonly kind: "reauth" };

interface ZeropsSessionContext {
  readonly nowMs: number;
  readonly random: () => number;
}

interface ZeropsSessionTransition {
  readonly state: ZeropsSessionState;
  readonly effects: ReadonlyArray<ZeropsSessionEffect>;
}

const RETRY_TRIGGER: Record<ZeropsSessionWake | "verify-again", RetryTrigger> = {
  tick: "retry-at-reached",
  online: "online",
  visible: "visible-wake",
  "verify-again": "user-retry",
};

const stay = (state: ZeropsSessionState): ZeropsSessionTransition => ({ state, effects: [] });

/** A retry timer is armed while the state waits for one. */
function waitsForRetry(state: ZeropsSessionState): boolean {
  return (
    state.status === "unavailable" ||
    (state.status === "host-silent" && state.retryAt !== null) ||
    (state.status === "signed-in" &&
      state.token.status === "adopting" &&
      state.token.retryAt !== null)
  );
}

/** The effects that leave `state`: its retry timer and its open account. */
function leaving(
  state: ZeropsSessionState,
  options: { readonly closeAccount: boolean },
): ZeropsSessionEffect[] {
  return [
    ...(waitsForRetry(state) ? [{ kind: "cancel-schedule" } as const] : []),
    ...(options.closeAccount && accountOf(state) !== null
      ? [{ kind: "close-account" } as const]
      : []),
  ];
}

/** The person whose account `state` holds open: the one the session host named. */
function accountOf(state: ZeropsSessionState): string | null {
  switch (state.status) {
    case "verifying":
    case "unavailable":
      return state.session.userId;
    case "signed-in":
      return state.user.id;
    default:
      return null;
  }
}

/**
 * The person `state` draws: as Zerops answered the tab's read of them, or, until it answers, as
 * this browser keeps the person whose account is open (`kept`); nobody while no account is open.
 */
export function zeropsSessionDrawn(
  state: ZeropsSessionState,
  kept: ZeropsUser | null,
): ZeropsUser | null {
  if (state.status === "signed-in") return state.user;
  return kept !== null && kept.id === accountOf(state) ? kept : null;
}

/**
 * The session host named the person of `session`: their account opens, unless `from` holds it
 * open already, and the tab reads their record from Zerops.
 */
function open(from: ZeropsSessionState, session: ZeropsHostSession): ZeropsSessionTransition {
  const same = accountOf(from) === session.userId;
  return {
    state: { status: "verifying", session, backoff: INITIAL_BACKOFF },
    effects: [
      ...leaving(from, { closeAccount: !same }),
      ...(same
        ? []
        : [
            { kind: "end-stale-owner", principal: session.userId } as const,
            { kind: "open-account", userId: session.userId } as const,
          ]),
      { kind: "verify", session },
    ],
  };
}

/** The session host answered that nobody is signed in, before it named anyone to this tab. */
function nobody(from: ZeropsSessionState): ZeropsSessionTransition {
  return {
    state: { status: "signed-out" },
    effects: [
      ...leaving(from, { closeAccount: true }),
      { kind: "end-stale-owner", principal: null },
    ],
  };
}

function signedIn(user: ZeropsUser, generation: string | null): ZeropsSessionState {
  return { status: "signed-in", user, generation, token: { status: "current" } };
}

/** A retry that is due now, or the timer that waits for it. */
function onWake(
  retryAt: number,
  trigger: ZeropsSessionWake | "verify-again",
  ctx: ZeropsSessionContext,
): "now" | "later" {
  return trigger !== "tick" || ctx.nowMs >= retryAt ? "now" : "later";
}

function onStorageChanged(
  state: ZeropsSessionState,
  next: ZeropsHostSession | null,
  held: boolean,
): ZeropsSessionTransition {
  if (next === null) {
    switch (state.status) {
      case "booting":
      case "host-silent":
        return nobody(state);
      case "verifying":
      case "unavailable":
      case "signed-in":
        return {
          state: { status: "signed-out" },
          effects: [...leaving(state, { closeAccount: true }), { kind: "forget-session" }],
        };
      default:
        return stay(state);
    }
  }
  switch (state.status) {
    case "booting":
    case "host-silent":
    case "signed-out":
    case "second-factor":
      return open(state, next);
    case "unavailable":
      // The same stored session failing again is no news: its retry is already armed.
      return next.accessToken === state.session.accessToken ? stay(state) : open(state, next);
    case "verifying":
      return held || next.accessToken === state.session.accessToken
        ? stay(state)
        : open(state, next);
    case "signed-in":
      if (
        held ||
        (state.token.status === "adopting" && state.token.next.accessToken === next.accessToken)
      )
        return stay(state);
      return {
        state: {
          ...state,
          token: { status: "adopting", next, backoff: INITIAL_BACKOFF, retryAt: null },
        },
        effects: [...leaving(state, { closeAccount: false }), { kind: "probe", session: next }],
      };
  }
}

/**
 * A probed session belongs to the open account's login: the probe named this
 * tab's principal, and the owner record carries this tab's generation (or
 * none, for a session an older build stored).
 */
function isSameLogin(
  state: Extract<ZeropsSessionState, { status: "signed-in" }>,
  verdict: ZeropsPrincipalVerdict,
  owner: ZeropsSessionOwner | null,
): boolean {
  return (
    verdict.kind === "user" &&
    verdict.user.id === state.user.id &&
    (owner === null ||
      (owner.userId === state.user.id &&
        (state.generation === null || owner.loginGeneration === state.generation)))
  );
}

function onProbed(
  state: Extract<ZeropsSessionState, { status: "signed-in" }>,
  token: Extract<ZeropsTokenState, { status: "adopting" }>,
  verdict: ZeropsPrincipalVerdict,
  owner: ZeropsSessionOwner | null,
  ctx: ZeropsSessionContext,
): ZeropsSessionTransition {
  const cancel = leaving(state, { closeAccount: false });
  if (verdict.kind === "unavailable") {
    const { retryAtMs, backoff } = scheduleRetry(token.backoff, ctx.nowMs, ctx.random);
    const retryAt = Math.max(retryAtMs, ctx.nowMs + (verdict.retryAfterMs ?? 0));
    return {
      state: { ...state, token: { ...token, backoff, retryAt } },
      effects: [...cancel, { kind: "schedule", at: retryAt }],
    };
  }
  if (!isSameLogin(state, verdict, owner)) return open(state, token.next);
  return {
    state: signedIn(state.user, state.generation ?? owner?.loginGeneration ?? null),
    effects: [...cancel, { kind: "adopt", session: token.next }],
  };
}

function onOwnSignIn(
  state: ZeropsSessionState,
  user: ZeropsUser,
  generation: string,
): ZeropsSessionTransition {
  const sameAccount = accountOf(state) === user.id;
  const owner = { userId: user.id, loginGeneration: generation };
  return {
    state: signedIn(user, generation),
    effects: [
      ...leaving(state, { closeAccount: !sameAccount }),
      ...(sameAccount ? [] : [{ kind: "open-account", userId: user.id } as const]),
      { kind: "write-owner", owner },
    ],
  };
}

function onWakeEvent(
  state: ZeropsSessionState,
  trigger: ZeropsSessionWake | "verify-again",
  ctx: ZeropsSessionContext,
): ZeropsSessionTransition {
  // A background retry still in flight is no reason to wait: the person's check starts now, and
  // supersedes it (the driver delivers only the latest check's answer).
  if (state.status === "verifying" && state.retry === true && trigger === "verify-again")
    return {
      state: {
        status: "verifying",
        session: state.session,
        backoff: backoffOn(state.backoff, RETRY_TRIGGER[trigger]),
      },
      effects: [{ kind: "cancel-schedule" }, { kind: "verify", session: state.session }],
    };
  if (state.status === "host-silent") {
    const backoff = backoffOn(state.backoff, RETRY_TRIGGER[trigger]);
    // An ask that is out answers or gives up within seconds: a wake only starts the ladder over.
    if (state.retryAt === null) return stay({ ...state, backoff });
    if (onWake(state.retryAt, trigger, ctx) === "later")
      return { state, effects: [{ kind: "schedule", at: state.retryAt }] };
    return {
      state: { status: "host-silent", backoff, retryAt: null },
      effects: [
        ...(trigger === "tick" ? [] : [{ kind: "cancel-schedule" } as const]),
        { kind: "ask-host" },
      ],
    };
  }
  if (state.status === "unavailable") {
    if (onWake(state.retryAt, trigger, ctx) === "later")
      return { state, effects: [{ kind: "schedule", at: state.retryAt }] };
    const backoff = backoffOn(state.backoff, RETRY_TRIGGER[trigger]);
    return {
      state:
        trigger === "verify-again"
          ? { status: "verifying", session: state.session, backoff }
          : { status: "verifying", session: state.session, backoff, retry: true },
      effects: [
        ...(trigger === "tick" ? [] : [{ kind: "cancel-schedule" } as const]),
        { kind: "verify", session: state.session },
      ],
    };
  }
  if (
    state.status === "signed-in" &&
    state.token.status === "adopting" &&
    state.token.retryAt !== null
  ) {
    const { token } = state;
    if (onWake(token.retryAt!, trigger, ctx) === "later")
      return { state, effects: [{ kind: "schedule", at: token.retryAt! }] };
    return {
      state: {
        ...state,
        token: {
          ...token,
          backoff: backoffOn(token.backoff, RETRY_TRIGGER[trigger]),
          retryAt: null,
        },
      },
      effects: [
        ...(trigger === "tick" ? [] : [{ kind: "cancel-schedule" } as const]),
        { kind: "probe", session: token.next },
      ],
    };
  }
  return stay(state);
}

function transitionZeropsSession(
  state: ZeropsSessionState,
  event: ZeropsSessionEvent,
  ctx: ZeropsSessionContext,
): ZeropsSessionTransition {
  switch (event.type) {
    case "LOADED":
      if (state.status !== "booting" && state.status !== "host-silent") return stay(state);
      return event.session === null ? nobody(state) : open(state, event.session);
    case "HOST_SILENT": {
      if (state.status !== "booting" && state.status !== "host-silent") return stay(state);
      const from = state.status === "booting" ? INITIAL_BACKOFF : state.backoff;
      const { retryAtMs, backoff } = scheduleRetry(from, ctx.nowMs, ctx.random);
      return {
        state: { status: "host-silent", backoff, retryAt: retryAtMs },
        effects: [{ kind: "schedule", at: retryAtMs }],
      };
    }
    case "VERIFIED": {
      if (state.status !== "verifying" || state.session.accessToken !== event.session.accessToken)
        return stay(state);
      const { verdict } = event;
      // Zerops answered for the person the host named: the record is theirs.
      if (verdict.kind === "user" && verdict.user.id === state.session.userId)
        return {
          state: signedIn(verdict.user, null),
          effects: [{ kind: "claim-owner", userId: verdict.user.id }],
        };
      // Refused, or answered for another person: the session is not the one the host named.
      if (verdict.kind !== "unavailable")
        return {
          state: { status: "signed-out" },
          effects: [
            ...leaving(state, { closeAccount: true }),
            { kind: "end-stale-owner", principal: null },
            { kind: "reauth" },
          ],
        };
      // No answer decides nothing: the account stays open and the read is asked again.
      const { retryAtMs, backoff } = scheduleRetry(state.backoff, ctx.nowMs, ctx.random);
      // A Retry-After is a floor the ladder never undercuts.
      const retryAt = Math.max(retryAtMs, ctx.nowMs + (verdict.retryAfterMs ?? 0));
      return {
        state: { status: "unavailable", session: state.session, backoff, retryAt },
        effects: [{ kind: "schedule", at: retryAt }],
      };
    }
    case "PROBED":
      if (
        state.status !== "signed-in" ||
        state.token.status !== "adopting" ||
        state.token.next.accessToken !== event.session.accessToken
      )
        return stay(state);
      return onProbed(state, state.token, event.verdict, event.owner, ctx);
    case "OWNER_CLAIMED":
    case "OWNER_CHANGED": {
      // Only a tab that holds no generation yet takes one from the record.
      const { owner } = event;
      if (
        state.status !== "signed-in" ||
        state.generation !== null ||
        owner === null ||
        owner.userId !== state.user.id
      )
        return stay(state);
      return stay({ ...state, generation: owner.loginGeneration });
    }
    case "STORAGE_CHANGED":
      return onStorageChanged(state, event.next, event.held);
    case "SIGNED_IN":
      return onOwnSignIn(state, event.user, event.generation);
    case "SECOND_FACTOR_REQUIRED":
      return {
        state: { status: "second-factor" },
        effects: leaving(state, { closeAccount: true }),
      };
    case "USER_UPDATED":
      if (state.status !== "signed-in" || state.user.id !== event.user.id) return stay(state);
      return stay({ ...state, user: event.user });
    case "SESSION_ENDED":
      if (state.status === "signed-out") return stay(state);
      return {
        state: { status: "signed-out" },
        effects: [
          ...leaving(state, { closeAccount: true }),
          ...(event.cause === "refused" ? [{ kind: "reauth" } as const] : []),
        ],
      };
    case "WAKE":
      return onWakeEvent(state, event.trigger, ctx);
    case "VERIFY_AGAIN":
      return onWakeEvent(state, "verify-again", ctx);
  }
}

/** What the driver needs from a tab. */
interface ZeropsSessionPorts {
  /**
   * The session host's answer: the session of the person signed in, or `null` for nobody. It
   * rejects when the host gives none; an answer that comes later arrives as `STORAGE_CHANGED`.
   */
  readonly loadStored: () => Promise<ZeropsHostSession | null>;
  /** The `verify` effect; it answers a verdict and never rejects. */
  readonly verify: (session: ZeropsHostSession) => Promise<ZeropsPrincipalVerdict>;
  /** The `probe` effect; it answers a verdict and never rejects. */
  readonly probe: (session: ZeropsHostSession) => Promise<ZeropsPrincipalVerdict>;
  readonly adopt: (session: ZeropsHostSession) => void;
  readonly forgetSession: () => void;
  readonly openAccount: (userId: string) => void;
  readonly closeAccount: () => void;
  /** The `end-stale-owner` effect: `userId`'s kept HQ sessions end, at HQ and here. */
  readonly endKeptSessionsOf: (userId: string) => void;
  readonly owner: {
    readonly read: () => ZeropsSessionOwner | null;
    readonly write: (owner: ZeropsSessionOwner) => void;
  };
  /** Runs `work` holding `ZEROPS_REFRESH_LOCK`, shared by every tab of the origin. */
  readonly withRefreshLock: <T>(work: () => Promise<T>) => Promise<T>;
  readonly nowMs: () => number;
  readonly setTimer: (delayMs: number, fire: () => void) => () => void;
  readonly random: () => number;
  /**
   * The tab is visible and online. A retry that comes due otherwise sends nothing: the
   * `visible` or `online` wake that ends the wait retries at once.
   */
  readonly awake: () => boolean;
  readonly newGeneration: () => string;
  /** The `reauth` effect: the tab's way back to a fresh sign-in. */
  readonly reauth: () => void;
}

export interface ZeropsSessionDriver {
  readonly state: () => ZeropsSessionState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Asks the session host who is signed in. The returned stop drops every later answer. */
  readonly start: () => () => void;
  readonly send: (event: ZeropsSessionEvent) => void;
  /** This tab's own sign-in completed: a new login generation. */
  readonly signedIn: (user: ZeropsUser) => void;
}

export function makeZeropsSessionDriver(ports: ZeropsSessionPorts): ZeropsSessionDriver {
  const listeners = new Set<() => void>();
  let state: ZeropsSessionState = { status: "booting" };
  let run = 0;
  let live = false;
  let draining = false;
  const queue: ZeropsSessionEvent[] = [];
  let cancelTimer: (() => void) | null = null;
  /** The latest check sent: an earlier one's answer is superseded, never delivered. */
  let checks = 0;

  const clearTimer = () => {
    cancelTimer?.();
    cancelTimer = null;
  };

  /** Delivers an async answer only while the run that asked for it is live. */
  const answer = (asked: number, event: ZeropsSessionEvent) => {
    if (asked === run) send(event);
  };

  const askHost = () => {
    const asked = run;
    void ports.loadStored().then(
      (session) => answer(asked, { type: "LOADED", session }),
      () => answer(asked, { type: "HOST_SILENT" }),
    );
  };

  const perform = (effect: ZeropsSessionEffect) => {
    const asked = run;
    switch (effect.kind) {
      case "ask-host":
        askHost();
        return;
      case "verify": {
        const check = ++checks;
        void ports.verify(effect.session).then((verdict) => {
          if (check === checks)
            answer(asked, { type: "VERIFIED", session: effect.session, verdict });
        });
        return;
      }
      case "probe":
        void ports.probe(effect.session).then((verdict) =>
          answer(asked, {
            type: "PROBED",
            session: effect.session,
            verdict,
            owner: ports.owner.read(),
          }),
        );
        return;
      case "adopt":
        ports.adopt(effect.session);
        return;
      case "forget-session":
        ports.forgetSession();
        return;
      case "open-account":
        ports.openAccount(effect.userId);
        return;
      case "close-account":
        ports.closeAccount();
        return;
      case "claim-owner":
        void ports
          .withRefreshLock(async () => {
            const owner = ports.owner.read();
            if (owner !== null && owner.userId === effect.userId) return owner;
            const claimed = { userId: effect.userId, loginGeneration: ports.newGeneration() };
            ports.owner.write(claimed);
            return claimed;
          })
          .then(
            (owner) => answer(asked, { type: "OWNER_CLAIMED", owner }),
            // Without a record this tab adopts by principal alone, as for a legacy session.
            () => undefined,
          );
        return;
      case "write-owner":
        ports.owner.write(effect.owner);
        return;
      case "end-stale-owner": {
        const owner = ports.owner.read();
        if (owner !== null && owner.userId !== effect.principal)
          ports.endKeptSessionsOf(owner.userId);
        return;
      }
      case "schedule":
        clearTimer();
        cancelTimer = ports.setTimer(Math.max(0, effect.at - ports.nowMs()), () => {
          cancelTimer = null;
          if (ports.awake()) send({ type: "WAKE", trigger: "tick" });
        });
        return;
      case "cancel-schedule":
        clearTimer();
        return;
      case "reauth":
        ports.reauth();
        return;
    }
  };

  // Events are serialized: one an effect raises runs after the one that raised it.
  function send(event: ZeropsSessionEvent): void {
    if (!live) return;
    queue.push(event);
    if (draining) return;
    draining = true;
    try {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        const result = transitionZeropsSession(state, next, {
          nowMs: ports.nowMs(),
          random: ports.random,
        });
        const changed = result.state !== state;
        state = result.state;
        for (const effect of result.effects) perform(effect);
        if (changed) for (const listener of listeners) listener();
      }
    } finally {
      draining = false;
    }
  }

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start: () => {
      const started = ++run;
      live = true;
      askHost();
      return () => {
        if (started !== run) return;
        run += 1;
        live = false;
        queue.length = 0;
        clearTimer();
        state = { status: "booting" };
      };
    },
    send,
    signedIn: (user) => send({ type: "SIGNED_IN", user, generation: ports.newGeneration() }),
  };
}
