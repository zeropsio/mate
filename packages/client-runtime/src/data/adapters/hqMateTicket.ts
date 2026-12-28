/**
 * A Mate's ticket as the connection runtime asks for it
 * (`zeropsio/mate-hq:docs/architecture/identity-and-access.md`, "Opening a Mate"): one HQ ticket
 * per attempt, and HQ's refusal told as what it means for reconnecting. Only HQ saying the person
 * may not open the Mate ends it — their role sees it and may not open it, or the Mate's own live
 * list does not admit them (`read-only`), or HQ has no Mate there for them (`not-found`);
 * everything else — no link, a follower, an unreachable HQ, a session being
 * renewed — waits for the next try.
 */
import * as Effect from "effect/Effect";

import {
  ConnectionBlockedError,
  ConnectionTransientError,
  type ConnectionAttemptError,
  type Unanswered,
} from "../../connection/model.ts";
import type { IssuedMateTicket, MateTicketIssuerService } from "../../platform/capabilities.ts";
import { HqError, type HqApi, type HqMateTicket } from "../../zerops/hq/client.ts";
import { ZEROPS_READ_ONLY_DOOR_REASON } from "../../zerops/mateAccess.ts";
import type { TicketIdentity } from "../../zerops/identityExchange.ts";
import { accessEnded, SESSION_REFUSED_WORDS } from "../../zerops/hq/accessEnded.ts";

/** HQ's codes when the Mate refuses on the person's role or its own list. */
const PROJECT_REFUSALS = new Set([ZEROPS_READ_ONLY_DOOR_REASON, "not_in_list"]);

function attemptErrorOf(cause: unknown): ConnectionAttemptError {
  if (!(cause instanceof HqError)) {
    return new ConnectionTransientError({ reason: "network", detail: "The connection failed." });
  }
  if (cause.code === "forbidden" && cause.reason === "not_mate_opener") {
    return new ConnectionBlockedError({
      reason: "read-only",
      detail: "Your role on this Mate's project lets you see it, not open it.",
    });
  }
  if (cause.kind === "refused" && PROJECT_REFUSALS.has(cause.code)) {
    return new ConnectionBlockedError({
      reason: "read-only",
      detail: "This Mate's project does not admit you.",
    });
  }
  if (cause.code === "mate_not_found") {
    return new ConnectionBlockedError({
      reason: "not-found",
      detail: "There is no Mate here you may open.",
    });
  }
  if (cause.code === "network") {
    return new ConnectionTransientError({ reason: "network", detail: cause.message });
  }
  if (cause.kind === "unavailable") {
    return new ConnectionTransientError({ reason: "endpoint-unavailable", detail: cause.message });
  }
  if (cause.code === "mate_not_connected" && cause.reason === "no-link") {
    return new ConnectionTransientError({
      reason: "mate-not-linked",
      detail: "This Mate is not connected (no-link).",
    });
  }
  if (cause.code === "mate_not_connected") {
    return new ConnectionTransientError({
      reason: "remote-unavailable",
      detail: "Mate not connected",
    });
  }
  const detail = accessEnded(cause) === "session-ended" ? SESSION_REFUSED_WORDS : cause.message;
  return new ConnectionTransientError({ reason: "remote-unavailable", detail, hqWords: detail });
}

/**
 * An extension's refusal ends its connection's extending: past `attemptErrorOf`'s blocks, any answer
 * of HQ's that says no (`403`), but not `mate_not_connected`, which a next ask may find linked again.
 */
function extensionErrorOf(cause: unknown): ConnectionAttemptError {
  const verdict = attemptErrorOf(cause);
  if (
    verdict._tag === "ConnectionTransientError" &&
    cause instanceof HqError &&
    cause.kind === "refused" &&
    cause.code !== "mate_not_connected"
  ) {
    return new ConnectionBlockedError({ reason: "permission", detail: cause.message });
  }
  return verdict;
}

/**
 * How long asks for a Mate's ticket go unanswered before a failure says so: past a deploy of HQ's or
 * a laptop's first seconds awake, far inside what a grant has left when its extensions begin.
 */
const SILENCE_TOLD_MS = 60_000;

/**
 * How long after its last ask a silence still goes on: past it nobody was asking (the page was away
 * or asleep), so the next failure starts one of its own. Over the longest wait between two asks: the
 * supervisor's 300 s in the background and a ticket's own 70 s timeout.
 */
const SILENCE_HOLDS_MS = 400_000;

/** Whose silence left an ask open; null where HQ answered it, or it never left a browser offline. */
const silentOf = (cause: unknown, online: boolean): Unanswered["by"] | null =>
  !(cause instanceof HqError) ||
  cause.kind === "refused" ||
  cause.code === "no_session" ||
  (cause.code === "network" && !online)
    ? null
    : cause.code === "zerops_unanswered"
      ? "zerops"
      : "hq";

const NO_HQ = new HqError({
  kind: "unavailable",
  code: "no_session",
  message: "You aren't signed in to this organization yet.",
});

/**
 * How long a ticket minted ahead (`prime`) waits for the attempt that presents it: past it, the
 * attempt asks for its own. Far inside the ticket's own life (60 s, `expiresIn`), which is checked
 * too: a ticket presented is one the Mate still holds.
 */
const PRIMED_TICKET_MS = 10_000;

/** A ticket's life, as HQ issues it (`TICKET_SECONDS`) and the Mate holds it at most. */
const TICKET_LIFE_MS = 60_000;

/**
 * Which Mate HQ's ticket answer says serves the project (HQ owns it): the origin to dial and the
 * Zerops service its hello named.
 */
export interface TicketNamedMate extends TicketIdentity {
  readonly serviceId: string;
}

const namedOf = (ticket: HqMateTicket): TicketNamedMate => {
  const label = ticket.name || ticket.face;
  return {
    origin: ticket.origin,
    serviceId: ticket.serviceId,
    ...(ticket.environmentId === undefined ? {} : { environmentId: ticket.environmentId }),
    ...(ticket.serverVersion === undefined ? {} : { serverVersion: ticket.serverVersion }),
    ...(label ? { label } : {}),
  };
};

interface MateTicketPrimer extends MateTicketIssuerService {
  /**
   * Asks HQ now for the ticket the Mate's next connection attempt will present — beside the
   * descriptor read that precedes the attempt, never after it. Only that HQ's next attempt for
   * the project within `PRIMED_TICKET_MS` presents it, once; nothing is asked while an attempt is
   * already asking, nor again within a ticket's life. A ticket never presented ends unused: one use, its life 60 s, held by nobody.
   * Answers which Mate the ticket's answer names — the one asked now, the one an attempt is
   * asking for now, or the one asked ahead within its life and not yet presented — and null where it was refused, never reached HQ, or
   * nothing was asked; it never rejects.
   */
  readonly prime: (mate: {
    readonly orgId: string;
    readonly projectId: string;
  }) => Promise<TicketNamedMate | null>;
}

/** The engine protocol HQ names for the Mate; none for a protocol that is no positive integer. */
const engineOf = (protocol: number | undefined): Pick<IssuedMateTicket, "engine"> =>
  protocol !== undefined && Number.isInteger(protocol) && protocol > 0
    ? { engine: { protocol } }
    : {};

const issuedOf = (issued: HqMateTicket): IssuedMateTicket => ({
  ticket: issued.ticket,
  origin: issued.origin,
  grantSeconds: issued.grantSeconds,
  entry: issued.entry,
  ...engineOf(issued.engine?.protocol),
});

/**
 * The connection runtime's ticket issuer over HQ's `mateTicket`, in the Mate's organisation: `hqOf`
 * names the HQ API signed in to it, none while there is none yet.
 */
export function mateTicketIssuer(
  hqOf: (orgId: string) => Pick<HqApi, "mateTicket"> | null,
  now: () => number = Date.now,
  online: () => boolean = () => true,
): MateTicketPrimer {
  type Ask = Pick<HqApi, "mateTicket">;
  /** Each project's ticket minted ahead: by whose HQ, when. */
  const primed = new Map<
    string,
    { readonly hq: Ask; readonly at: number; readonly answer: Promise<HqMateTicket> }
  >();
  /** When each project's ticket was last asked for ahead, and by whose HQ. */
  const lastPrimed = new Map<string, { readonly hq: Ask; readonly at: number }>();
  /** The attempts asking for a ticket now, by project. */
  const asking = new Map<string, number>();
  /** The answer the latest of those attempts awaits, by project. */
  const askingAnswer = new Map<string, Promise<HqMateTicket>>();
  const keyOf = (orgId: string, projectId: string) => JSON.stringify([orgId, projectId]);
  /** Each project's asks going unanswered, extensions included: by whom, since when, last failed when. */
  const silences = new Map<string, { readonly told: Unanswered; readonly failedMs: number }>();
  /** The failure of an ask made at `askedMs`, with the silence it belongs to once that has lasted. */
  const failed = (
    key: string,
    askedMs: number,
    cause: unknown,
    verdict: ConnectionAttemptError,
  ): ConnectionAttemptError => {
    const by = silentOf(cause, online());
    if (by === null) {
      silences.delete(key);
      return verdict;
    }
    const held = silences.get(key);
    const told =
      held?.told.by === by && askedMs - held.failedMs < SILENCE_HOLDS_MS
        ? held.told
        : { by, sinceMs: askedMs };
    silences.set(key, { told, failedMs: now() });
    return verdict._tag === "ConnectionBlockedError" || now() - told.sinceMs < SILENCE_TOLD_MS
      ? verdict
      : new ConnectionTransientError({
          reason: verdict.reason,
          detail: verdict.detail,
          unanswered: told,
        });
  };
  /** A ticket minted ahead by this HQ, fresh: taken once; else none. */
  const take = (key: string, hq: Ask): { at: number; answer: Promise<HqMateTicket> } | null => {
    const held = primed.get(key);
    primed.delete(key);
    return held !== undefined && held.hq === hq && now() - held.at < PRIMED_TICKET_MS ? held : null;
  };
  const ask = (hq: Ask, key: string, projectId: string, signal: AbortSignal) => {
    const held = take(key, hq);
    if (held === null) return hq.mateTicket(projectId, signal);
    // A transient refusal or an expired ticket needs the attempt's own request.
    return held.answer.then(
      (ticket) =>
        now() - held.at < ticket.expiresIn * 1000 ? ticket : hq.mateTicket(projectId, signal),
      (cause: unknown) => {
        if (attemptErrorOf(cause)._tag === "ConnectionBlockedError") throw cause;
        return hq.mateTicket(projectId, signal);
      },
    );
  };
  return {
    issue: ({ orgId, projectId }) => {
      let askedMs = now();
      return Effect.tryPromise({
        try: async (signal) => {
          askedMs = now();
          const hq = hqOf(orgId);
          if (hq === null) throw NO_HQ;
          const key = keyOf(orgId, projectId);
          asking.set(key, (asking.get(key) ?? 0) + 1);
          const answer = ask(hq, key, projectId, signal);
          askingAnswer.set(key, answer);
          try {
            return await answer;
          } finally {
            const left = (asking.get(key) ?? 1) - 1;
            if (left === 0) {
              asking.delete(key);
              askingAnswer.delete(key);
            } else asking.set(key, left);
          }
        },
        catch: (cause) => failed(keyOf(orgId, projectId), askedMs, cause, attemptErrorOf(cause)),
      }).pipe(
        Effect.tap(() => Effect.sync(() => silences.delete(keyOf(orgId, projectId)))),
        Effect.map(issuedOf),
      );
    },
    extend: ({ orgId, projectId }) => {
      let askedMs = now();
      return Effect.tryPromise({
        try: (signal) => {
          askedMs = now();
          const hq = hqOf(orgId);
          if (hq === null) throw NO_HQ;
          return hq.mateTicket(projectId, signal, { extend: true });
        },
        catch: (cause) => failed(keyOf(orgId, projectId), askedMs, cause, extensionErrorOf(cause)),
      }).pipe(
        Effect.tap(() => Effect.sync(() => silences.delete(keyOf(orgId, projectId)))),
        Effect.map(issuedOf),
      );
    },
    prime: ({ orgId, projectId }) => {
      const hq = hqOf(orgId);
      const key = keyOf(orgId, projectId);
      const named = (answer: Promise<HqMateTicket> | undefined) =>
        answer === undefined ? Promise.resolve(null) : answer.then(namedOf, () => null);
      if (hq === null) return Promise.resolve(null);
      // An attempt asking now: its answer names the Mate, and nothing more is asked.
      if (asking.has(key)) return named(askingAnswer.get(key));
      // Once per ticket's life: an exchange tried again — its retries, a repair — asks nothing
      // ahead again; its attempts ask for their own.
      const last = lastPrimed.get(key);
      if (last !== undefined && last.hq === hq && now() - last.at < TICKET_LIFE_MS)
        return named(primed.get(key)?.answer);
      const answer = hq.mateTicket(projectId);
      // The attempt hears its refusal; it must never become an unhandled rejection.
      answer.catch(() => undefined);
      primed.set(key, { hq, at: now(), answer });
      lastPrimed.set(key, { hq, at: now() });
      return named(answer);
    },
  };
}
