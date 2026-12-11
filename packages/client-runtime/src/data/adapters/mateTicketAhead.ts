// @effect-diagnostics globalFetch:off globalTimers:off -- The page's boot entry runs before Effect is loaded: the browser's own fetch, clock and timer.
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
 * Imports nothing: HQ's stream ahead (`hqStreamAhead.ts`), which the boot entry runs, asks it with
 * the session it found kept.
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

const MATE_PATH = /^\/mate\/([^/]+)\/?$/u;
const CONVERSATION_PATH = /^\/([^/]+)\/[^/]+\/?$/u;
const IDENTITIES_KEY = "mate:identities:v1";
const OWNER_KEY = "zerops-mate.zerops-session-owner.v1";

/**
 * The project whose Mate the page at `pathname` opens: the Mate's page names it, a conversation's
 * page names its environment, which the Mates the account's last visit remembered name the project
 * of. `null` for any other page, or an environment nothing remembered.
 */
export function aheadMateProject(
  storage: Pick<Storage, "getItem">,
  pathname: string,
): string | null {
  try {
    const mate = MATE_PATH.exec(pathname)?.[1];
    if (mate !== undefined) return mate === "new" ? null : decodeURIComponent(mate);
    const environmentId = CONVERSATION_PATH.exec(pathname)?.[1];
    if (environmentId === undefined) return null;
    const owner = JSON.parse(storage.getItem(OWNER_KEY) ?? "null") as { userId?: unknown } | null;
    if (typeof owner?.userId !== "string" || owner.userId === "") return null;
    const remembered = JSON.parse(
      storage.getItem(`mate:account:${encodeURIComponent(owner.userId)}:${IDENTITIES_KEY}`) ??
        "null",
    ) as Record<string, { projectId?: unknown } | undefined> | null;
    const projectId = remembered?.[decodeURIComponent(environmentId)]?.projectId;
    return typeof projectId === "string" && projectId !== "" ? projectId : null;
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
}

/** A ticket asked ahead, and whose HQ and organization it is. */
interface AskedAhead {
  readonly address: string;
  readonly orgId: string;
  readonly ticket: MateTicketAhead;
}

/**
 * The ticket of the Mate the page opens, asked for now of the HQ at `address` with the session
 * `kept` for the organization the stored sign-in last showed (`keptHqStream`); `null` when the
 * page opens no remembered Mate.
 */
export function makeMateTicketAhead(
  address: string,
  kept: { readonly orgId: string; readonly session: string },
  host: TicketAheadHost,
): AskedAhead | null {
  const projectId = aheadMateProject(host.storage, host.pathname);
  if (projectId === null) return null;
  const asking = new AbortController();
  const answer = host
    .fetch(`${address}/api/mates/${encodeURIComponent(projectId)}/ticket`, {
      method: "POST",
      headers: { Accept: "application/json", Authorization: `Bearer ${kept.session}` },
      signal: asking.signal,
    })
    // A refusal or a failure is the client's own request's to hear: it asks again.
    .then(
      (response) => (response.ok ? response : ("refused" as const)),
      () => "failed" as const,
    );
  let taken = false;
  const release = () => {
    if (taken) return;
    taken = true;
    asking.abort();
  };
  host.setTimeout(release, UNTAKEN_MS);
  return {
    address,
    orgId: kept.orgId,
    ticket: {
      release,
      take: async (asked, session) => {
        if (taken || asked !== projectId || session !== kept.session) return null;
        taken = true;
        const answered = await answer;
        return typeof answered === "string" ? null : answered;
      },
    },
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
  kept: { readonly orgId: string; readonly session: string },
  storage: Pick<Storage, "getItem">,
  pathname: string,
): void {
  page.__mateTicketAhead ??= makeMateTicketAhead(address, kept, {
    storage,
    pathname,
    fetch: (url, init) => fetch(url, init),
    setTimeout: (run, ms) => setTimeout(run, ms),
  });
}

/** Gives the ticket the boot entry asked for up, untaken: its login is not the one open now. */
export function releaseMateTicketAhead(): void {
  page.__mateTicketAhead?.ticket.release();
}

/** The ticket asked ahead of `orgId`'s HQ at `address`, if the boot entry asked one. */
export function mateTicketAhead(address: string, orgId: string): MateTicketAhead | null {
  const asked = page.__mateTicketAhead ?? null;
  return asked !== null && asked.address === address && asked.orgId === orgId ? asked.ticket : null;
}
