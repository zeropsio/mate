import { expect, it } from "vite-plus/test";

import { makeHqStreamAhead, type StreamAheadHost } from "./hqStreamAhead.ts";

const ADDRESS = "https://v1.test";
const NOW = Date.parse("2026-01-01T00:00:00Z");
const SESSION = "v2";

/** The browser's storage as the sign-in keeps it: person v3 shows organization v4, whose HQ issued `SESSION`. */
const signedIn: Pick<Storage, "getItem"> = {
  getItem: (key) =>
    ({
      "zerops-mate.zerops-session-owner.v1": JSON.stringify({ userId: "v3" }),
      "zerops-mate.zerops-selection.v1:v3": JSON.stringify({ userId: "v3", clientId: "v4" }),
      "mate:account:v3:hq-sessions.v1": JSON.stringify({
        [`v4:hq:${ADDRESS}`]: { token: SESSION, expiresAtEpochMs: NOW + 3_600_000 },
      }),
    })[key] ?? null,
};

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

/** A stream opened ahead, its socket and what that socket was opened with. */
function openedAhead() {
  const socket = browserSocket();
  let asked = { url: "", protocols: [] as ReadonlyArray<string> };
  const host: StreamAheadHost = {
    storage: signedIn,
    openSocket: (url, protocols) => {
      asked = { url, protocols };
      return socket as unknown as WebSocket;
    },
    nowEpochMs: () => NOW,
    setTimeout: () => undefined,
  };
  const { stream } = makeHqStreamAhead(ADDRESS, host)!;
  return { stream, socket, asked: () => asked };
}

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

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | if (session !== kept.session || lost) { → if (lost) {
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

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | openingBySession(address, kept.session, [NAVIGATION_SCOPE]) → openingBySession(address, kept.session)
it("AD-NAV-AHEAD: HQ's stream opened while the app loads asks for its organization's navigation in its address, and says so to the client that takes it; breaks: HQ's first answer, its slowest, waits for the app's code before it is even asked", () => {
  const held = openedAhead();
  expect(new URL(held.asked().url).searchParams.getAll("scope")).toEqual(['{"kind":"navigation"}']);
  expect(held.stream.take(SESSION, client().on)?.navigationAsked).toBe(true);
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
