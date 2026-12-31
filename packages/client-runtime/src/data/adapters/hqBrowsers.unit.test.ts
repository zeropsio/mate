import { expect, it } from "vite-plus/test";
import { AtomRegistry } from "effect/reactivity";

import { HqError, makeHqApi } from "../../zerops/hq/client.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { hqProtocolScope } from "../families/hqProtocol.ts";
import { hqNewBrowsersScope } from "../families/hqNewBrowsers.ts";
import { browserRead } from "../projections/hqBrowsers.ts";
import { makeBrowsers } from "./hqBrowsers.ts";

const orgId = "org";
const phone = {
  id: "phone",
  firstUsedAt: "2026-01-01",
  lastUsedAt: "2026-01-02",
  code: "019067",
  key: "sample",
  number: "14",
  known: false,
};
const list = { this: "here", known: true, browsers: [phone] };
function page(served = true, proved = true) {
  const store = makeAccountStore(AtomRegistry.make());
  const state = {
    proved,
    known: true,
    changed: () => {},
    reads: 0,
    ends: 0,
    read: async (): Promise<typeof list | Omit<typeof list, "this">> => list,
    confirm: async (): Promise<void> => {
      throw new TypeError("Offline");
    },
    end: async (): Promise<void> => {
      throw new TypeError("Offline");
    },
  };
  const host = makeBrowsers({
    store,
    orgId,
    api: {
      onBrowserChange: (listener: () => void) => {
        state.changed = listener;
        return () => {
          state.changed = () => {};
        };
      },
      thisBrowser: () => (state.proved ? { id: "here", known: state.known } : null),
      browsers: () => {
        state.reads++;
        return state.proved ? state.read() : Promise.resolve({ known: false, browsers: [phone] });
      },
      confirmBrowser: () => state.confirm(),
      endBrowser: async () => {
        state.ends++;
        await state.end();
      },
    },
  });
  let revision = 0;
  const live = (present: boolean) => {
    const rev = { kind: "hq" as const, incarnation: "hq", revision: ++revision };
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [{ scope: hqNewBrowsersScope(orgId), generation: 0 }],
      reset: true,
      rows: present ? [{ family: "hqNewBrowsers", id: phone.id, value: phone, revision: rev }] : [],
      removals: present ? [] : [{ family: "hqNewBrowsers", id: phone.id }],
    });
  };
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqProtocolScope(orgId), generation: 0 }],
    reset: true,
    rows: [
      {
        family: "hqProtocol",
        id: orgId,
        value: served ? { otherWaits: 1 } : {},
        revision: { kind: "hq", incarnation: "hq", revision: 1 },
      },
    ],
    removals: [],
  });
  live(true);
  const view = () => browserRead.derive(readsOfState(store.state()), orgId);
  host.demand();
  return {
    host,
    state,
    view,
    live,
    close: () => {
      host.close();
      store.close();
    },
  };
}

// witness: packages/client-runtime/src/data/projections/hqBrowsers.ts | otherWaits !== OTHER_WAITS_PROTOCOL → otherWaits === OTHER_WAITS_PROTOCOL
it("AD-BROWSEROLD: Without other waits the client requests no browser list and makes no claim", async () => {
  const p = page(false);
  try {
    await new Promise((resolve) => setImmediate(resolve));
    expect(p.state.reads).toBe(0);
    expect(p.view().claims).toBe("unread");
  } finally {
    p.close();
  }
});

// witness: packages/client-runtime/src/data/projections/hqBrowsers.ts | pending.get(id) !== code → false
it("AD-BROWSERGONE: A withdrawal removes the question even while an older list still names that browser", async () => {
  const p = page();
  try {
    await expect.poll(() => p.view().questions).toHaveLength(1);
    const late = Promise.withResolvers<typeof list>();
    p.state.read = () => late.promise;
    p.host.again();
    await expect.poll(() => p.state.reads).toBe(2);
    p.live(false);
    expect(p.view().questions).toHaveLength(0);
    p.state.read = async () => ({ ...list, browsers: [] });
    late.resolve(list);
    await expect.poll(() => p.view().rows).toHaveLength(0);
    expect(p.view().questions).toHaveLength(0);
    p.live(true);
    await expect.poll(() => p.state.reads).toBe(4);
  } finally {
    p.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | cause.reason === "browser_ended" → cause.reason === "ended"
it("AD-BROWSERENDED: HQ's refusal to confirm a signed out browser removes the question and explains why", async () => {
  const p = page();
  try {
    await expect.poll(() => p.view().questions).toHaveLength(1);
    let response = new Response('{"code":"conflict","reason":"browser_ended"}', { status: 409 });
    const api = makeHqApi({
      address: "https://hq.example",
      orgId,
      reloadRequired() {},
      openSocket() {
        throw new Error("Unexpected socket");
      },
      accessToken: async () => ({ token: "access", expiresAt: "2099-01-01T00:00:00Z" }),
      kept: { read: () => ({ token: "session", expiresAtMs: 3600000 }), keep() {}, forget() {} },
      now: () => 0,
      browser: {
        userId: "user",
        key: async () => null,
        prove: async () => ({}),
        standing: { read: () => null, keep() {}, forget() {}, doubt() {} },
        ended() {},
      },
      fetch: async () => response,
    });
    p.state.confirm = async () => {
      p.live(false);
      await api.confirmBrowser(phone.id, phone);
    };
    const older = Promise.withResolvers<typeof list>();
    p.state.read = () => older.promise;
    p.host.again();
    await expect.poll(() => p.state.reads).toBe(2);
    p.state.read = () => new Promise(() => {});
    await p.host.confirm(phone);
    expect(p.host.snapshot().get(phone.id)?.state).toBe("gone");
    expect(p.host.snapshot().get(phone.id)?.failure).toBe(
      "It was signed out from another browser, so it stays signed out.",
    );
    expect(p.view().questions).toHaveLength(0);
    older.resolve(list);
    await expect.poll(() => p.state.reads).toBe(3);
    expect(p.view().rows).toHaveLength(0);
    response = new Response('{"code":"browser_not_found"}', { status: 404 });
    await p.host.confirm(phone);
    expect(p.host.snapshot().get(phone.id)?.state).toBe("gone");
  } finally {
    p.close();
  }
});

async function lost(browsers: typeof list.browsers, act: "confirm" | "end" = "confirm") {
  const p = page();
  try {
    await expect.poll(() => p.view().questions).toHaveLength(1);
    const next = Promise.withResolvers<typeof list>();
    p.state.read = () => next.promise;
    await (act === "confirm" ? p.host.confirm(phone) : p.host.end(phone.id));
    expect(p.host.snapshot().get(phone.id)?.state).toBe("unknown");
    await new Promise((resolve) => setImmediate(resolve));
    expect(p.state.reads).toBe(2);
    next.resolve({ ...list, browsers });
    await expect.poll(() => p.view().reading).toBe(false);
    return { ...p.view(), press: p.host.snapshot().get(phone.id)?.state };
  } finally {
    p.close();
  }
}

// witness: packages/client-runtime/src/data/projections/hqBrowsers.ts | id === list.this || known → id === list.this
it("AD-BROWSERKNOWN: After a lost answer a known row settles the question", async () => {
  const view = await lost([{ ...phone, known: true }]);
  expect(view.rows[0]?.known).toBe(true);
  expect(view.questions).toHaveLength(0);
  expect(view.press).toBe("confirmed");
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | reads.readAfterWrite(spec) → reads.demand(spec)
it("AD-BROWSERABSENT: After a lost answer a missing row leaves no confirmation", async () => {
  const view = await lost([]);
  expect(view.rows).toHaveLength(0);
  expect(view.questions).toHaveLength(0);
  expect(view.press).toBeUndefined();
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | else result = { ...pressed, state: "unknown" } → else result = { ...pressed, state: "refused" }
it("AD-BROWSERSTILL: After a lost answer a still new browser remains a question that can be answered again", async () => {
  const view = await lost([phone]);
  expect(view.questions).toHaveLength(1);
  expect(view.press).toBe("unknown");
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | retryable.delete(press) → !retryable.delete(press)
it("AD-BROWSERLOSTEND: If a lost sign-out removes the row, one more DELETE needs HQ's receipt or the press returns", async () => {
  expect((await lost([phone], "end")).press).toBe("unknown");
  for (const succeeds of [true, false]) {
    const p = page();
    try {
      await expect.poll(() => p.view().questions).toHaveLength(1);
      p.state.end = async () => {
        if (p.state.ends === 1 || !succeeds) throw new TypeError("Offline");
      };
      p.state.read = async () => ({ ...list, browsers: [] });
      await p.host.end(phone.id);
      await expect.poll(() => p.view().rows).toHaveLength(0);
      expect(p.state.ends).toBe(2);
      expect(p.host.snapshot().get(phone.id)?.state).toBe(succeeds ? "ended" : "unknown");
      if (!succeeds) {
        p.host.again();
        await expect.poll(() => p.state.reads).toBeGreaterThan(2);
        expect(p.state.ends).toBe(2);
        const asked = p.host.end(phone.id);
        expect(p.host.snapshot().get(phone.id)).toMatchObject({ state: "ending", unsure: true });
        await asked;
        expect(p.state.ends).toBeGreaterThan(2);
      }
    } finally {
      p.close();
    }
  }
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | if (release) refresh(); → if (!release) refresh();
it("AD-BROWSERPROOF: A background proof refreshes a demanded unnamed list without waiting for a live change", async () => {
  const p = page(true, false);
  try {
    await expect.poll(() => p.view().reading).toBe(false);
    expect(p.view().claims).toBe("unread");
    p.state.proved = true;
    p.state.changed();
    await new Promise((resolve) => setImmediate(resolve));
    expect(p.state.reads).toBe(2);
    await expect.poll(() => p.view().questions).toHaveLength(1);
  } finally {
    p.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | if (closed) return; → if (closed && !id) return;
it("AD-BROWSERNEXT: A pending confirmation excludes sign out and its late refusal stays with the previous account", async () => {
  const p = page();
  const next = page();
  try {
    await expect.poll(() => p.view().questions).toHaveLength(1);
    const late = Promise.withResolvers<never>();
    p.state.confirm = () => late.promise;
    const press = p.host.confirm(phone);
    await p.host.end(phone.id);
    expect(p.state.ends).toBe(0);
    p.host.close();
    late.reject(new HqError({ kind: "refused", code: "browser_new", message: "Refused" }));
    await press;
    expect(p.host.snapshot().size).toBe(0);
    expect(next.host.snapshot().size).toBe(0);
  } finally {
    p.close();
    next.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | api.thisBrowser()?.id === id → api.thisBrowser()?.id !== id
it("AD-BROWSEROWN: Signing out here stays a local sign-out when the socket closes before the answer or a retry", async () => {
  for (const lost of [false, true]) {
    const p = page();
    try {
      await expect.poll(() => p.view().questions).toHaveLength(1);
      p.state.end = async () => {
        p.state.proved = false;
        if (lost && p.state.ends === 1) throw new TypeError("Offline");
      };
      await p.host.end("here");
      if (lost) await p.host.end("here");
      expect(p.host.snapshot().get("here")).toMatchObject({ state: "ended", own: true });
    } finally {
      p.close();
    }
  }
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | reads.opened(spec) → reads.demand(spec)
it("AD-BROWSEROPEN: Opening Settings reads the list again while a pending question holds it open", async () => {
  const p = page();
  try {
    await expect.poll(() => p.view().questions).toHaveLength(1);
    p.host.demand();
    p.host.opened();
    await new Promise((resolve) => setImmediate(resolve));
    expect(p.state.reads).toBe(2);
  } finally {
    p.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | if (row.signedOutAt) publish → if (!row.signedOutAt) publish
it("AD-BROWSERSIGNEDOUT: A browser that isn't confirmed leaves the one it signed out in the list, and the list settles a lost answer", async () => {
  for (const lost of [false, true]) {
    const p = page();
    p.state.known = false;
    let browsers: Array<typeof phone & { signedOutAt?: string }> = [phone];
    p.state.read = async () => ({ ...list, known: false, browsers });
    try {
      p.host.again();
      await expect.poll(() => p.view().claims).toBe("new");
      p.state.end = async () => {
        browsers = [{ ...phone, signedOutAt: "2026-01-03" }];
        if (lost) throw new TypeError("Offline");
      };
      const asked = p.host.end(phone.id);
      if (!lost) p.state.read = () => new Promise(() => {});
      await asked;
      await expect.poll(() => p.view().rows[0]?.signedOutAt).toBeDefined();
      expect(p.host.snapshot().get(phone.id)?.state).toBe("ended");
      expect(p.view().rows).toHaveLength(1);
      expect(p.state.ends).toBe(1);
    } finally {
      p.close();
    }
  }
});

// witness: packages/client-runtime/src/data/adapters/hqBrowsers.ts | notMe || before?.notMe → notMe
it("AD-BROWSERNOTME: Not me stays with its sign-out through a lost answer, and an ordinary one never says it", async () => {
  for (const notMe of [true, false]) {
    const p = page();
    try {
      await expect.poll(() => p.view().questions).toHaveLength(1);
      await p.host.end(phone.id, notMe);
      expect(p.host.snapshot().get(phone.id)?.state).toBe("unknown");
      p.state.end = async () => {};
      await p.host.end(phone.id);
      expect(p.host.snapshot().get(phone.id)?.state).toBe("ended");
      expect(p.host.snapshot().get(phone.id)?.notMe).toBe(notMe ? true : undefined);
    } finally {
      p.close();
    }
  }
});
