import {
  captureAccountLifetime,
  currentAccountId,
  onAccountLifetimeClose,
} from "./accountLifetime";
/**
 * The HQ this build names, as this tab reaches it (ADR 0001, SPEC §3.3, §4).
 *
 * - **Which HQ:** the one this build names (`VITE_HQ_ORIGIN`, {@link configuredHq}), shared by every
 *   organization: no member list is read for it and no HQ is born.
 * - **Through its door:** HQ's API answers a session HQ issued at its door. The person's Zerops
 *   access token ({@link zeropsAccessToken}) reaches HQ only in the door's sign-in and in the
 *   operations whose body carries it (`withAccess` in `@t3tools/client-runtime/zerops/hq`'s
 *   client: Create a Mate with its expiry, and the presses that hand a Mate on). One API per
 *   account, org and HQ for the account's lifetime; its session is kept across loads as the
 *   Mates' are (`keptSessions.ts`, audit K7), so a load presents a live one before asking the door.
 * - **Whether it answers:** its structure stream (`hqStructure.ts`): healthy while it serves. An HQ
 *   that stops answering is `unavailable` from the stream's first failure, with that time (SPEC §4).
 */
import {
  hqAccountChanged,
  sharedHq,
  type HqApi,
  type HqEndpoint,
  type HqParts,
} from "@t3tools/client-runtime/zerops/hq";
import {
  makeBrowserHqApi,
  zeropsAccessToken,
  type UnavailableReason,
} from "@t3tools/client-runtime/data";
import type { ZeropsApiClient } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { prove, publicKey } from "@t3tools/client-runtime/zerops/browserKey";
import { hqStreamAhead } from "@t3tools/client-runtime/data/hqStreamAhead";
import { mateTicketAhead } from "@t3tools/client-runtime/data/mateTicketAhead";
import { doorBrowserName } from "./openingAhead";
import { endHqSession, keptBrowserStanding, keptHqSessions } from "./keptSessions";
import { browserEnded, useZeropsSessionOptional } from "./ZeropsSessionProvider";
import { reloadForWire } from "~/lib/newVersion";

/**
 * The HQ this build names (`VITE_HQ_ORIGIN`): clients take HQ's origin from their configuration
 * (mate-hq `spec/protocol.md` Conventions "Origin"). The one object for an origin, so it keys
 * memos.
 */
let named: HqEndpoint | undefined;
export function configuredHq(): HqEndpoint {
  const origin = import.meta.env.VITE_HQ_ORIGIN.trim();
  const hq = sharedHq(origin);
  if (named?.address !== hq.address) named = hq;
  return named;
}

/** Where the account keeps HQ's session for the organization `clientId` and `hq`. */
export const keptHqKey = (clientId: string, hq: HqEndpoint) =>
  `${clientId}:${hq.projectId}:${hq.address}`;

// A press and its stream must use the same HQ session and socket identity. The same person's
// Zerops session read again meanwhile (a retry, a renewed token) keeps the account's API.
let accountHqClients = new WeakMap<ZeropsApiClient, Map<string, HqApi>>();
onAccountLifetimeClose(() => {
  accountHqClients = new WeakMap();
});

/**
 * HQ's API for the open account and org, with the session the account kept for this HQ, else
 * signed in with the person's Zerops access token on the first call; `null` while no account is
 * open. Callers ask on every render: the same API comes back until the account closes.
 */
export function accountHqApi(
  client: ZeropsApiClient,
  clientId: string,
  hq: HqEndpoint,
): HqApi | null {
  const accountId = currentAccountId();
  if (accountId === null) return null;
  const keptKey = keptHqKey(clientId, hq);
  let clients = accountHqClients.get(client);
  const existing = clients?.get(keptKey);
  if (existing !== undefined) return existing;
  const accessToken = zeropsAccessToken(client);
  const isCurrent = captureAccountLifetime();
  const ahead = hqStreamAhead(hq.address, clientId, accountId);
  /** Read as it is taken: a connection through HQ's door asks for the ticket after its answer. */
  const ticketAhead = () => mateTicketAhead(hq.address, clientId);
  const api = makeBrowserHqApi({
    address: hq.address,
    clientBuild: import.meta.env.APP_BUILD,
    reloadRequired: reloadForWire,
    kept: {
      read: () => {
        if (!isCurrent()) throw hqAccountChanged();
        const kept = keptHqSessions.read(keptKey);
        return kept === null
          ? null
          : {
              token: kept.token,
              expiresAtMs: kept.expiresAtEpochMs,
              ...(kept.browserId === undefined ? {} : { browserId: kept.browserId }),
            };
      },
      keep: ({ token, expiresAt, browserId }) => {
        const expiresAtEpochMs = Date.parse(expiresAt);
        if (!isCurrent()) {
          endHqSession({ address: hq.address, token, expiresAtEpochMs });
          throw hqAccountChanged();
        }
        if (!Number.isFinite(expiresAtEpochMs)) return;
        // A session another tab kept meanwhile may still be that tab's: it is never revoked from
        // here. It stays kept beside this one, so the account's close ends it with the rest.
        const displaced = keptHqSessions.keep(keptKey, {
          address: hq.address,
          token,
          expiresAtEpochMs,
          ...(browserId === undefined ? {} : { browserId }),
        });
        if (displaced !== null)
          keptHqSessions.keep(`${keptKey}:displaced:${displaced.token}`, displaced);
      },
      forget: (token) => {
        if (isCurrent()) keptHqSessions.forget(keptKey, token);
      },
    },
    isCurrent,
    accessToken,
    browser: {
      userId: accountId,
      key: publicKey,
      prove: (token) => prove(token, doorBrowserName()),
      standing: keptBrowserStanding(hq.address),
      ended: () => {
        if (isCurrent()) browserEnded(client);
      },
    },
    orgId: clientId,
    // The page's boot entry may have begun this HQ's opening already (`openingAhead.ts`).
    ...(ahead === null
      ? {}
      : {
          openedAhead: ahead,
          mateTicketAhead: {
            take: async (projectId, token) => (await ticketAhead()?.take(projectId, token)) ?? null,
            release: () => ticketAhead()?.release(),
          },
        }),
  });
  if (clients === undefined) {
    clients = new Map();
    accountHqClients.set(client, clients);
  }
  clients.set(keptKey, api);
  return api;
}

/**
 * The HQ of the organization in view, as the person reaches it: its address and its API; `null`
 * with no organization open, and outside a Zerops session.
 */
export function useOfficialHq(): {
  readonly address: string;
  readonly api: HqApi;
  readonly orgId: string;
} | null {
  const session = useZeropsSessionOptional();
  const client = session?.client;
  const clientId = session?.activeOrganization?.id;
  const hq = configuredHq();
  const api =
    client === undefined || clientId === undefined ? null : accountHqApi(client, clientId, hq);
  return useMemo(
    () =>
      api === null || clientId === undefined ? null : { address: hq.address, api, orgId: clientId },
    [api, hq, clientId],
  );
}

/**
 * Where an HQ stands, as its stream last said it (`hqStandingAtom`): HQ away changes none of it;
 * only the menu's header says HQ is away (`hqLink`).
 */
export type HqStanding =
  | { readonly kind: "unknown" }
  /**
   * Serving as the official HQ. `build` the Core it runs and `parts` how they
   * stand, as its stream says them; each absent while it has not yet.
   */
  | {
      readonly kind: "healthy";
      readonly build?: string;
      readonly parts?: HqParts;
    }
  /**
   * Answering, and refusing this person: no outage anybody else shares, so no time it began; the
   * menu's outage line carries HQ's own reason. `reason` is why, as the refused stream says it
   * (`refusalReason`): their sign-in, their access, or neither (a reload).
   */
  | { readonly kind: "refused"; readonly reason: UnavailableReason };
