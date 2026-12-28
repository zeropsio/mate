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

const HOME = "home.html";
const PATH = "app/design/shop";
const PAGE = `<title>Home</title>\n<body>\n  <h1>Hello</h1>\n</body>\n`;

/** The browser's storage, for the account the person is signed in to: one page's, kept. */
const kept = new Map<string, string>();
const original = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeEach(() => {
  kept.clear();
  const localStorage = {
    get length() {
      return kept.size;
    },
    key: (at: number) => [...kept.keys()][at] ?? null,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage, CustomEvent }),
  });
  openAccountLifetime("ana");
});
afterEach(async () => {
  await closeAccountLifetime();
  if (original) Object.defineProperty(globalThis, "window", original);
  else Reflect.deleteProperty(globalThis, "window");
});
const turns = async () => {
  for (let turn = 0; turn < 60; turn += 1) await Promise.resolve();
};

// witness: apps/web/src/components/zerops/designs/canvas/heldSessions.ts |     each.session.getState().leave(); →     void each;
it("CNV-TABCLOSEDLEAVES: Ana writes while her Mate is away, closes the design's tab and opens it again in the same page: her words show, and reach her Mate once it is back; breaks: her words are neither shown nor sent until she reloads the page", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  let away = false;
  const source = (): DesignSource => ({
    path: PATH,
    state: away ? "away" : "live",
    files: juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    unsent: accountUnsentSteps,
    write: juno.write,
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ref = scopeThreadRef(EnvironmentId.make("env-ana"), ThreadId.make("thread-ana"));
  /** The design's tab, as its panel opens it: the session its tab holds, else a new one. */
  const open = () => {
    useRightPanelStore.getState().openDesign(ref, PATH, "Shop");
    const store = heldSession(ref, PATH) ?? createDesignSession(source());
    store.getState().sync(source());
    holdSession(ref, PATH, store, () => null);
    return store;
  };
  const words = (text: string | undefined) => text?.includes("Ana's words") === true;
  const first = open();
  await turns();
  away = true;
  first.getState().sync(source());
  const heading = [...readScreen(PAGE).nodes.values()].find((node) => node.tag === "h1")!.id;
  first.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "words", node: heading, runs: ["Ana's words"] }] },
  });
  await turns();
  useRightPanelStore.getState().closeSurface(ref, `design:${PATH}`);
  const second = open();
  await turns();
  const shown = words(second.getState().files.get(HOME)?.text);
  away = false;
  second.getState().sync(source());
  await turns();
  expect([shown, words(juno.files().get(HOME)?.text)]).toEqual([true, true]);
});
