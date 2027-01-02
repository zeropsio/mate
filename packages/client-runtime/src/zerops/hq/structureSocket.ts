/**
 * HQ's structure socket (`zeropsio/mate-hq:spec/live.md`): its address, who opens it and what it
 * says, shared by HQ's client and the boot entry's stream opened ahead (`hqStreamAhead.ts`).
 * Imports only types and the wire number, so the boot entry stays small.
 *
 * @module zerops/hq/structureSocket
 */

import { HQ_WIRE_NUMBER } from "@t3tools/shared/hqWire";

import type { AddressNames } from "./addressNames.ts";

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
