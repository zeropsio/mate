import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const PAGE_WAIT_MS = 12_000;

/** A browser whose frames never answer and whose time passes only as the case says. */
function silentBrowser() {
  let now = 0;
  let last = 0;
  const waiting = new Map<number, { readonly at: number; readonly run: () => void }>();
  const frames: Array<{ removed: boolean }> = [];
  const later = (run: () => void, ms = 0) => {
    waiting.set((last += 1), { at: now + ms, run });
    return last;
  };
  const drop = (timer: number) => waiting.delete(timer);
  const listens = { addEventListener: () => {}, removeEventListener: () => {} };
  const stands: Record<string, unknown> = {
    setTimeout: later,
    clearTimeout: drop,
    requestAnimationFrame: (run: () => void) => later(run, 16),
    cancelAnimationFrame: drop,
    performance: { now: () => now },
    window: listens,
    // No hash, so no picture is looked for in the browser's memory: a real one outlasts the case's time.
    crypto: { subtle: { digest: () => Promise.reject(new Error("no hash here")) } },
    document: {
      ...listens,
      hidden: false,
      body: { append: () => {} },
      createElement: () => {
        const frame = {
          removed: false,
          style: {},
          contentWindow: { postMessage: () => {} },
          setAttribute: () => {},
          remove: () => void (frame.removed = true),
        };
        frames.push(frame);
        return frame;
      },
    },
    CanvasRenderingContext2D: class {
      drawElementImage() {}
    },
  };
  const before = Object.keys(stands).map(
    (name) => [name, Reflect.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  for (const [name, value] of Object.entries(stands))
    Reflect.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const turns = async () => {
    for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
  };
  return {
    frames,
    pass: async (ms: number) => {
      const until = now + ms;
      await turns();
      for (;;) {
        const next = [...waiting].toSorted((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > until) break;
        waiting.delete(next[0]);
        now = next[1].at;
        next[1].run();
        await turns();
      }
      now = until;
    },
    leave: () => {
      for (const [name, was] of before)
        if (was) Reflect.defineProperty(globalThis, name, was);
        else Reflect.deleteProperty(globalThis, name);
    },
  };
}

// witness: apps/web/src/components/zerops/designs/stage/stills.ts | if (over()) return; → if (false) return;
it("STG-STILLCLOSED: A design closed and opened again while a page's picture is being drawn draws it anew: the picture left behind ends without an error, takes no frame of the new ones and is no failure of its page; breaks: the page stands without its picture for the longest wait, or is given up as one that will not load", async () => {
  const text = "<title>Home</title>\n<body>\n  <p>Home</p>\n</body>\n";
  const source: DesignSource = {
    path: "app/design/shop",
    state: "live",
    files: new Map([["home.html", { file: "home.html", text, revision: "r0" }]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  // Its height known already, as a page drawn before: a frame draws its picture at once.
  store.getState().setHeights(new Map([["home.html", 900]]));
  const browser = silentBrowser();
  try {
    const { createPageStills } = await import("./stills");
    const stills = createPageStills(store);
    stills.compose({
      inputs: {
        design: { theme: null, parts: new Map(), code: new Map() },
        assetUrl: () => null,
        library: null,
        key: "",
      },
      tailwind: { url: "/tailwind.js" },
      built: undefined,
    });
    stills.start();
    stills.want([{ screen: "home.html", width: 512 }]);
    // Past the browser's memory, which holds nothing here, a frame takes the page.
    await browser.pass(200);
    stills.stop();
    await browser.pass(PAGE_WAIT_MS - 1000);
    stills.start();
    await browser.pass(2000);
    expect(browser.frames.map((frame) => frame.removed)).toEqual([true, false]);
    // The second drawing times out by itself: one failure, tried once more.
    await browser.pass(PAGE_WAIT_MS);
    expect({ frames: browser.frames.length, givenUp: stills.failed("home.html") }).toEqual({
      frames: 3,
      givenUp: false,
    });
    stills.stop();
    await browser.pass(PAGE_WAIT_MS);
  } finally {
    browser.leave();
  }
});
