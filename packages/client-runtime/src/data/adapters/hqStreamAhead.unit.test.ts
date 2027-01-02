import { HQ_WIRE_NUMBER } from "@t3tools/shared/hqWire";

import { publicKey } from "../../zerops/hq/browserKey.ts";
import { endIssuedSession } from "./issuedSessions.ts";
import { makeMateTicketAhead } from "./mateTicketAhead.ts";
import { expect, it } from "vite-plus/test";

import {
  openHqStreamAhead,
  hqStreamAhead,
  releaseHqStreamAhead,
  applicationAhead,
  keptHqSession,
  keptOwner,
  makeHqDoorAhead,
  makeHqStreamAhead,
  organizationAhead,
  type DoorAhead,
  type StreamAheadHost,
} from "./hqStreamAhead.ts";

const ADDRESS = "https://v1.test";
const NOW = Date.parse("2026-01-01T00:00:00Z");
const SESSION = "v2";

/** The browser's storage as the sign-in keeps it: person v3 of organizations v4 and v5, `kept` beside it. */
const browser = (kept: Record<string, unknown> = {}): Pick<Storage, "getItem"> => ({
  getItem: (key) =>
    JSON.stringify(
      {
        "zerops-mate.zerops-session-owner.v1": { userId: "v3" },
        "mate:account:v3:mate:person:v1": {
          id: "v3",
          clientUserList: [
            { id: "v6", clientId: "v4", status: "ACTIVE" },
            { id: "v7", clientId: "v5", status: "ACTIVE" },
          ],
        },
        "mate:account:v3:hq-sessions.v1": {
          [`v4:hq:${ADDRESS}`]: { token: SESSION, expiresAtEpochMs: NOW + 3_600_000 },
        },
        ...kept,
      }[key] ?? null,
    ),
});
const selected = (clientId: string) => ({
  "zerops-mate.zerops-selection.v1:v3": { userId: "v3", clientId },
});

/** A socket driven as the browser would. */
function browserSocket() {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const socket = {
    readyState: 0,
    closed: false,
    sent: [] as Array<string>,
    addEventListener: (type: string, listener: (event: unknown) => void) =>
      void listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    send: (data: string) => void socket.sent.push(data),
    close: () => {
      socket.closed = true;
    },
    emit: (type: string, event: unknown = {}) => {
      if (type === "open") socket.readyState = 1;
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
  return socket;
}

/** A page a stream is opened ahead on: its socket and what that socket was opened with. */
function page() {
  const socket = browserSocket();
  let asked = { url: "", protocols: [] as ReadonlyArray<string> };
  const host: StreamAheadHost = {
    openSocket: (url, protocols) => {
      asked = { url, protocols };
      return socket as unknown as WebSocket;
    },
    setTimeout: () => undefined,
  };
  return { host, socket, asked: () => asked };
}

/** A stream opened ahead with the kept session. */
function openedAhead() {
  const { host, ...rest } = page();
  return { ...rest, stream: makeHqStreamAhead(ADDRESS, SESSION, host) };
}

/** A stream opened ahead through HQ's door, which answers when the case says so. */
function doorAhead(keptSession: (orgId: string) => string | null = () => null) {
  const { host, ...rest } = page();
  const ended: Array<string> = [];
  let answer!: (door: DoorAhead | null) => void;
  const door = new Promise<DoorAhead | null>((resolve) => (answer = resolve));
  const endSession = (session: string) => void ended.push(session);
  const stream = makeHqDoorAhead(ADDRESS, door, { ...host, endSession, keptSession });
  return { ...rest, stream, ended, answer };
}
const DOOR: DoorAhead = { session: SESSION, expiresAt: "2026-01-01T06:00:00Z", orgId: "v4" };

/** `text` as HQ packs a large message. */
const packed = (text: string) =>
  new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();

/** What a client hears of the socket it took, in order. */
function client() {
  const heard: Array<string> = [];
  return {
    heard,
    on: {
      open: () => void heard.push("open"),
      message: (data: string) => void heard.push(`message ${data}`),
      close: (code: number) => void heard.push(`close ${code}`),
    },
  };
}

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | if (held === stream.session && !stream.lost()) return stream.hand(on); → if (!stream.lost()) return stream.hand(on);
it("AD72: HQ's stream opened while the app loads is handed only to the client holding the session it was opened with, with everything received meanwhile in order; another session gets nothing and the socket closes", () => {
  const held = openedAhead();
  held.socket.emit("open");
  held.socket.emit("message", { data: "v8" });
  held.socket.emit("message", { data: "v9" });
  const holder = client();
  expect(held.stream.take(SESSION, holder.on)).not.toBeNull();
  held.socket.emit("message", { data: "v10" });
  expect(holder.heard).toEqual(["open", "message v8", "message v9", "message v10"]);

  const other = openedAhead();
  other.socket.emit("open");
  const stranger = client();
  expect(other.stream.take("v11", stranger.on)).toBeNull();
  expect(other.socket.closed).toBe(true);
  expect(stranger.heard).toEqual([]);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | [NAVIGATION_SCOPE, ...(appId === null ? [] : [appDetailScope(appId)])], → [...(appId === null ? [] : [appDetailScope(appId)])],
it("AD-NAV-AHEAD: HQ's stream opened while the app loads asks for its organization's navigation in its address, and says so to the client that takes it; breaks: HQ's first answer, its slowest, waits for the app's code before it is even asked", () => {
  const held = openedAhead();
  expect(new URL(held.asked().url).searchParams.getAll("scope")).toEqual(['{"kind":"navigation"}']);
  expect(held.stream.take(SESSION, client().on)?.navigationAsked).toBe(true);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | ...(appId === null ? {} : { detailAsked: appId }), → ...{},
it("AD-DETAIL-AHEAD: Where the address opens a remembered Mate, HQ's stream opened while the app loads asks its application's detail beside the navigation, and says which to the client that takes it; breaks: an opened conversation keeps its words out of sight until the app's code asked HQ for its changes' cards", () => {
  const { host, asked } = page();
  const stream = makeHqStreamAhead(ADDRESS, SESSION, host, null, "v12");
  expect(new URL(asked().url).searchParams.getAll("scope")).toEqual([
    '{"kind":"navigation"}',
    '{"kind":"app-detail","appId":"v12"}',
  ]);
  expect(stream.take(SESSION, client().on)?.detailAsked).toBe("v12");
});

// witness: packages/client-runtime/src/zerops/hq/structureSocket.ts | protocols: ["mate-hq", session], → protocols: ["mate-hq"],
it("AD-SESSION-APART: HQ's socket is opened with the session beside its address, never in it; breaks: a proxy's log of addresses holds a session anyone reading it can use", () => {
  const { url, protocols } = openedAhead().asked();
  expect(protocols).toEqual(["mate-hq", SESSION]);
  expect(url).not.toContain(SESSION);
});

// witness: packages/client-runtime/src/zerops/hq/structureSocket.ts | else queue(last.then(tell)); → else tell();
it("AD-PACKED: What HQ sends after a packed message, its close included, is heard after that message; breaks: a small change lands before the whole it changes, and the page keeps the old value", async () => {
  const held = openedAhead();
  const { heard, on } = client();
  const large = await packed("v8");
  await new Promise<void>((resolve) => {
    held.stream.take(SESSION, {
      ...on,
      close: (code) => {
        on.close(code);
        resolve();
      },
    });
    held.socket.emit("message", { data: large });
    held.socket.emit("message", { data: "v9" });
    held.socket.emit("close", { code: 4410 });
  });
  expect(heard).toEqual(["message v8", "message v9", "close 4410"]);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | if (answered.orgId !== orgId) { → if (answered.orgId === "") {
it("AD-DOOR-AHEAD: The session HQ's door answered while the app loads goes once to the client of the organization it opened, which then takes the socket opened with it; another organization's client gets neither, and the session is ended; breaks: a person sees one organization's menu under another's name", async () => {
  const mine = doorAhead();
  mine.answer(DOOR);
  expect(await mine.stream.enter?.("v4")).toEqual(DOOR);
  expect(await mine.stream.enter?.("v4")).toBeNull();
  expect(mine.stream.take(SESSION, client().on)).not.toBeNull();
  mine.stream.release();
  expect([mine.asked().protocols, mine.socket.closed, mine.ended]).toEqual([
    ["mate-hq", SESSION],
    false,
    [],
  ]);

  const other = doorAhead();
  other.answer(DOOR);
  expect(await other.stream.enter?.("v5")).toBeNull();
  expect(other.stream.take(SESSION, client().on)).toBeNull();
  expect([other.socket.closed, other.ended]).toEqual([true, [SESSION]]);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | makeHqStreamAhead(address, kept ?? answer.session, host, null, appId) → makeHqStreamAhead(address, answer.session, host, null, appId)
it("AD-DOOR-KEPT: A door that opens an organization whose session the browser keeps gives the socket opened with that session, and its own is ended; breaks: a link to a person's other organization opens HQ's connection twice", async () => {
  const back = doorAhead((orgId) => (orgId === "v4" ? "v20" : null));
  back.answer(DOOR);
  expect(await back.stream.enter?.("v4")).toBeNull();
  expect(back.asked().protocols).toEqual(["mate-hq", "v20"]);
  expect(back.stream.take("v20", client().on)).not.toBeNull();
  expect([back.socket.closed, back.ended]).toEqual([false, [SESSION]]);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | if (given) return end(); → if (given) return;
it("AD-DOOR-UNTAKEN: A door that answers after its opening was given up opens no socket, and the session it issued is ended; breaks: a person who signs out while the page opens leaves a session signed in at HQ", async () => {
  const late = doorAhead();
  late.stream.release();
  late.answer(DOOR);
  expect(await late.stream.enter?.("v4")).toBeNull();
  expect([late.asked().url, late.ended]).toEqual(["", [SESSION]]);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | preferredClientId: addressed, → preferredClientId: null,
it("AD-ORG-AHEAD: The organization opened ahead is the one the app will show: the address's, else the chosen one; with several and none chosen it opens none, and with none known HQ's door says it; breaks: the page opens one organization's connection and shows another", () => {
  const ahead = (kept: Record<string, unknown>, addressed: string | null = null) =>
    organizationAhead(browser(kept), "v3", addressed);
  expect(ahead(selected("v4"), "v5")).toEqual({ kind: "named", orgId: "v5" });
  expect(ahead(selected("v5"))).toEqual({ kind: "named", orgId: "v5" });
  expect(ahead({})).toEqual({ kind: "choose" });
  expect(ahead({ "mate:account:v3:mate:person:v1": null })).toEqual({ kind: "only" });
});

// witness: packages/client-runtime/src/zerops/accountScope.ts | (organization) => organization.id === input.storedClientId, → (organization) => organization.membershipId === input.storedClientId,
it("AD-ORG-AHEAD-BACK: A person removed from the organization they had open and invited back, which gives their membership a new id, has that organization opened; breaks: they meet their other, empty organization and the work they came back to seems gone", () => {
  const storage = browser({
    "zerops-mate.zerops-selection.v1:v3": { userId: "v3", clientId: "v5", clientUserId: "v1" },
  });
  expect(organizationAhead(storage, "v3", null)).toEqual({ kind: "named", orgId: "v5" });
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | nowEpochMs + SESSION_LEAD_MS >= expiresAtEpochMs → nowEpochMs >= expiresAtEpochMs
it("AD-SESSION-KEPT: The session opened with ahead is the kept person's own for that organization, with at least a quarter of an hour left; breaks: a connection opens with a session that ends under it", () => {
  const storage = browser();
  expect(keptOwner(storage)).toBe("v3");
  expect(keptHqSession(storage, ADDRESS, "v3", "v4", NOW)).toBe(SESSION);
  expect(keptHqSession(storage, ADDRESS, "v3", "v5", NOW)).toBeNull();
  expect(keptHqSession(storage, ADDRESS, "v3", "v4", NOW + 2_760_000)).toBeNull();
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | frame.type === "address" && frame.held === false → frame.type === "address" && frame.held === true
it("AD-ADDRESS-ELSEWHERE: A connection opened with a kept session asks HQ of what the page's address names, and hears when its organization does not hold it; one that holds it, or that HQ says nothing of, stays; breaks: a link to a conversation of a person's other organization opens in the wrong one and is not found", async () => {
  const heardOf = async (frame: string | null) => {
    const { host, socket, asked } = page();
    const stream = makeHqStreamAhead(ADDRESS, SESSION, host, { projectId: "v12" });
    socket.emit("open");
    if (frame !== null) socket.emit("message", { data: frame });
    if (stream.elsewhere()) await stream.foundElsewhere;
    return [new URL(asked().url).searchParams.get("names"), stream.elsewhere()];
  };
  expect(await heardOf('{"held":false,"type":"address"}')).toEqual(['{"projectId":"v12"}', true]);
  expect(await heardOf('{"held":true,"type":"address"}')).toEqual(['{"projectId":"v12"}', false]);
  expect(await heardOf(null)).toEqual(['{"projectId":"v12"}', false]);
  expect(new URL(openedAhead().asked().url).searchParams.has("names")).toBe(false);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | ? names.appId → ? null
it("AD-APPAHEAD: An address that names an application says whose detail the page asks of HQ ahead of the app's code; breaks: a project's page asks for its own project only after the whole menu came.", () => {
  const app = "11111111-1111-4111-8111-111111111111";
  const { getItem } = browser();
  expect(applicationAhead({ getItem }, `/group/${app}/settings`, "v3")).toBe(app);
  expect(applicationAhead({ getItem }, `/change/${app}/r/1`, "v3")).toBe(app);
  expect(applicationAhead({ getItem }, "/zerops", "v3")).toBeNull();
});

// witness: packages/client-runtime/src/data/adapters/issuedSessions.ts | end.method === "DELETE" → end.method === "POST"
it("AD-WIREBOUNDARY: The structure socket says the page's one number, the same its requests say, and a Mate logout receives no HQ header; breaks: HQ refusing older pages refuses the newest one too, and it reloads without end", () => {
  const before = globalThis.fetch;
  const wires: Array<string | null> = [];
  try {
    globalThis.fetch = async (_, init) => {
      wires.push(new Headers(init?.headers).get("X-HQ-Wire"));
      return new Response();
    };
    endIssuedSession({
      url: "https://mate.invalid/api/auth/logout",
      method: "POST",
      token: SESSION,
    });
    expect(wires).toEqual([null]);
    expect(new URL(openedAhead().asked().url).searchParams.get("wire")).toBe(
      String(HQ_WIRE_NUMBER),
    );
  } finally {
    globalThis.fetch = before;
  }
});

// witness: packages/client-runtime/src/data/adapters/mateTicketAhead.ts | hqRequest({ → ({
it("AD-AHEADWIRE: The early ticket and HQ session end carry the same number as the door and withdrawal", async () => {
  const before = globalThis.fetch;
  const wires: Array<string | null> = [];
  try {
    globalThis.fetch = async (_, init) => {
      wires.push(new Headers(init?.headers).get("X-HQ-Wire"));
      return Response.json({ ticket: "t", expiresIn: 60 });
    };
    const key = await publicKey();
    const storage = browser({
      ...selected("v4"),
      "mate:account:v3:hq-sessions.v1": {},
      "mate:account:v3:hq-browsers.v1": {
        [ADDRESS]: { id: "old", known: true, key, at: Number.MAX_SAFE_INTEGER },
      },
    });
    const ticket = globalThis.fetch;
    globalThis.fetch = async (_, init) => {
      wires.push(new Headers(init?.headers).get("X-HQ-Wire"));
      return Response.json({ ...DOOR, browser: { id: "new" } });
    };
    openHqStreamAhead(
      {
        hqOrigin: ADDRESS,
        browserName: "browser",
        storage,
        pathname: "/",
        addressed: "v4",
        names: null,
        appVersion: "1",
        hosted: true,
      },
      "v3",
      { accessToken: "a", expiresAt: DOOR.expiresAt },
    );
    await hqStreamAhead(ADDRESS, "v4", "v3")?.enter?.("v4");
    releaseHqStreamAhead("v3");
    globalThis.fetch = ticket;
    const ahead = makeMateTicketAhead(
      ADDRESS,
      { userId: "v3", orgId: "v4", session: SESSION },
      {
        storage: browser(),
        pathname: "/mate/v5",
        nowMs: () => NOW,
        setTimeout: () => undefined,
        fetch: globalThis.fetch,
        socketUrl: (origin) => origin,
        openSocket: () => {
          throw new Error("No socket");
        },
      },
    );
    await ahead?.ticket.take("v5", SESSION);
    endIssuedSession({ url: ADDRESS + "/api/session", method: "DELETE", token: SESSION });
    expect(wires).toEqual(["20", "20", "20", "20"]);
  } finally {
    globalThis.fetch = before;
  }
});
