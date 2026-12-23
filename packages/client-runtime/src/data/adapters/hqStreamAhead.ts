// @effect-diagnostics globalFetch:off globalDate:off globalTimers:off -- The page's boot entry runs before Effect is loaded: the browser's own fetch, clock and timer.
/**
 * HQ's connection, opened while the app's code still loads. The web page's boot entry
 * (`apps/web/src/boot.ts`) knows from what the browser keeps of the sign-in who the person is and
 * which organization the page shows (`zeropsOrganizationAhead`, the app's own rule):
 *
 * - With a session that organization's HQ issued, it opens HQ's socket at once.
 * - Without one, it waits for the person's Zerops session, passes HQ's door with it and opens the
 *   socket with the session the door answers. With no organization named, the door opens the
 *   person's only one.
 *
 * The socket's address asks for the organization's navigation, as a fresh account's first
 * subscription does (no position, no keys retained). HQ's answer waits here, unread, until HQ's
 * client takes the socket in place of its own (`HqApi.openScopeSocket`, `openedAhead`), told that
 * navigation is asked (`HqSocket.navigationAsked`). A door's session reaches that client first
 * (`enter`), which keeps it. From then on it is the data layer's socket like any other: the adapter
 * reads what HQ sent, subscribes the rest and retries.
 *
 * It is taken only by the person, organization and session it was opened for. If nothing opens, the
 * connection fails or nobody takes it, the client opens its own and says what went wrong there. A
 * session nobody took is ended at HQ. Nothing here is written to the browser's storage.
 *
 * The same opening asks the ticket of the Mate a reload of a conversation opens, with the same
 * session, and opens that Mate's socket at the address the app's attempt will dial
 * (`mateTicketAhead.ts`).
 *
 * Imports only modules that load nothing: the boot entry is these few lines, run ahead of the app's
 * bundle. The keys and shapes it reads are their owners' (`zerops/session.ts`,
 * `zerops/account/session.ts`, `zerops/keptSessions.ts`, and the web's `accountLifetime.ts`,
 * `accountHq.ts` and `personMemory.ts`).
 *
 * @module data/adapters/hqStreamAhead
 */

import { clientPresentationMetadata } from "../../connection/clientPresentation.ts";
import { zeropsMateSocketAddress } from "../../connection/mateSocketAddress.ts";
import {
  activeZeropsMemberships,
  zeropsOrganizationAhead,
  type ZeropsMembershipRow,
  type ZeropsOrganizationAhead,
} from "../../zerops/accountScope.ts";
import {
  hearStructureSocket,
  NAVIGATION_SCOPE,
  openingBySession,
  type StructureSocketHandlers,
} from "../../zerops/hq/structureSocket.ts";
import { endIssuedSession } from "./issuedSessions.ts";
import { openMateTicketAhead, releaseMateTicketAhead } from "./mateTicketAhead.ts";

/** A socket as HQ's client holds one. */
interface StreamSocket {
  readonly send: (data: string) => void;
  readonly close: () => void;
  readonly navigationAsked: true;
}

/** What HQ's door answers (`POST /api/door`, mate-hq `spec/sign-in.md`). */
export interface DoorAhead {
  readonly session: string;
  readonly expiresAt: string;
  readonly orgId: string;
}

/** HQ's connection opened ahead for one person. */
export interface HqStreamAhead {
  /**
   * The session HQ's door answered for `orgId`, once, for the client to keep before it takes the
   * socket: `null` when the door refused or failed, or opened another organization. Absent where the
   * socket was opened with a session the browser keeps.
   */
  readonly enter?: (orgId: string) => Promise<DoorAhead | null>;
  /**
   * Hands the socket over, once, to the client holding `session`: `null` when it was opened with
   * another session, was taken already or lost its connection. The client then opens its own.
   */
  readonly take: (session: string, on: StructureSocketHandlers) => StreamSocket | null;
  /**
   * Closes it untaken, at once: its client will not take it (it keeps no session, its account
   * changed, its door failed), and a signed-in socket nobody owns is not left open. Does nothing
   * once it was asked for: a take closes what it does not hand over.
   */
  readonly release: () => void;
}

/** A kept session with less than this left is not presented (`KEPT_SESSION_LEAD_MS`). */
const SESSION_LEAD_MS = 15 * 60_000;
/** How long a stream nobody took stays open: an app that shows no organization never takes it. */
const UNTAKEN_MS = 15_000;
/** How long HQ's door may take, as for the client's own sign-in. */
const DOOR_MS = 45_000;
const OWNER_KEY = "zerops-mate.zerops-session-owner.v1";
const SELECTION_KEY = "zerops-mate.zerops-selection.v1";
const HQ_SESSIONS_KEY = "hq-sessions.v1";
const PERSON_KEY = "mate:person:v1";
/** The door every organization's shared HQ is named by (`sharedHq`). */
const SHARED_HQ_DOOR = "hq";

type Kept = Pick<Storage, "getItem">;

/** The record kept under `key`; `null` when it is missing or unreadable, or storage refuses. */
const record = (storage: Kept, key: string): Record<string, unknown> | null => {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(key) ?? "null");
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};
const text = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;
const accountKey = (userId: string, key: string) =>
  `mate:account:${encodeURIComponent(userId)}:${key}`;
const addressOf = (hqOrigin: string) => hqOrigin.trim().replace(/\/+$/u, "");

/** The person the stored sign-in names; `null` when none is kept. */
export const keptOwner = (storage: Kept): string | null => text(record(storage, OWNER_KEY)?.userId);

/** The organization the page of `userId` shows, as far as the browser knows it. */
export function organizationAhead(
  storage: Kept,
  userId: string,
  /** The organization the page's address names. */
  addressed: string | null,
): ZeropsOrganizationAhead {
  const person = record(storage, accountKey(userId, PERSON_KEY));
  const memberships =
    person?.id === userId && Array.isArray(person.clientUserList)
      ? activeZeropsMemberships(person.clientUserList as ReadonlyArray<ZeropsMembershipRow>)
      : null;
  const selection = record(storage, `${SELECTION_KEY}:${encodeURIComponent(userId)}`);
  const own = selection?.userId === userId ? selection : null;
  return zeropsOrganizationAhead(memberships, {
    preferredClientId: addressed,
    stored: { clientId: text(own?.clientId), clientUserId: text(own?.clientUserId) },
  });
}

/** The session `orgId`'s HQ at `address` issued to `userId`; `null` when none is kept or it is about to end. */
export function keptHqSession(
  storage: Kept,
  address: string,
  userId: string,
  orgId: string,
  nowEpochMs: number,
): string | null {
  const kept = record(storage, accountKey(userId, HQ_SESSIONS_KEY));
  const held = kept?.[`${orgId}:${SHARED_HQ_DOOR}:${address}`];
  if (typeof held !== "object" || held === null) return null;
  const { token, expiresAtEpochMs } = held as Record<string, unknown>;
  if (typeof expiresAtEpochMs !== "number" || nowEpochMs + SESSION_LEAD_MS >= expiresAtEpochMs)
    return null;
  return text(token);
}

/** What the page offers a stream opened ahead; the browser's own outside tests. */
export interface StreamAheadHost {
  readonly openSocket: (url: string, protocols: Array<string>) => WebSocket;
  readonly setTimeout: (run: () => void, ms: number) => unknown;
}

/** HQ's socket opened with `session`; what it says before anyone listens waits, in order. */
function openStream(address: string, session: string, host: StreamAheadHost) {
  const before: Array<(on: StructureSocketHandlers) => void> = [];
  let listener: StructureSocketHandlers | null = null;
  const tell = (event: (on: StructureSocketHandlers) => void) => {
    if (listener === null) before.push(event);
    else event(listener);
  };
  let lost = false;
  const { url, protocols } = openingBySession(address, session, [NAVIGATION_SCOPE]);
  const socket = host.openSocket(url, protocols);
  hearStructureSocket(socket, {
    open: () => tell((on) => on.open()),
    message: (data) => tell((on) => on.message(data)),
    close: (code) => {
      // HQ's own codes start at 4000 and are an answer the client reads, a refused session among them.
      lost = code < 4000;
      tell((on) => on.close(code));
    },
  });
  return {
    session,
    lost: () => lost,
    drop: () => {
      // What HQ sent and nobody will read is let go with the socket.
      before.length = 0;
      socket.close();
    },
    hand: (on: StructureSocketHandlers): StreamSocket => {
      listener = on;
      for (const event of before.splice(0)) event(on);
      return {
        send: (data) => {
          if (socket.readyState === 1) socket.send(data);
        },
        close: () => socket.close(),
        navigationAsked: true,
      };
    },
  };
}

/** The stream of the HQ at `address`, opened now with the `session` the browser keeps. */
export function makeHqStreamAhead(
  address: string,
  session: string,
  host: StreamAheadHost,
): HqStreamAhead {
  const stream = openStream(address, session, host);
  let taken = false;
  const release = () => {
    if (taken) return;
    taken = true;
    stream.drop();
  };
  // A stream nobody took holds nothing: it is closed, and HQ forgets it.
  host.setTimeout(release, UNTAKEN_MS);
  return {
    release,
    take: (held, on) => {
      if (taken) return null;
      taken = true;
      if (held === stream.session && !stream.lost()) return stream.hand(on);
      stream.drop();
      return null;
    },
  };
}

/**
 * The stream of the HQ at `address`, opened with the session `door` answers. A session its client
 * never entered with is ended at HQ when the stream is given up, also one that comes after that.
 */
export function makeHqDoorAhead(
  address: string,
  door: Promise<DoorAhead | null>,
  host: StreamAheadHost & { readonly endSession: (session: string) => void },
): HqStreamAhead {
  let stream: HqStreamAhead | null = null;
  let answered: DoorAhead | null = null;
  let given = false;
  /** Whether the session is still this page's to end: its client has not entered with it. */
  let own = true;
  const end = () => {
    if (answered === null || !own) return;
    own = false;
    host.endSession(answered.session);
  };
  const release = () => {
    if (given) return;
    given = true;
    stream?.release();
    end();
  };
  const opened = door.then((answer) => {
    answered = answer;
    if (answer === null) return;
    if (given) return end();
    stream = makeHqStreamAhead(address, answer.session, host);
    host.setTimeout(release, UNTAKEN_MS);
  });
  return {
    enter: async (orgId) => {
      await opened;
      if (answered === null || given || !own) return null;
      if (answered.orgId !== orgId) {
        release();
        return null;
      }
      own = false;
      return answered;
    },
    take: (held, on) => {
      if (given) return null;
      given = true;
      end();
      return stream?.take(held, on) ?? null;
    },
    release,
  };
}

/** A connection opened ahead, and whose it is; `orgId` is `null` where HQ's door says it. */
interface OpenedAhead {
  readonly address: string;
  readonly userId: string;
  readonly orgId: string | null;
  readonly stream: HqStreamAhead;
}

/**
 * Where the page keeps its one connection ahead: `null` once the app asked and found none, after
 * which none is opened. The boot entry is a script of its own, built apart from the app's bundle it
 * runs ahead of: the two share the page, not a module.
 */
const page = globalThis as { __mateHqStreamAhead?: OpenedAhead | null };

/** What the page's one opening is made for. */
export interface HqAheadPage {
  /** Where HQ is, as the build names it. */
  readonly hqOrigin: string;
  /** What the browser keeps, this tab's own organization ahead of the account's last. */
  readonly storage: Kept;
  /** The page's path under the app's root. */
  readonly pathname: string;
  /** The organization that path names. */
  readonly addressed: string | null;
  readonly appVersion: string;
  readonly hosted: boolean;
  /** The build the door is told. */
  readonly clientBuild?: string | undefined;
}

/**
 * Opens the page's one connection ahead for `userId` over the browser's own transport, and asks for
 * the ticket and socket of the Mate the page opens, the socket's address naming this browser as the
 * app names it (`clientPresentationMetadata`). It opens with the session the browser keeps, else
 * through HQ's door with `access`, the person's Zerops session. One already open for the same
 * person stays; another person's is given up. Called by the page's boot entry, which runs in no
 * desktop window.
 */
export function openHqStreamAhead(
  opening: HqAheadPage,
  userId: string,
  access: { readonly accessToken: string; readonly expiresAt: string } | null,
): void {
  const address = addressOf(opening.hqOrigin);
  if (address === "" || page.__mateHqStreamAhead === null) return;
  if (page.__mateHqStreamAhead !== undefined) {
    if (page.__mateHqStreamAhead.userId === userId) return;
    releaseHqStreamAhead(page.__mateHqStreamAhead.userId);
  }
  const { storage } = opening;
  const wanted = organizationAhead(storage, userId, opening.addressed);
  if (wanted.kind === "choose") return;
  const orgId = wanted.kind === "named" ? wanted.orgId : null;
  const host: StreamAheadHost = {
    openSocket: (url, protocols) => new WebSocket(url, protocols),
    setTimeout: (run, ms) => setTimeout(run, ms),
  };
  const askTicket = (held: { readonly orgId: string; readonly session: string }) =>
    openMateTicketAhead(
      address,
      { ...held, userId },
      storage,
      opening.pathname,
      (origin) =>
        zeropsMateSocketAddress(
          origin,
          clientPresentationMetadata({
            appVersion: opening.appVersion,
            hosted: opening.hosted,
            identity: {
              userAgent: navigator.userAgent,
              platform: navigator.platform,
              maxTouchPoints: navigator.maxTouchPoints,
            },
          }),
        ).socketUrl,
    );
  const kept = orgId === null ? null : keptHqSession(storage, address, userId, orgId, Date.now());
  if (orgId !== null && kept !== null) {
    askTicket({ orgId, session: kept });
    page.__mateHqStreamAhead = {
      address,
      userId,
      orgId,
      stream: makeHqStreamAhead(address, kept, host),
    };
    return;
  }
  if (access === null) return;
  // A refusal or a failure is the client's own sign-in's to hear: it asks again.
  const door = fetch(`${address}/api/door`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      accessToken: access.accessToken,
      expiresAt: access.expiresAt,
      ...(orgId === null ? {} : { orgId }),
      ...(opening.clientBuild === undefined ? {} : { clientBuild: opening.clientBuild }),
    }),
    signal: AbortSignal.timeout(DOOR_MS),
  })
    .then((response) => (response.ok ? (response.json() as Promise<DoorAhead>) : null))
    .then(
      (answer) => answer,
      () => null,
    );
  const stream = makeHqDoorAhead(address, door, {
    ...host,
    endSession: (session) =>
      endIssuedSession({ url: `${address}/api/session`, method: "DELETE", token: session }),
  });
  const mine: OpenedAhead = { address, userId, orgId, stream };
  page.__mateHqStreamAhead = mine;
  void door.then((answer) => {
    if (answer !== null && page.__mateHqStreamAhead === mine) askTicket(answer);
  });
}

/**
 * Closes the connection the boot entry opened for `userId`, and gives up the Mate's ticket it
 * asked, untaken: that login is not the one the platform names now.
 */
export function releaseHqStreamAhead(userId: string): void {
  if (page.__mateHqStreamAhead?.userId !== userId) return;
  page.__mateHqStreamAhead.stream.release();
  delete page.__mateHqStreamAhead;
  releaseMateTicketAhead();
}

/**
 * The connection opened ahead for `userId` and `orgId`'s HQ at `address`, if the boot entry
 * opened one. Asked before it did, it opens none any more: the client opens its own.
 */
export function hqStreamAhead(
  address: string,
  orgId: string,
  userId: string,
): HqStreamAhead | null {
  page.__mateHqStreamAhead ??= null;
  const opened = page.__mateHqStreamAhead;
  return opened !== null &&
    opened.address === address &&
    opened.userId === userId &&
    (opened.orgId === null || opened.orgId === orgId)
    ? opened.stream
    : null;
}
