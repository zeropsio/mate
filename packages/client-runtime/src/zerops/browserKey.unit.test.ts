import { afterEach, expect, it } from "vite-plus/test";

import {
  hqStreamAhead,
  openHqStreamAhead,
  releaseHqStreamAhead,
} from "../data/adapters/hqStreamAhead.ts";
import { browserCode, kind, prepare, prove, publicKey, signText } from "./hq/browserKey.ts";
import { BROWSER_SIGNED_OUT, browserStanding, signedOutLine } from "./hq/browserStanding.ts";
import { makeHqApi } from "./hq/client.ts";

const address = "https://hq.example";
const name = "Chrome on Windows";
const subtle = crypto.subtle;
const utf8 = new TextEncoder();
const restore: Array<() => void> = [];
function install(property: string, value: unknown) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, property);
  Object.defineProperty(globalThis, property, { configurable: true, writable: true, value });
  restore.push(() => {
    if (prior) Object.defineProperty(globalThis, property, prior);
    else Reflect.deleteProperty(globalThis, property);
  });
}
afterEach(() => {
  for (const reset of restore.splice(0).toReversed()) reset();
  Reflect.deleteProperty(globalThis, "__mateBrowserKey");
  Reflect.deleteProperty(globalThis, "__mateHqStreamAhead");
});

type Body = { accessToken: string; browser?: { key?: string; proof?: string; name?: string } };

async function verified({ accessToken, browser }: Body) {
  if (!browser?.key || !browser.proof || browser.name !== name) return false;
  const raw = Buffer.from(browser.key, "base64url");
  const proof = Buffer.from(browser.proof, "base64url");
  if (
    raw.length !== 65 ||
    proof.length !== 64 ||
    raw.toString("base64url") !== browser.key ||
    proof.toString("base64url") !== browser.proof
  )
    return false;
  const key = await subtle.importKey("raw", raw, { name: "ECDSA", namedCurve: "P-256" }, false, [
    "verify",
  ]);
  const digest = Buffer.from(await subtle.digest("SHA-256", utf8.encode(accessToken)));
  return subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    proof,
    utf8.encode("mate-browser-door-v1|" + digest.toString("base64url")),
  );
}

function client(bodies: Body[], refuseFirst = false) {
  let now = 0;
  const api = makeHqApi({
    address,
    orgId: "org",
    now: () => now,
    reloadRequired: () => {},
    openSocket: () => {
      throw new Error("Unexpected socket");
    },
    browser: {
      userId: "user",
      key: async () => "original",
      prove: (token: string) => prove(token, name),
      standing: { read: () => null, keep() {}, forget() {}, doubt() {} },
      ended() {},
    },
    accessToken: async (ask) => ({
      token: ask && "refused" in ask ? "refreshed" : now ? "renewed" : "initial",
      expiresAt: "2099-01-01T00:00:00Z",
    }),
    fetch: async (url, init) => {
      if (new URL(url).pathname !== "/api/door") return Response.json({ apps: [], ungrouped: [] });
      bodies.push(JSON.parse(String(init?.body)));
      if (refuseFirst && bodies.length === 1)
        return Response.json({ code: "zerops_person_required" }, { status: 401 });
      return Response.json({ session: "session", expiresAt: "1970-01-01T06:00:00Z" });
    },
  });
  return async (time = 0) => {
    now = time;
    await api.structure();
  };
}

// witness: packages/client-runtime/src/zerops/hq/client.ts | await browser.prove(access.token) → await browser.prove(renewing ?? access.token)
it("ZV-DOORPROOF: Boot, sign-in, a refreshed retry and renewal prove their own tokens even when HQ answers without browser", async () => {
  const bodies: Body[] = [];
  install("fetch", async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 503 });
  });
  prepare();
  openHqStreamAhead(
    {
      hqOrigin: address,
      storage: { getItem: () => null },
      addressed: "org",
      pathname: "/",
      names: null,
      appVersion: "0.0.0",
      hosted: true,
      browserName: name,
    },
    "user",
    { accessToken: "boot", expiresAt: "2099-01-01T00:00:00Z" },
  );
  await hqStreamAhead(address, "org", "user")?.enter?.("org");
  const app: Body[] = [];
  const enter = client(app, true);
  await enter();
  await enter(5 * 3600000 + 50 * 60000);
  bodies.push(...app);
  expect(bodies.map((body) => body.accessToken)).toEqual([
    "boot",
    "initial",
    "refreshed",
    "renewed",
  ]);
  expect(await Promise.all(bodies.map(verified))).toEqual([true, true, true, true]);
  expect(new Set(bodies.map((body) => body.browser?.key)).size).toBe(1);
});

type Request = { result?: CryptoKeyPair; onsuccess?: () => void };
function storage(fault?: "open" | "clone" | "abort", opening?: () => Promise<void>) {
  let kept: CryptoKeyPair | undefined;
  const db = {
    close() {},
    createObjectStore() {},
    transaction(_store: string, mode: string) {
      const tasks: Array<() => void> = [];
      let added: CryptoKeyPair | undefined;
      const store = {
        get() {
          const read: Request = {};
          tasks.push(() => {
            const pair = added ?? kept;
            if (pair) read.result = pair;
            read.onsuccess?.();
          });
          return read;
        },
        add(pair: CryptoKeyPair) {
          if (fault === "clone") throw new DOMException("", "DataCloneError");
          if (kept || mode !== "readwrite") throw new Error("Invalid write");
          const write: Request = {};
          tasks.push(() => {
            added = pair;
            write.onsuccess?.();
          });
          return write;
        },
      };
      const tx = Object.assign(new EventTarget(), { objectStore: () => store });
      queueMicrotask(() => {
        for (const run of tasks) run();
        if (fault === "abort" && added) return tx.dispatchEvent(new Event("abort"));
        kept ??= added;
        tx.dispatchEvent(new Event("complete"));
      });
      return tx;
    },
  };
  return {
    open() {
      if (fault === "open") throw new DOMException("", "SecurityError");
      const request = Object.assign(new EventTarget(), {
        result: db,
        onsuccess: () => {},
        onupgradeneeded: () => {},
      });
      void (opening?.() ?? Promise.resolve()).then(() => {
        request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
    kept: () => kept,
  };
}

// witness: packages/client-runtime/src/zerops/hq/browserKey.ts | resolve(read.result) → resolve(generated)
it("ZV-FIRSTKEY: Two windows opening the same store keep the first browser key", async () => {
  const store = storage();
  install("indexedDB", store);
  const first = publicKey();
  install("__mateBrowserKey", undefined);
  const second = publicKey();
  const keys = await Promise.all([first, second]);
  expect(kind()).toBe("stored");
  expect(store.kept()?.privateKey.extractable).toBe(false);
  expect(keys[0] !== null && keys[0] === keys[1]).toBe(true);
});

// witness: packages/client-runtime/src/zerops/hq/browserKey.ts | tx.addEventListener("abort", fail) → tx.addEventListener("abort", complete)
it("ZV-WINDOWKEY: A refused open, a clone failure or an aborted write leaves a working key only in this window", async () => {
  for (const fault of ["open", "clone", "abort"] as const) {
    install("__mateBrowserKey", undefined);
    const store = storage(fault);
    install("indexedDB", store);
    prepare();
    const browser = await prove("token", name);
    const refuse = () => {
      throw new Error("Unavailable");
    };
    const standing = browserStanding(
      { getItem: refuse, setItem: refuse, removeItem: refuse },
      address,
    );
    standing.keep({ id: "window", known: false, key: browser.key!, at: 0 });
    expect(standing.read()?.id).toBe("window");
    standing.forget();
    expect(standing.read()).toBeNull();
    expect(kind(), fault).toBe("window");
    expect(store.kept() === undefined).toBe(true);
    expect(await verified({ accessToken: "token", browser }), fault).toBe(true);
    expect("key" in browser && browser.key === (await publicKey())).toBe(true);
  }
});

// witness: packages/client-runtime/src/zerops/hq/browserStanding.ts | kept.at > seenAt && → false &&
it("ZV-TABSTANDING: A tab judges by the standing another tab of the browser got later, and one it forgot stays forgotten", () => {
  const kept = new Map<string, string>();
  const shared = {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => void kept.set(name, value),
    removeItem: () => undefined,
  };
  const [slept, used] = [browserStanding(shared, address), browserStanding(shared, address)];
  slept.keep({ id: "before", known: true, key: "key", at: 1 });
  used.keep({ id: "after", known: false, key: "key", at: 2 });
  expect(slept.read()?.id).toBe("after");
  used.keep({ id: "window", known: false, key: "another", at: 3 });
  expect(slept.read()?.id).toBe("after");
  used.keep({ id: "after", known: false, key: "key", at: 2 });
  slept.forget();
  expect(slept.read()).toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/browserStanding.ts | own || shared → own
it("ZV-TABSIGNEDOUT: Every tab of a signed-out browser says why, until somebody signs in", () => {
  const kept = new Map<string, string>();
  const shared = () => ({
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => void kept.set(name, value),
    removeItem: (name: string) => void kept.delete(name),
  });
  const refused = () => {
    throw new Error("Unavailable");
  };
  const [told, other, alone] = [
    signedOutLine(shared),
    signedOutLine(shared),
    signedOutLine(refused),
  ];
  expect(other.read()).toBeUndefined();
  told.keep(true);
  expect(other.read()).toBe(BROWSER_SIGNED_OUT);
  other.keep(false);
  expect(other.read()).toBeUndefined();
  alone.keep(true);
  expect(alone.read()).toBe(BROWSER_SIGNED_OUT);
});

// witness: packages/client-runtime/src/zerops/hq/browserKey.ts | const LIMIT_MS = 1500; → const LIMIT_MS = 3000;
it("ZV-DOORBOUND: A stalled open, generation, digest or signature costs sign-in at most 1500 ms and a later door proves", async () => {
  for (const stage of ["open", "generate", "digest", "sign"]) {
    install("__mateBrowserKey", undefined);
    const held = Promise.withResolvers<void>();
    const reached = Promise.withResolvers<void>();
    const wait = () => {
      reached.resolve();
      return held.promise;
    };
    install("indexedDB", storage(undefined, stage === "open" ? wait : undefined));
    install("crypto", {
      subtle: {
        generateKey: async (...args: Parameters<SubtleCrypto["generateKey"]>) => {
          if (stage === "generate") await wait();
          return subtle.generateKey(...args);
        },
        exportKey: subtle.exportKey.bind(subtle),
        digest: async (...args: Parameters<SubtleCrypto["digest"]>) => {
          if (stage === "digest") await wait();
          return subtle.digest(...args);
        },
        sign: async (...args: Parameters<SubtleCrypto["sign"]>) => {
          if (stage === "sign") await wait();
          return subtle.sign(...args);
        },
      },
    });
    const alarms: Array<{ run: () => void; ms: number }> = [];
    install("setTimeout", (run: () => void, ms: number) => alarms.push({ run, ms }));
    install("clearTimeout", () => {});
    const bodies: Body[] = [];
    const entering = client(bodies)();
    await Promise.race([entering, reached.promise]);
    expect(
      alarms.map((alarm) => alarm.ms),
      stage,
    ).toEqual([1500]);
    alarms[0]?.run();
    await entering;
    expect(JSON.stringify(bodies[0]?.browser) === "{}").toBe(true);
    held.resolve();
    await client(bodies)();
    expect(await verified(bodies[1]!)).toBe(true);
  }
});

// witness: packages/client-runtime/src/zerops/hq/browserKey.ts | if (!held) return {}; → if (!held) return { name };
it("ZV-NOCRYPTO: Without WebCrypto the door carries an empty browser and sign-in succeeds", async () => {
  install("crypto", {});
  prepare();
  const bodies: Body[] = [];
  await client(bodies)();
  expect(JSON.stringify(bodies[0]?.browser) === "{}").toBe(true);
  expect(kind()).toBe("none");
  expect(await publicKey()).toBeNull();
  expect(await signText("text")).toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/browserKey.ts | getBigUint64(0) → getBigUint64(0, true)
it("ZV-BROWSERCODE: The browser computes HQ's six digits from the key and question number including a leading zero", async () => {
  expect((await browserCode("sample", "14")) === "019067").toBe(true);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | check === null ? prove → check !== null ? prove
it("ZV-BOOTDOUBT: After a reload the boot door leaves a doubted browser unnamed until the client checks it", async () => {
  let empty = false;
  let sockets = 0;
  let ended = 0;
  let deleted = false;
  install("fetch", async (_url: string, init: RequestInit) => {
    empty = JSON.stringify(JSON.parse(String(init.body)).browser) === "{}";
    return Response.json({
      session: "fresh",
      orgId: "org",
      expiresAt: "2099-01-01T00:00:00Z",
      browser: { known: false },
    });
  });
  install(
    "WebSocket",
    class extends EventTarget {
      constructor() {
        super();
        sockets++;
      }
      close() {}
    },
  );
  const legacy = { id: "here", known: true, doubted: true };
  const saved = JSON.stringify({ [address]: legacy });
  const kept = browserStanding({ getItem: () => saved, setItem() {}, removeItem() {} }, address);
  expect(kept.read() === null).toBe(true);
  const standing = { ...legacy, key: "original", at: 0 };
  const failedDelete = browserStanding(
    {
      getItem: () => JSON.stringify({ [address]: standing }),
      setItem() {},
      removeItem() {
        throw new Error("Unavailable");
      },
    },
    address,
  );
  failedDelete.forget();
  expect(failedDelete.read() === null).toBe(true);
  openHqStreamAhead(
    {
      hqOrigin: address,
      storage: {
        getItem: (key) =>
          key === "mate:account:user:hq-browsers.v1"
            ? JSON.stringify({ [address]: standing })
            : null,
      },
      addressed: "org",
      pathname: "/",
      names: null,
      appVersion: "0.0.0",
      hosted: true,
      browserName: name,
    },
    "user",
    { accessToken: "boot", expiresAt: "2099-01-01T00:00:00Z" },
  );
  const api = makeHqApi({
    address,
    orgId: "org",
    now: () => 0,
    openedAhead: hqStreamAhead(address, "org", "user")!,
    openSocket: () => {
      throw new Error("Unexpected socket");
    },
    reloadRequired() {},
    accessToken: async () => ({ token: "access", expiresAt: "2099-01-01T00:00:00Z" }),
    browser: {
      userId: "user",
      key: async () => "original",
      prove: async () => ({ proof: true }),
      standing: { read: () => standing, keep() {}, doubt() {}, forget() {} },
      ended: () => {
        ended++;
      },
    },
    fetch: async (_url, init) => {
      if (init?.method === "DELETE") deleted = true;
      return Response.json({ known: false, browsers: [], apps: [], ungrouped: [] });
    },
  });
  const result = await api.structure().catch((cause: unknown) => cause);
  expect(empty).toBe(true);
  expect(sockets).toBe(0);
  expect(result).toMatchObject({ code: "browser_signed_out" });
  expect(ended).toBe(1);
  expect(deleted).toBe(true);
});

// witness: packages/client-runtime/src/data/adapters/hqStreamAhead.ts | if (!answered.withdrawn) host.endSession → if (answered.withdrawn) host.endSession
it("ZV-BOOTMOVE: Even an untaken boot session for a replaced browser only withdraws its own question", async () => {
  const key = await publicKey();
  const saved = JSON.stringify({
    [address]: { key, id: "before", known: true, at: Date.parse("2099-01-01") },
  });
  const calls: string[] = [];
  const door = Promise.withResolvers<void>();
  install("fetch", async (url: string, init: RequestInit) => {
    calls.push(init.method + " " + new URL(url).pathname);
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    door.resolve();
    return Response.json({
      session: "fresh",
      orgId: "org",
      expiresAt: "2099-01-01T00:00:00Z",
      browser: { id: "after", known: false, code: "019067" },
    });
  });
  install(
    "WebSocket",
    class extends EventTarget {
      constructor() {
        super();
        calls.push("socket");
      }
      close() {}
    },
  );
  openHqStreamAhead(
    {
      hqOrigin: address,
      storage: { getItem: (key) => (key.endsWith("hq-browsers.v1") ? saved : null) },
      addressed: "org",
      pathname: "/",
      names: null,
      appVersion: "0.0.0",
      hosted: true,
      browserName: name,
    },
    "user",
    { accessToken: "boot", expiresAt: "2099-01-01T00:00:00Z" },
  );
  await door.promise;
  await new Promise((resolve) => setImmediate(resolve));
  releaseHqStreamAhead("user");
  expect(calls).toEqual(["POST /api/door", "DELETE /api/me/browsers/after"]);
});
