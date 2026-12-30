import { expect, it, vi } from "vite-plus/test";
import { browserStanding, type BrowserStanding } from "./hq/browserStanding.ts";
import { makeHqApi } from "./hq/client.ts";
import type { StructureSocketHandlers } from "./hq/structureSocket.ts";

const address = "https://hq.example";
const end = 3600000;
const known = { id: "here", known: true };
const doubted = { ...known, doubted: true };
const signal = new AbortController().signal;
const listen = { open() {}, message() {}, close() {} };
type Held = { token: string; expiresAtMs: number; proved?: boolean };

function page(initial: BrowserStanding | null = null, restored: Held | null = null) {
  const storage = new Map<string, string>();
  const standing = browserStanding(
    {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => void storage.set(key, value),
      removeItem: (key) => void storage.delete(key),
    },
    address,
  );
  if (initial) standing.keep(initial);
  if (initial?.doubted) standing.doubt();
  let kept = restored;
  let socket: StructureSocketHandlers;
  const refusedCalls = Promise.withResolvers<void>();
  let refusals = 0;
  const doors: Array<[boolean, boolean]> = [];
  const used: boolean[] = [];
  const state = {
    beforeRead: async () => {},
    now: 0,
    ended: 0,
    deleted: 0,
    lists: 0,
    current: true,
    refused: false,
    list: async (_signal: AbortSignal) => Response.json({ known: false, browsers: [] }),
    door: async (token: string, proof: boolean) =>
      Response.json({
        session: token,
        expiresAt: state.now === 0 ? "1970-01-01T01:00:00Z" : "1970-01-01T02:00:00Z",
        browser: proof ? known : { known: false },
      }),
    kept: () => kept,
    standing: standing.read,
    close: () => socket.close(4401),
    doors,
    used,
    refusedCalls: refusedCalls.promise,
  };
  const load = () =>
    makeHqApi({
      address,
      orgId: "org",
      now: () => state.now,
      isCurrent: () => state.current,
      reloadRequired() {},
      accessToken: async () => ({ token: "access", expiresAt: "2099-01-01T00:00:00Z" }),
      openSocket: (_url, protocols, on) => {
        used.push(protocols[1] === "session-2");
        socket = on;
        on.open();
        return { send() {}, close() {} };
      },
      browser: {
        prove: async () => ({ proof: true }),
        standing,
        ended: () => {
          state.ended++;
        },
      },
      kept: {
        read: () => kept,
        keep: ({ token, expiresAt, proved }) => {
          kept = {
            token,
            expiresAtMs: Date.parse(expiresAt),
            ...(proved === undefined ? {} : { proved }),
          };
        },
        forget: (token) => {
          if (kept?.token === token) kept = null;
        },
      },
      fetch: async (url, init) => {
        const bearer = new Headers(init?.headers).get("Authorization");
        switch (new URL(url).pathname) {
          case "/api/door": {
            const proof = JSON.parse(String(init?.body)).browser?.proof === true;
            doors.push([bearer !== null, proof]);
            return state.door("session-" + doors.length, proof);
          }
          case "/api/me/browsers":
            state.lists++;
            return state.list(init!.signal!);
          case "/api/session":
            if (init?.method === "DELETE" && bearer === "Bearer session-1") state.deleted++;
            return new Response(null, { status: 204 });
          default:
            if (state.refused && bearer === "Bearer old") {
              if (++refusals === 2) refusedCalls.resolve();
              await refusedCalls.promise;
              return Response.json({ code: "session_required" }, { status: 401 });
            }
            await state.beforeRead();
            used.push(bearer === "Bearer session-2");
            return Response.json({ apps: [], ungrouped: [] });
        }
      },
    });
  return Object.assign(state, { load });
}
const old = { token: "old", expiresAtMs: end };

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (answer.session !== token) → if (answer.session === token)
it("ZV-SESSIONMOVE: A renewal moves the waiting call, writes, tickets and sockets to the session HQ returned", async () => {
  const p = page();
  const api = p.load();
  await api.structure();
  p.now = end - 1;
  await api.structure();
  await api.updateMate("project", { face: "face" });
  await api.mateTicket("project");
  await api.openScopeSocket(listen, signal);
  expect(p.used.slice(1)).toEqual([true, true, true, true]);
  expect(p.kept()?.token === "session-2").toBe(true);
  expect(p.kept()?.expiresAtMs).toBe(2 * end);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | kept.proved !== true → kept.proved === true
it("ZV-RESTOREPROOF: HQ takes a kept session before one background proof and the next load skips that proof", async () => {
  const p = page(null, old);
  const answer = Promise.withResolvers<Response>();
  p.door = () => answer.promise;
  const api = p.load();
  const received = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  p.beforeRead = () => {
    received.resolve();
    return release.promise;
  };
  const first = api.structure();
  await received.promise;
  expect(p.doors).toHaveLength(0);
  release.resolve();
  await first;
  await api.structure();
  expect(p.doors).toEqual([[true, true]]);
  answer.resolve(
    Response.json({ session: "old", expiresAt: "1970-01-01T01:00:00Z", browser: known }),
  );
  await api.structure();
  await api.structure();
  expect(p.kept()?.proved).toBe(true);
  await p.load().structure();
  expect(p.doors).toHaveLength(1);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | browser.standing.doubt() → browser.standing.forget()
it("ZV-ORGEND: An early socket close checks the browser by id before naming it again", async () => {
  const p = page(known, { ...old, proved: true });
  p.list = async () => Response.json({ known: false, browsers: [{ id: "here" }] });
  const api = p.load();
  await api.openScopeSocket(listen, signal);
  p.close();
  await api.structure();
  expect(p.doors).toEqual([
    [false, false],
    [true, true],
  ]);
  expect(p.lists).toBe(1);
  expect(p.ended).toBe(0);
  expect(api.thisBrowser()).toEqual(known);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | browser?.ended(); → browser?.standing.doubt();
it("ZV-BROWSEREND: Two refused calls and a closed socket end one unnamed session and sign out once", async () => {
  const p = page(known, { ...old, proved: true });
  const api = p.load();
  await api.openScopeSocket(listen, signal);
  p.refused = true;
  const calls = [api.structure(), api.structure()];
  await p.refusedCalls;
  p.close();
  for (const result of await Promise.allSettled(calls))
    expect(result).toMatchObject({
      status: "rejected",
      reason: {
        kind: "refused",
        code: "browser_signed_out",
        message: "This browser was signed out from another one.",
      },
    });
  expect(p.doors).toEqual([[false, false]]);
  expect([p.deleted, p.ended]).toEqual([1, 1]);
  expect(p.kept()).toBeNull();
  expect(p.standing()).toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | AbortSignal.timeout(5_000) → AbortSignal.timeout(500)
it("ZV-LISTDOWN: A failed or timed out browser list leaves the unnamed session usable and doubt intact", async () => {
  const timeout = AbortSignal.timeout;
  const deadlines: number[] = [];
  const clock = new AbortController();
  AbortSignal.timeout = (ms) => {
    deadlines.push(ms);
    return clock.signal;
  };
  try {
    for (const status of [404, 401, 503, 0]) {
      const p = page(doubted);
      p.list = async () => {
        if (status) return new Response(null, { status });
        clock.abort();
        return new Promise<Response>(() => {});
      };
      await p.load().structure();
      expect(p.lists).toBe(1);
      expect(p.doors).toEqual([[false, false]]);
      expect(p.kept()?.proved).toBe(false);
      expect(p.standing()).toEqual(doubted);
      expect(p.ended).toBe(0);
    }
    expect(deadlines).toContain(5000);
  } finally {
    AbortSignal.timeout = timeout;
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | const check = named ? null : browserToCheck(thisBrowser()); → const check = null;
it("ZV-RELOADDOUBT: A kept unnamed session of a doubted browser is checked before it shows its key", async () => {
  const p = page(doubted, { ...old, proved: false });
  const api = p.load();
  await api.structure();
  await vi.waitFor(() => expect(p.ended).toBe(1));
  expect(p.doors).toEqual([[true, false]]);
  await expect(api.structure()).rejects.toMatchObject({ code: "browser_signed_out" });
  expect(p.doors).toHaveLength(1);
  expect(p.kept()).toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (input.isCurrent?.() === false) { → if (input.isCurrent === undefined) {
it("ZV-LATEVERDICT: A list that arrives after the account changes cannot sign out its replacement", async () => {
  const p = page({ ...known, known: false });
  p.list = async () => {
    p.current = false;
    return Response.json({ known: false, browsers: [] });
  };
  const result = await p
    .load()
    .structure()
    .catch((cause: unknown) => cause);
  expect(p.ended).toBe(0);
  expect(result).toMatchObject({ code: "account_changed" });
  expect(p.standing()).not.toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | now() < expiresAtMs → now() <= expiresAtMs
it("ZV-NATURALEND: A known browser proves itself directly after natural expiry", async () => {
  const p = page(known, { ...old, proved: true });
  const api = p.load();
  await api.openScopeSocket(listen, signal);
  p.now = end;
  p.close();
  expect(api.thisBrowser()?.doubted).not.toBe(true);
  await api.structure();
  expect(p.doors).toEqual([[false, true]]);
  expect(p.lists).toBe(0);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (session !== held) return; → if (session === null) return;
it("ZV-STALEPROOF: A late proof cannot replace the session opened after a socket closed", async () => {
  const p = page(known, old);
  const answer = Promise.withResolvers<Response>();
  const door = p.door;
  p.door = (token, proof) => (token === "session-1" ? answer.promise : door(token, proof));
  p.list = async () => Response.json({ known: false, browsers: [known] });
  const api = p.load();
  await api.openScopeSocket(listen, signal);
  await api.structure();
  expect(p.doors).toHaveLength(1);
  p.close();
  await api.structure();
  const replacement = p.kept();
  answer.resolve(
    Response.json({
      session: "late",
      expiresAt: "1970-01-01T01:00:00Z",
      browser: { id: "other", known: true },
    }),
  );
  await api.structure();
  await api.structure();
  expect(p.kept() === replacement).toBe(true);
  expect(p.standing()).toEqual(known);
});

// witness: packages/shared/src/hqBrowsers.ts | firstUsedAt: Schema.String → firstUsedAt: Schema.Number
it("ZV-BROWSERLIST: The browser list skips unreadable entries and keeps the remaining questions", async () => {
  const p = page();
  const row = {
    ...known,
    firstUsedAt: "2026-01-01",
    lastUsedAt: "2026-02-01",
    name: "Browser",
    number: "14",
    key: "example",
    code: "000000",
  };
  p.list = async () => Response.json({ this: "here", known: true, browsers: [known, row] });
  const api = p.load();
  const result = await api.browsers(signal);
  expect(result.browsers.length).toBe(1);
  expect(result.known && result.this === known.id).toBe(true);
  expect(
    JSON.stringify(result.browsers[0], Object.keys(row).sort()) ===
      JSON.stringify(row, Object.keys(row).sort()),
  ).toBe(true);
});
