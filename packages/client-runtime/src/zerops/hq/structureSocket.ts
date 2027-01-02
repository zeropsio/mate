/**
 * HQ's structure socket (`zeropsio/mate-hq:spec/live.md`): its address, who opens it and what it
 * says, shared by HQ's client and the boot entry's stream opened ahead (`hqStreamAhead.ts`).
 * Imports only types and the wire's number, so the boot entry stays small.
 *
 * @module zerops/hq/structureSocket
 */

import { HQ_WIRE_NUMBER } from "@t3tools/shared/hqWire";

import type { AddressNames } from "./addressNames.ts";

/**
 * The socket's `wire` is the page's one number, as its requests send it (`HQ_WIRE_NUMBER`). Raised
 * with a change to the wire that older clients cannot read. HQ closes a socket below its lowest served generation
 * `4426` (`HQ_STREAM_RELOAD_CLOSE`), and raises that generation only once the web of the new one
 * is live, so the reload it asks for lands on a web it serves. Generation 2 takes the values HQ
 * pushes for the scopes with positions, with no `retry` to ask them; generation 3 reads an
 * application's structure from `structure:<appId>` alone, so `app:<appId>` may leave it out;
 * generation 4 reads its open changes and the reader's asks from `changes:<appId>` alone;
 * generation 5 reads its release offer, the reader's Put live verdict and its problems from
 * `releases:<appId>` alone; generation 7 reads a Zerops environment's jobs and an application's
 * rollouts from its `app-deploys` scope alone, navigation carrying the environment's brief;
 * generation 8 reads what runs for a Mate from its `mate-detail` scope alone, navigation's
 * `mate:<projectId>` leaving its runs out; generation 9 reads a Mate's health from its
 * `mate-detail` alone, navigation saying only its `healthState`; generation 10 reads a Mate's
 * stage whole from its `mate-detail` (navigation's saying only `follows`, `may` and `behind`) and
 * the release offer's titles from the application's `app-detail` (`releaseSummary`); generation 11
 * reads a Mate's conversation rows in navigation slim (`NavigationConversationRow`: no revision, run
 * status, leases, mode or taken tasks, its agent only by its driver); generation 12 holds a Mate's stage or
 * lets it follow main by the Mate's own After merge (`PUT /api/mates/{projectId}/follow`);
 * generation 13 reads a Mate's `state`, `waitsOnViewer` and `unseen` from navigation's
 * `mate:<projectId>` alone; generation 14 names on a creation only whose access was changed by hand
 * (`access: {changes}`), and connects or creates a GitHub repository by `POST …/connects` alone;
 * generation 15 says on an access change what it changes from (`from`), and finds a service HQ
 * stopped by its id; generation 16 names in a press that deletes, replaces or disconnects the thing
 * its person saw (`seen`, an edit's `wordsMark`, a deletion's `seenRepos`); generation 20, the first the socket and
 * the requests say alike, reads a Mate's conversations from their rows alone.
 */

/** The scope of the organization's navigation, as an address names it. */
export const NAVIGATION_SCOPE = JSON.stringify({ kind: "navigation" });

/** The scope of an application's detail, as an address names it. */
export const appDetailScope = (appId: string): string =>
  JSON.stringify({ kind: "app-detail", appId });

/** Without it, HQ sends every message as text. */
const unpacks = typeof DecompressionStream === "function";

/** This module's types know no page, only what a script that drives one leaves on it. */
const page = globalThis as { readonly navigator?: { readonly webdriver?: boolean } };

/** HQ reads each scope named here from no position as the socket opens; the page asks it no more. */
const structureSocketUrl = (
  origin: string,
  query: Readonly<Record<string, string>>,
  scopes: ReadonlyArray<string>,
): string => {
  const asked = new URLSearchParams({ ...query, wire: String(HQ_WIRE_NUMBER) });
  if (unpacks) asked.set("pack", "gzip");
  // A script's browser is not one of the person's open ones: HQ leaves it out of that list.
  if (page.navigator?.webdriver) asked.set("driven", "1");
  for (const scope of scopes) asked.append("scope", scope);
  return `${origin.replace(/^http/u, "ws")}/api/structure/ws?${asked.toString()}`;
};

/** What a structure socket is opened with. */
export interface StructureSocketOpening {
  readonly url: string;
  readonly protocols: Array<string>;
}

/**
 * The opening for the session HQ issued at `origin`. The session goes in the protocol list,
 * because addresses are written to logs; HQ answers with the first name.
 */
export const openingBySession = (
  origin: string,
  session: string,
  scopes: ReadonlyArray<string> = [],
  /** What the page's address names: HQ says whether the session's organization holds it. */
  names: AddressNames | null = null,
): StructureSocketOpening => ({
  url: structureSocketUrl(origin, names === null ? {} : { names: JSON.stringify(names) }, scopes),
  protocols: ["mate-hq", session],
});

/** The opening for a ticket, after one by session never opened, which `after` tells HQ. */
export const openingByTicket = (
  origin: string,
  ticket: string,
  scopes: ReadonlyArray<string> = [],
): StructureSocketOpening => ({
  url: structureSocketUrl(origin, { ticket, after: "session" }, scopes),
  protocols: [],
});

/** What the holder of a structure socket hears. */
export interface StructureSocketHandlers {
  readonly open: () => void;
  readonly message: (data: string) => void;
  readonly close: (code: number) => void;
}

const unpacked = (data: ArrayBuffer): Promise<string> =>
  new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).text();

/**
 * Tells `on` what `socket` says, in the order HQ sent it: a message after a packed one waits
 * until that one is unpacked. A message that does not unpack closes the socket and ends the
 * messages, because the ones after it would be read with one missing.
 */
export function hearStructureSocket(socket: WebSocket, on: StructureSocketHandlers): void {
  socket.binaryType = "arraybuffer";
  let unreadable = false;
  /** The turn of the last message while any is still unpacking. */
  let last: Promise<void> | null = null;
  const queue = (turn: Promise<void>) => {
    last = turn;
    void turn.then(() => {
      if (last === turn) last = null;
    });
  };
  const inTurn = (tell: () => void) => {
    if (last === null) tell();
    else queue(last.then(tell));
  };
  const say = (text: string) => {
    if (!unreadable) on.message(text);
  };
  socket.addEventListener("open", () => on.open());
  socket.addEventListener("message", ({ data }: MessageEvent<string | ArrayBuffer>) => {
    if (typeof data === "string") return inTurn(() => say(data));
    queue(
      Promise.all([unpacked(data), last]).then(
        ([text]) => say(text),
        () => {
          unreadable = true;
          socket.close();
        },
      ),
    );
  });
  socket.addEventListener("close", ({ code }) => inTurn(() => on.close(code)));
}
