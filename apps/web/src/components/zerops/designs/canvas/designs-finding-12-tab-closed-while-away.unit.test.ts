import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { designMates } from "@t3tools/client-runtime/data/fixtures";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { readScreen } from "@t3tools/shared/design/tree";
import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import { accountUnsentSteps } from "~/zerops/designs/unsentSteps";
import { useRightPanelStore } from "~/rightPanelStore";
import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { heldSession, holdSession } from "./heldSessions";
const HOME = "home.html", PATH = "app/design/shop";
const PAGE = `<title>Home</title>\n<body>\n  <h1>Hello</h1>\n</body>\n`;

const kept = new Map<string, string>();
let full = false;
const storage = {
  get length() { return kept.size; },
  key: (at: number) => [...kept.keys()][at] ?? null,
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => { if (full) throw new Error("QuotaExceeded"); kept.set(key, value); },
  removeItem: (key: string) => void kept.delete(key),
};
const original = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeEach(() => {
  kept.clear(); full = false;
  Object.defineProperty(globalThis, "window", { configurable: true, value: Object.assign(new EventTarget(), { localStorage: storage, CustomEvent }) });
  openAccountLifetime("ana");
});
afterEach(async () => {
  await closeAccountLifetime();
  if (original) Object.defineProperty(globalThis, "window", original);
  else Reflect.deleteProperty(globalThis, "window");
});
const turns = async () => { for (let t = 0; t < 60; t += 1) await Promise.resolve(); };

const ref = scopeThreadRef(EnvironmentId.make("env-ana"), ThreadId.make("thread-ana"));
it("a design's tab closed while its Mate is away, opened again in the same page, shows and sends what was drawn", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], { later: (then: () => void) => void Promise.resolve().then(then), lateMs: () => 1, twice: () => false }).get("juno")!;
  let away = false;
  const source = (): DesignSource => ({ path: PATH, state: away ? "away" : "live", files: juno.files(), assets: new Map(), mayEdit: true, hands: [],
    order: { seat: juno.seat, clock: juno.clock() }, unsent: accountUnsentSteps, write: juno.write, putAsset: () => Promise.reject(new Error("no")) });
  // As DesignPanel opens it: the held session, else a new one (DesignCanvas), held for its tab.
  const open = () => {
    useRightPanelStore.getState().openDesign(ref, PATH, "Shop");
    const store = heldSession(ref, PATH) ?? createDesignSession(source());
    store.getState().sync(source());
    holdSession(ref, PATH, store, () => null);
    return store;
  };
  const first = open(); await turns();
  away = true; first.getState().sync(source());
  first.getState().changeDesign({ screen: { file: HOME, edits: [{ kind: "words", node: [...readScreen(PAGE).nodes.values()].find((n) => n.tag === "h1")!.id, runs: ["Ana's words"] }] } });
  await turns();
  useRightPanelStore.getState().closeSurface(ref, `design:${PATH}`);
  const let_go = heldSession(ref, PATH) === undefined;
  const second = open(); await turns();
  const whileAway = second.getState().files.get(HOME)!.text.includes("Ana's words");
  away = false; second.getState().sync(source()); await turns();
  const back = { shown: second.getState().files.get(HOME)!.text.includes("Ana's words"), atMate: juno.files().get(HOME)!.text.includes("Ana's words") };
  const stored = [...kept.keys()].some((k) => k.includes("design-steps"));
  // Control: the seat let go (what a reload does).
  first.getState().leave();
  const third = createDesignSession(source()); third.getState().sync(source()); await turns();
  const afterLeave = { shown: third.getState().files.get(HOME)!.text.includes("Ana's words"), atMate: juno.files().get(HOME)!.text.includes("Ana's words") };
  expect({ whileAway, back }, JSON.stringify({ let_go, whileAway, back, stored, afterLeave })).toEqual({ whileAway: true, back: { shown: true, atMate: true } });
});
