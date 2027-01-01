import { hqRequest } from "../../zerops/hq/request.ts";
// @effect-diagnostics globalFetch:off globalDate:off globalTimers:off -- The page's boot entry runs before Effect is loaded: the browser's own fetch, clock and timer.
/**
 * The Mate's ticket of the conversation a signed-in reload opens, asked for while the app's code
 * still loads: the first step of the Mate's connection (`MateTicketIssuer`), begun early, as HQ's
 * stream is (`hqStreamAhead.ts`). The page's address names the conversation's environment (or the
 * Mate's project); what the last visit remembered of the Mates (`mateIdentityMemory.ts`) names
 * its project; the session the organization's HQ issued, as the browser keeps it, asks HQ for the
 * ticket (`POST /api/mates/:projectId/ticket`). Nothing is shown from it: HQ's client takes the
 * answer in place of its own request once the account is open (`HqApi.mateTicket`,
 * `mateTicketAhead`), and the Mate's connection proceeds from there as it always did.
 *
 * It is taken only for its project and by the client holding the session it was asked with. Whatever
 * goes wrong here — nothing kept or remembered, HQ refusing or failing, nobody taking it in time —
 * ends in the client asking for its own ticket, when it would have without this. A ticket nobody
 * takes ends unused, as one asked ahead in the app does (one use, 60 s).
 *
 * HQ's answer names the Mate's origin, and the socket there is opened at once, the ticket not yet
 * on it: the connection's attempt takes it in place of its own when it dials the same address
 * (`mateSocketAhead`, the browser's socket constructor in `mateTransport.ts`) and sends its
 * ticket on it as on any socket. An open socket the Mate heard no ticket on is refused after 5 s
 * (`apps/server/src/ws.ts`), so one open longer is not handed over: the attempt opens its own.
 *
 * Imports nothing: HQ's stream ahead (`hqStreamAhead.ts`), which the boot entry runs, asks it with
 * the session it holds and the Mate's socket address as the attempt makes it
 * (`connection/mateSocketAddress.ts`).
 *
 * @module data/adapters/mateTicketAhead
 */

/** HQ's answer to the ticket asked ahead, once, to the client that may take it. */
export interface MateTicketAhead {
  /**
   * HQ's answer for `projectId`'s Mate, once, to the client holding `session`: `null` when it
   * was asked for another project or with another session, was taken already or released, or HQ
   * refused or failed it — the client then asks for its own.
   */
  readonly take: (projectId: string, session: string) => Promise<Response | null>;
  /** Gives it up untaken: its request ends; nothing once it was taken. */
  readonly release: () => void;
}

/** How long an answer nobody took is held: a ticket lives 60 s from its minting. */
const UNTAKEN_MS = 20_000;
/**
 * How long after its making a socket is handed over: the Mate refuses one that sent no ticket in
 * 5 s from its upgrade (`apps/server/src/ws.ts`), which comes after the making, and the attempt
 * that takes it needs a round trip to send its own.
 */
const SOCKET_HELD_MS = 4_000;
/** `WebSocket.CONNECTING` and `WebSocket.OPEN`. */
const CONNECTING = 0;
const OPEN = 1;

const MATE_PATH = /^\/mate\/([^/]+)\/?$/u;
const CONVERSATION_PATH = /^\/([^/]+)\/[^/]+\/?$/u;
const IDENTITIES_KEY = "mate:identities:v1";

/** A Mate as the last visit remembered it: its project and its application. */
type Remembered = { readonly projectId?: unknown; readonly groupId?: unknown } | undefined;

const nameOf = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/**
 * The project whose Mate the page at `pathname` opens: the Mate's page names it, a conversation's
 * page names its environment, which the Mates the account's last visit remembered name the project
 * of. `null` for any other page, or an environment nothing remembered. With it the application the
 * Mate works in, where the last visit remembered one.
 */
export function aheadMate(
  storage: Pick<Storage, "getItem">,
  pathname: string,
  userId: string,
): { readonly projectId: string; readonly appId: string | null } | null {
  try {
    const mate = MATE_PATH.exec(pathname)?.[1];
    if (mate === "new") return null;
    const environmentId = CONVERSATION_PATH.exec(pathname)?.[1];
    if (mate === undefined && environmentId === undefined) return null;
    let memory: Record<string, Remembered> = {};
    try {
      memory = (JSON.parse(
        storage.getItem(`mate:account:${encodeURIComponent(userId)}:${IDENTITIES_KEY}`) ?? "null",
      ) ?? {}) as Record<string, Remembered>;
    } catch {
      // Unreadable, it names nothing: a Mate's own page still names its project.
    }
    if (mate !== undefined) {
      const projectId = decodeURIComponent(mate);
      const row = Object.values(memory).find((one) => one?.projectId === projectId);
      return { projectId, appId: nameOf(row?.groupId) };
    }
    const row = memory[decodeURIComponent(environmentId!)];
    const projectId = nameOf(row?.projectId);
    return projectId === null ? null : { projectId, appId: nameOf(row?.groupId) };
  } catch {
    return null;
  }
}

/** What the page offers a ticket asked ahead; the browser's own outside tests. */
export interface TicketAheadHost {
  readonly storage: Pick<Storage, "getItem">;
  readonly pathname: string;
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  readonly setTimeout: (run: () => void, ms: number) => unknown;
  /** The Mate's socket address for the origin HQ names, as the connection's attempt makes it. */
  readonly socketUrl: (origin: string) => string;
  readonly openSocket: (url: string) => WebSocket;
  readonly nowMs: () => number;
}

/** A ticket asked ahead, and whose HQ and organization it is. */
interface AskedAhead {
  readonly address: string;
  readonly orgId: string;
  readonly ticket: MateTicketAhead;
  /**
   * The socket opened at the Mate's address, once, to the attempt that dials `url`: `null` for
   * another address, once taken, given up, closed, or open too long for the Mate to wait on it.
   */
  readonly socket: (url: string) => WebSocket | null;
  /** Whether `projectId`'s Mate has its socket here, or gets it with HQ's answer. */
  readonly dials: (projectId: string) => boolean;
}

/**
 * The ticket of the Mate the page opens, asked for now of the HQ at `address` with the session
 * `held` for that person and organization; `null` when the
 * page opens no remembered Mate.
 */
export function makeMateTicketAhead(
  address: string,
  held: { readonly userId: string; readonly orgId: string; readonly session: string },
  host: TicketAheadHost,
): AskedAhead | null {
  const projectId = aheadMate(host.storage, host.pathname, held.userId)?.projectId;
  if (projectId === undefined) return null;
  const asking = new AbortController();
  let opened: { readonly url: string; readonly made: WebSocket; readonly madeAtMs: number } | null =
    null;
  let socketTaken = false;
  /** Opens the socket at the origin HQ's answer names; an unreadable answer opens none. */
  const dial = async (answered: Response) => {
    let origin: unknown;
    try {
      ({ origin } = (await answered.json()) as { readonly origin?: unknown });
    } catch {
      return;
    }
    if (socketTaken || typeof origin !== "string" || origin === "") return;
    const url = host.socketUrl(origin);
    opened = { url, madeAtMs: host.nowMs(), made: host.openSocket(url) };
  };
  const answer = host
    .fetch(
      `${address}/api/mates/${encodeURIComponent(projectId)}/ticket`,
      hqRequest({
        method: "POST",
        headers: { Accept: "application/json", Authorization: `Bearer ${held.session}` },
        signal: asking.signal,
      }),
    )
    // A refusal or a failure is the client's own request's to hear: it asks again.
    .then(
      async (response) => {
        // No socket comes with a refusal.
        if (!response.ok) {
          socketTaken = true;
          return "refused" as const;
        }
        // The answer is handed on with its socket made, or the attempt would dial a second one.
        await dial(response.clone()).catch(() => undefined);
        return response;
      },
      () => {
        socketTaken = true;
        return "failed" as const;
      },
    );
  let taken = false;
  const release = () => {
    if (taken) return;
    taken = true;
    // A socket opened is left to the Mate, which refuses it unticketed within 5 s.
    socketTaken = true;
    asking.abort();
  };
  host.setTimeout(release, UNTAKEN_MS);
  return {
    address,
    orgId: held.orgId,
    ticket: {
      release,
      take: async (asked, session) => {
        if (taken || asked !== projectId || session !== held.session) return null;
        taken = true;
        const answered = await answer;
        return typeof answered === "string" ? null : answered;
      },
    },
    socket: (url) => {
      const held = opened;
      if (socketTaken || held === null || held.url !== url) return null;
      socketTaken = true;
      const { readyState } = held.made;
      const fresh =
        (readyState === CONNECTING || readyState === OPEN) &&
        host.nowMs() - held.madeAtMs < SOCKET_HELD_MS;
      return fresh ? held.made : null;
    },
    dials: (asked) =>
      asked === projectId &&
      !socketTaken &&
      (opened === null || host.nowMs() - opened.madeAtMs < SOCKET_HELD_MS),
  };
}

/** Where the page keeps its one ticket asked ahead (`hqStreamAhead.ts`: the boot entry is its own script). */
const page = globalThis as { __mateTicketAhead?: AskedAhead | null };

/**
 * Asks the page's one Mate ticket ahead ({@link makeMateTicketAhead}) over the browser's own
 * transport. Called once, by HQ's stream ahead (`openHqStreamAhead`), with the session it found.
 */
export function openMateTicketAhead(
  address: string,
  held: { readonly userId: string; readonly orgId: string; readonly session: string },
  storage: Pick<Storage, "getItem">,
  pathname: string,
  socketUrl: (origin: string) => string,
): void {
  page.__mateTicketAhead ??= makeMateTicketAhead(address, held, {
    storage,
    pathname,
    fetch: (url, init) => fetch(url, init),
    setTimeout: (run, ms) => setTimeout(run, ms),
    socketUrl,
    openSocket: (url) => new WebSocket(url),
    nowMs: () => Date.now(),
  });
}

/** Gives the ticket the boot entry asked for up, untaken: its login is not the one open now. */
export function releaseMateTicketAhead(): void {
  page.__mateTicketAhead?.ticket.release();
  delete page.__mateTicketAhead;
}

/** The socket the boot entry opened at `url`, once, if it opened one there in time. */
export function mateSocketAhead(url: string): WebSocket | null {
  return page.__mateTicketAhead?.socket(url) ?? null;
}

/** Whether the boot entry opens the socket of `projectId`'s Mate: nobody else dials it ahead. */
export function mateSocketOpening(projectId: string): boolean {
  return page.__mateTicketAhead?.dials(projectId) ?? false;
}

/** The ticket asked ahead of `orgId`'s HQ at `address`, if the boot entry asked one. */
export function mateTicketAhead(address: string, orgId: string): MateTicketAhead | null {
  const asked = page.__mateTicketAhead ?? null;
  return asked !== null && asked.address === address && asked.orgId === orgId ? asked.ticket : null;
}
