import { expect, it } from "vite-plus/test";

import { aheadMate, makeMateTicketAhead, type TicketAheadHost } from "./mateTicketAhead.ts";

const ADDRESS = "https://v1.test";
const NOW = Date.parse("2026-01-01T00:00:00Z");
const SESSION = "v2";

/**
 * The browser's storage as the sign-in keeps it: person v3 shows organization v4, whose HQ issued
 * `SESSION`; the last visit remembered the Mate of project v5 in environment v6.
 */
const signedIn: Pick<Storage, "getItem"> = {
  getItem: (key) =>
    ({
      "zerops-mate.zerops-session-owner.v1": JSON.stringify({ userId: "v3" }),
      "zerops-mate.zerops-selection.v1:v3": JSON.stringify({ userId: "v3", clientId: "v4" }),
      "mate:account:v3:hq-sessions.v1": JSON.stringify({
        [`v4:hq:${ADDRESS}`]: { token: SESSION, expiresAtEpochMs: NOW + 3_600_000 },
      }),
      "mate:account:v3:mate:identities:v1": JSON.stringify({
        v6: { projectId: "v5", groupId: "v15" },
        v16: { projectId: "v17" },
      }),
    })[key] ?? null,
};

// witness: packages/client-runtime/src/data/adapters/mateTicketAhead.ts | const projectId = nameOf(row?.projectId); → const projectId = environmentId!;
it("AD-AHEADMATE: a reload names the Mate it opens from its address: a Mate's page by its project, a conversation by the remembered Mate of its environment, each with the application it was remembered in, anything else none", () => {
  expect(
    ["/mate/v7", "/mate/v5", "/mate/new/v8", "/v6/v9", "/v16/v9", "/v10/v9", "/"].map((path) =>
      aheadMate(signedIn, path, "v3"),
    ),
  ).toEqual([
    { projectId: "v7", appId: null },
    { projectId: "v5", appId: "v15" },
    null,
    { projectId: "v5", appId: "v15" },
    { projectId: "v17", appId: null },
    null,
    null,
  ]);
});

// witness: packages/client-runtime/src/data/adapters/mateTicketAhead.ts | if (taken || asked !== projectId || session !== held.session) return null; → if (taken) return null;
it("AD-AHEADTICKET: the Mate's ticket asked while the app loads goes to HQ with the kept session and is handed once, only for its project and only to the client holding that session", async () => {
  const asked: Array<string> = [];
  const ahead = () => {
    const host: TicketAheadHost = {
      storage: signedIn,
      pathname: "/v6/v9",
      fetch: async (url, init) => {
        asked.push(`${init.method} ${url} ${new Headers(init.headers).get("Authorization")}`);
        return Response.json({ ticket: "v11", expiresIn: 60 });
      },
      setTimeout: () => undefined,
      socketUrl: (origin) => `${origin}/v14`,
      openSocket: () => {
        throw new Error("no origin answered: no socket");
      },
      nowMs: () => NOW,
    };
    return makeMateTicketAhead(ADDRESS, { userId: "v3", orgId: "v4", session: SESSION }, host)!
      .ticket;
  };
  const held = ahead();
  expect(await held.take("v12", SESSION)).toBeNull();
  const other = ahead();
  expect(await other.take("v5", "v13")).toBeNull();
  const mine = ahead();
  expect(await (await mine.take("v5", SESSION))?.json()).toEqual({ ticket: "v11", expiresIn: 60 });
  expect(await mine.take("v5", SESSION)).toBeNull();
  expect(asked).toEqual(Array(3).fill(`POST ${ADDRESS}/api/mates/v5/ticket Bearer ${SESSION}`));
});

/** The boot entry's host for HQ's answer naming `https://v15.test`, and the socket it makes there. */
function socketAhead(clock: { now: number }) {
  const socket = { readyState: 0 };
  const opened: Array<string> = [];
  const host: TicketAheadHost = {
    storage: signedIn,
    pathname: "/v6/v9",
    fetch: async () => Response.json({ ticket: "v11", expiresIn: 60, origin: "https://v15.test" }),
    setTimeout: () => undefined,
    socketUrl: (origin) => `${origin.replace(/^http/u, "ws")}/v14`,
    openSocket: (url) => {
      opened.push(url);
      return socket as unknown as WebSocket;
    },
    nowMs: () => clock.now,
  };
  const asked = makeMateTicketAhead(
    ADDRESS,
    { userId: "v3", orgId: "v4", session: SESSION },
    host,
  )!;
  /** The ticket taken: its answer comes with the socket made. */
  const answered = () => asked.ticket.take("v5", SESSION);
  return { socket, asked, opened, answered };
}

// witness: packages/client-runtime/src/data/adapters/mateTicketAhead.ts | await dial(response.clone()).catch(() => undefined); → void dial(response.clone());
it("AD-AHEADONESOCKET: the ticket is handed on with its socket already made, so the attempt that took it dials no second one", async () => {
  const ahead = socketAhead({ now: NOW });
  await ahead.answered();
  expect(ahead.asked.socket("wss://v15.test/v14")).toBe(ahead.socket);
});

// witness: packages/client-runtime/src/data/adapters/mateTicketAhead.ts | if (socketTaken || held === null || held.url !== url) return null; → if (held === null) return null;
it("AD-AHEADSOCKET: HQ's answer opens the Mate's socket at the origin it names, and only the attempt dialling that address takes it, once", async () => {
  const ahead = socketAhead({ now: NOW });
  await ahead.asked.ticket.take("v5", SESSION);
  expect(ahead.opened).toEqual(["wss://v15.test/v14"]);
  expect(ahead.asked.socket("wss://v16.test/v14")).toBeNull();
  expect([ahead.asked.dials("v5"), ahead.asked.dials("v6")]).toEqual([true, false]);
  expect(ahead.asked.socket("wss://v15.test/v14")).toBe(ahead.socket);
  expect(ahead.asked.socket("wss://v15.test/v14")).toBeNull();
  expect(ahead.asked.dials("v5")).toBe(false);
});

// witness: packages/client-runtime/src/data/adapters/mateTicketAhead.ts | host.nowMs() - held.madeAtMs < SOCKET_HELD_MS; → true;
it("AD-AHEADSOCKETAGE: the socket is handed over under 4 s from its making, open or not, since the Mate's 5 s for a ticket runs from its upgrade after it", async () => {
  const clock = { now: NOW };
  const young = socketAhead(clock);
  await young.asked.ticket.take("v5", SESSION);
  young.socket.readyState = 1;
  clock.now += 3_999;
  expect(young.asked.socket("wss://v15.test/v14")).toBe(young.socket);
  clock.now = NOW;
  const old = socketAhead(clock);
  await old.asked.ticket.take("v5", SESSION);
  clock.now += 4_000;
  expect(old.asked.socket("wss://v15.test/v14")).toBeNull();
});
