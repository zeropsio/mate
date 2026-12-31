import { expect, it } from "vite-plus/test";
import { publicKey } from "./hq/browserKey.ts";
import { browserStanding, type BrowserStanding } from "./hq/browserStanding.ts";
import { makeHqApi } from "./hq/client.ts";
import type { StructureSocketHandlers } from "./hq/structureSocket.ts";

const address = "https://hq.example";
const end = 3600000;
const known = { id: "here", known: true, key: "original", at: 0 };
const doubted = { ...known, doubted: true };
const signal = new AbortController().signal;
const listen = { open() {}, message() {}, close() {} };
type Held = { token: string; expiresAtMs: number; browserId?: string };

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
    press: async (_init: RequestInit) => new Response(null, { status: 204 }),
    beforeRead: async () => {},
    key: known.key as string | null,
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
    stand: standing.keep,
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
        userId: "person",
        key: async () => state.key,
        prove: async () => (state.key === null ? {} : { proof: true, key: state.key }),
        standing,
        ended: () => {
          state.ended++;
        },
      },
      kept: {
        read: () => kept,
        keep: ({ token, expiresAt, browserId }) => {
          kept = {
            token,
            expiresAtMs: Date.parse(expiresAt),
            ...(browserId === undefined ? {} : { browserId }),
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
          case "/api/me/browsers/phone/confirm":
          case "/api/me/browsers/phone":
            return state.press(init!);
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
const replacement = (token: string) =>
  Response.json({
    session: token,
    expiresAt: "2099-01-01T00:00:00Z",
    browser: { id: "phone", known: false, code: "019067" },
  });

async function moved(expired: boolean) {
  const p = page();
  const api = p.load();
  await api.openScopeSocket(listen, signal);
  await api.structure();
  p.now = expired ? end : end - 1;
  if (expired) p.close();
  p.door = async (token) => replacement(token);
  const cleanup: boolean[] = [];
  p.press = async (init) => {
    cleanup.push(
      init.method === "DELETE" &&
        !!init.signal &&
        new Headers(init.headers).get("Authorization") === "Bearer session-2",
    );
    throw new TypeError("Offline");
  };
  const result = await api.structure().then(
    () => null,
    (cause: unknown) => cause,
  );
  expect(result).toMatchObject({ code: "browser_signed_out" });
  expect(cleanup).toEqual([true]);
  expect(p.used.includes(true)).toBe(false);
  expect(p.ended).toBe(1);
  expect(p.kept()).toBeNull();
  await expect(api.structure()).rejects.toMatchObject({ code: "browser_signed_out" });
}

const old = { token: "old", expiresAtMs: end };

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (answer.session !== token) → if (answer.session === token)
it("ZV-SESSIONMOVE: A renewal moves calls and sockets to the issued session unless HQ replaces the same key’s browser", async () => {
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
  await moved(false);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | needsProof = browser !== undefined; → needsProof = browser === undefined;
it("ZV-RESTOREPROOF: HQ takes a kept session before background proof and only a matching browser and key skip that proof", async () => {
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
  expect(p.kept()?.browserId).toBe(known.id);
  await p.load().structure();
  expect(p.doors).toHaveLength(1);
  p.key = "replacement";
  const fresh = p.load();
  const late = Promise.withResolvers<Response>();
  const changed: string[] = [];
  fresh.onBrowserChange(() => changed.push(fresh.thisBrowser()?.id ?? ""));
  p.door = () => late.promise;
  await fresh.structure();
  expect(fresh.thisBrowser() === null).toBe(true);
  await new Promise((resolve) => setImmediate(resolve));
  expect(p.doors).toHaveLength(2);
  late.resolve(replacement("session-2"));
  await new Promise((resolve) => setImmediate(resolve));
  await fresh.structure();
  expect(p.used.at(-1)).toBe(true);
  expect(fresh.thisBrowser()?.id).toBe("phone");
  expect(changed).toEqual(["phone"]);
  const otherOrg = page(known, { ...old, browserId: "elsewhere" });
  await otherOrg.load().structure();
  await new Promise((resolve) => setImmediate(resolve));
  expect(otherOrg.doors).toEqual([[true, true]]);
  const another = page({ ...known, known: false }, { ...old, browserId: known.id });
  another.key = "new";
  another.door = async (token) => replacement(token);
  const reopened = another.load();
  await reopened.structure();
  await new Promise((resolve) => setImmediate(resolve));
  expect(another.doors).toEqual([[true, true]]);
  expect(reopened.thisBrowser()?.id).toBe("phone");
  expect(p.ended).toBe(0);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | browser.standing.doubt() → browser.standing.forget()
it("ZV-ORGEND: An early socket close checks the browser by id before naming it again", async () => {
  const p = page(known, { ...old, browserId: known.id });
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
  expect(api.thisBrowser()).toEqual({ id: known.id, known: true });
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | browser?.ended(); → browser?.standing.doubt();
it("ZV-BROWSEREND: Two refused calls and a closed socket end one unnamed session and sign out once", async () => {
  const p = page(known, { ...old, browserId: known.id });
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
        message: "You signed this browser out from another one.",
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
      expect(p.kept()?.browserId).toBeUndefined();
      expect(p.kept()).not.toBeNull();
      expect(p.standing()).toEqual(doubted);
      expect(p.ended).toBe(0);
    }
    expect(deadlines).toContain(5000);
  } finally {
    AbortSignal.timeout = timeout;
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | const check = visible ? null : browserToCheck(before, heldKey); → const check = null;
it("ZV-RELOADDOUBT: A kept unnamed session of a doubted browser is checked before it shows its key", async () => {
  const p = page(doubted, old);
  const api = p.load();
  await api.structure();
  await new Promise((resolve) => setImmediate(resolve));
  expect(p.ended).toBe(1);
  expect(p.doors).toEqual([[true, false]]);
  await expect(api.structure()).rejects.toMatchObject({ code: "browser_signed_out" });
  expect(p.doors).toHaveLength(1);
  expect(p.kept()).toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (input.isCurrent?.() === false) { → if (input.isCurrent === undefined) {
it("ZV-LATEVERDICT: A list that arrives or fails after the account changes cannot sign out its replacement", async () => {
  for (const status of [200, 503]) {
    const p = page({ ...known, known: false });
    p.list = async () => {
      p.current = false;
      return Response.json({ known: false, browsers: [] }, { status });
    };
    const result = await p
      .load()
      .structure()
      .catch((cause: unknown) => cause);
    expect(p.ended).toBe(0);
    expect(result).toMatchObject({ code: "account_changed" });
    expect(p.standing()).not.toBeNull();
    expect(p.kept()).toBeNull();
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | now() < expiresAtMs → now() <= expiresAtMs
it("ZV-NATURALEND: A known browser proves itself directly after natural expiry and rejects a replaced id within 60 days", async () => {
  const p = page(known, { ...old, browserId: known.id });
  const api = p.load();
  await api.openScopeSocket(listen, signal);
  p.now = end;
  p.close();
  expect(api.thisBrowser()?.doubted).not.toBe(true);
  expect(await api.structure().catch((cause: unknown) => cause)).toMatchObject({ apps: [] });
  expect(p.doors).toEqual([[false, true]]);
  expect(p.lists).toBe(0);
  await moved(true);
  const expired = page(known);
  expired.now = 60 * 86_400_000;
  expired.door = async (token) => replacement(token);
  const after = expired.load();
  await after.structure();
  expect(after.thisBrowser()?.id).toBe("phone");
  expect(expired.ended).toBe(0);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (late) void send( → if (!late) void send(
it("ZV-STALEPROOF: A late proof cannot replace the session opened after a socket closed and withdraws the browser it made", async () => {
  const p = page(known, old);
  const answer = Promise.withResolvers<Response>();
  const door = p.door;
  p.door = (token, proof) => (token === "session-1" ? answer.promise : door(token, proof));
  p.list = async () => Response.json({ known: false, browsers: [known] });
  const api = p.load();
  await api.openScopeSocket(listen, signal);
  await api.structure();
  expect(p.doors).toHaveLength(1);
  const withdrawn: string[] = [];
  p.press = async (init) => {
    withdrawn.push(init.method + " " + new Headers(init.headers).get("Authorization"));
    return new Response(null, { status: 204 });
  };
  p.close();
  await api.structure();
  const replacement = p.kept();
  answer.resolve(
    Response.json({
      session: "late",
      expiresAt: "1970-01-01T01:00:00Z",
      browser: { id: "phone", known: true },
    }),
  );
  await api.structure();
  await api.structure();
  expect(withdrawn).toEqual(["DELETE Bearer late"]);
  expect(p.kept() === replacement).toBe(true);
  expect(p.standing()).toEqual({ ...known, signedOutAt: "" });
});

// witness: packages/shared/src/hqBrowsers.ts | firstUsedAt: Schema.String → firstUsedAt: Schema.Number
it("ZV-BROWSERLIST: The browser list skips unreadable entries and keeps the remaining questions", async () => {
  const p = page();
  const row = {
    id: known.id,
    known: known.known,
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

const shown = { id: "phone", key: "sample", number: "14", code: "019067" };

// witness: packages/client-runtime/src/zerops/hq/client.ts | mate-browser-yes-v1 → mate-browser-door-v1
it("ZV-BROWSERYES: Confirmation signs the person, both keys and the number with this browser's private key", async () => {
  const p = page(known, { ...old, browserId: known.id });
  const own = (await publicKey())!;
  const key = await crypto.subtle.importKey(
    "raw",
    Buffer.from(own, "base64url"),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  let verified = false;
  p.press = async (init) => {
    const { signature } = JSON.parse(String(init.body));
    verified =
      init.method === "POST" &&
      (await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        key,
        Buffer.from(signature, "base64url"),
        new TextEncoder().encode(`mate-browser-yes-v1|person|${own}|sample|14`),
      ));
    return new Response(null, { status: 204 });
  };
  await p.load().confirmBrowser(shown.id, shown);
  expect(verified).toBe(true);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | expected !== code → expected === code
it("ZV-BROWSERCOMPARE: A changed key, number or browser stops confirmation before signing or calling HQ", async () => {
  const p = page(known);
  const api = p.load();
  const sign = crypto.subtle.sign;
  let signed = 0;
  crypto.subtle.sign = (...args) => {
    signed++;
    return sign.call(crypto.subtle, ...args);
  };
  try {
    for (const changed of [{ key: "other" }, { number: "15" }, { id: "other" }]) {
      const result = await api
        .confirmBrowser(shown.id, { ...shown, ...changed })
        .catch((cause: unknown) => cause);
      expect(result).toMatchObject({
        code: "browser_code_changed",
        message: "The code changed. Compare it again.",
      });
    }
    expect(signed).toBe(0);
    expect(p.doors.length).toBe(0);
  } finally {
    crypto.subtle.sign = sign;
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | sessionPolicy === "browser" → sessionPolicy === "no-retry"
it("ZV-BROWSERPROOF: Confirm and sign out renew an unproven session once and a second refusal asks for a reload", async () => {
  for (const confirm of [true, false]) {
    for (const again of [true, false]) {
      const p = page(known, { ...old, browserId: known.id });
      const api = p.load();
      const calls: boolean[] = [];
      p.press = async (init) => {
        calls.push(
          init.method === (confirm ? "POST" : "DELETE") &&
            new Headers(init.headers).get("Authorization") ===
              (calls.length ? "Bearer session-1" : "Bearer old"),
        );
        return calls.length === 1 || again
          ? Response.json({ code: "browser_unproven" }, { status: 403 })
          : new Response(null, { status: 204 });
      };
      const result = confirm ? api.confirmBrowser(shown.id, shown) : api.endBrowser(shown.id);
      if (again)
        await expect(result).rejects.toMatchObject({ message: "Reload Mate here to confirm it" });
      else await result;
      expect(p.doors).toEqual([[true, true]]);
      expect(calls).toEqual([true, true]);
    }
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | saved.id === id && key === saved.key → key === saved.key
it("ZV-TABKEY: A kept session of the browser before a new key proves itself though another tab already did", async () => {
  const p = page(known, { ...old, browserId: known.id });
  p.key = "new";
  p.beforeRead = async () => p.stand({ id: "phone", known: false, key: "new", at: 2 });
  p.list = async () => Response.json({ known: false, browsers: [{ id: "phone" }] });
  p.door = async (token) => replacement(token);
  const api = p.load();
  await api.structure();
  await new Promise((resolve) => setImmediate(resolve));
  expect(p.doors).toEqual([
    [true, false],
    [true, true],
  ]);
  expect(api.thisBrowser()?.id).toBe("phone");
  expect(p.ended).toBe(0);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (list === "unread" || !heldKey) return answer; → if (list === "unread") return answer;
it("ZV-KEYSTALL: A browser whose key does not come stays in unnamed and keeps its doubt", async () => {
  const p = page(doubted);
  p.key = null;
  const api = p.load();
  await api.structure();
  expect(p.doors).toEqual([[false, false]]);
  expect(p.standing()).toEqual(doubted);
  expect(p.ended).toBe(0);
});

// witness: packages/client-runtime/src/zerops/hq/browserStanding.ts | known < 100 → known <= 100
it("ZV-LISTDOUBT: An old standing or a full list cannot establish sign-out and a damaged row still names its browser", async () => {
  for (const [days, count, present] of [
    [59, 0, false],
    [1, 100, false],
    [1, 0, true],
  ] as const) {
    const p = page(doubted);
    p.now = days * 86400000;
    p.list = async () =>
      Response.json({
        known: false,
        browsers: present
          ? [{ id: "here", known: null }]
          : Array.from({ length: count }, (_, i) => ({ id: String(i), known: true })),
      });
    p.door = async (token, proof) =>
      proof
        ? present
          ? Response.json({ session: token, expiresAt: "2099-01-01T00:00:00Z", browser: known })
          : replacement(token)
        : Response.json({ session: token, expiresAt: "2099-01-01T00:00:00Z" });
    const api = p.load();
    expect(
      await api.structure().then(
        () => true,
        () => false,
      ),
    ).toBe(true);
    expect(api.thisBrowser()?.id).toBe(present ? "here" : "phone");
    expect(p.ended).toBe(0);
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | answer.status !== 204 → answer.status === 204
it("ZV-ENDRECEIPT: Only a 204 confirms that HQ ended the browser sessions", async () => {
  const p = page();
  p.press = async () => new Response(null, { status: 200 });
  const answer = await p
    .load()
    .endBrowser("phone")
    .catch((cause: unknown) => cause);
  expect(answer).toMatchObject({ kind: "uncertain" });
});

// witness: packages/client-runtime/src/zerops/hq/browserStanding.ts | standing.signedOutAt !== undefined && → false &&
it("ZV-SIGNEDOUT: A browser another one signed out ends the session it just got and signs out; one that never heard of the mark takes it", async () => {
  const mark = "2026-01-02T03:04:05.000Z";
  for (const [before, now, ended] of [
    ["", mark, 1],
    [mark, "2026-01-03T00:00:00.000Z", 1],
    [mark, mark, 0],
    [undefined, mark, 0],
  ] as const)
    for (const early of [false, true]) {
      // Early: HQ refused its session, so the list is read before the key is shown.
      const p = page({
        ...known,
        ...(before === undefined ? {} : { signedOutAt: before }),
        ...(early ? { doubted: true } : {}),
      });
      p.list = async () =>
        Response.json({
          known: false,
          browsers: [{ ...known, firstUsedAt: mark, lastUsedAt: mark, signedOutAt: now }],
        });
      p.door = async (token, proof) =>
        Response.json({
          session: token,
          expiresAt: "2099-01-01T00:00:00Z",
          browser: proof ? { ...known, signedOutAt: now } : { known: false },
        });
      const api = p.load();
      const answer = await api.structure().then(
        () => "in",
        (cause: { code?: string }) => cause.code,
      );
      expect(answer).toBe(ended ? "browser_signed_out" : "in");
      expect([p.ended, p.deleted]).toEqual([ended, ended]);
      expect(p.standing()?.signedOutAt).toBe(ended ? undefined : now);
    }
});
