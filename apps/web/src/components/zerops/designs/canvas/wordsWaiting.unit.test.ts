import { expect, it } from "vite-plus/test";

import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, type DesignSessionStore } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const PAGE = `<title>Home</title>\n<body>\n  <p>Our menu</p>\n</body>\n`;

/** One canvas at `mate`; while `held` says so its Mate tells what others save but takes nothing. */
function canvas(mate: DesignMate, held: () => boolean) {
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: mate.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mate.seat, clock: mate.clock() },
    write: (edits) =>
      held()
        ? Promise.resolve({ kind: "failed" as const, message: "Updating." })
        : mate.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  mate.listen(() => store.getState().sync(source()));
  return { store, sync: () => store.getState().sync(source()) };
}

const wordsOf = (store: DesignSessionStore) =>
  /<p>([^<]*)<\/p>/u.exec(store.getState().files.get(HOME)?.text ?? "")?.[1];
const lineOf = (store: DesignSessionStore) =>
  [...readScreen(store.getState().files.get(HOME)?.text ?? "").nodes.values()].find(
    (node) => node.tag === "p",
  )!.id;
const until = (store: DesignSessionStore, done: () => boolean) =>
  new Promise<void>((resolve) => {
    const look = () => done() && resolve();
    store.subscribe(look);
    look();
  });

// witness: apps/web/src/components/zerops/designs/designSession.ts |         if (!waitingOn.has(file)) waitingOn.set(file, confirmed.get(file)); →         waitingOn.set(file, confirmed.get(file));
it("CNV-WORDSWAITING: Ana's typed words wait for her Mate while Ben's words in the same line reach it: every page her canvas shows has the two people's words in the order every Mate gives them, and once her Mate takes hers her page is every Mate's; breaks: her page shows his words under her waiting ones, in an order no Mate has, and what she types on from it leaves fragments of his words behind", async () => {
  let held = true;
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const ana = canvas(mates.get("juno")!, () => held);
  const ben = canvas(mates.get("mira")!, () => false);
  const shown: Array<string> = [];
  ana.store.subscribe((now) => {
    const words = /<p>([^<]*)<\/p>/u.exec(now.files.get(HOME)?.text ?? "")?.[1];
    if (words !== undefined && words !== shown.at(-1)) shown.push(words);
  });
  const type = (store: DesignSessionStore, words: string, typing: number) =>
    store.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "words", node: lineOf(store), runs: [words] }] },
      typing,
    });
  type(ana.store, "Our menu A1", 1);
  type(ben.store, "Our menu b4", 2);
  // Ben's words reach Ana's Mate and her canvas while hers wait; then her Mate takes hers.
  await until(ben.store, () => !ben.store.getState().writing);
  await until(ana.store, () => !ana.store.getState().writing);
  held = false;
  ana.sync();
  await until(
    ana.store,
    () => !ana.store.getState().writing && wordsOf(ana.store) === wordsOf(ben.store),
  );
  const order = wordsOf(ana.store)!.indexOf("A1") < wordsOf(ana.store)!.indexOf("b4");
  for (const words of shown.filter((one) => one.includes("A1") && one.includes("b4")))
    expect(words.indexOf("A1") < words.indexOf("b4")).toBe(order);
  expect(wordsOf(ana.store)?.split(" ").toSorted()).toEqual(["A1", "Our", "b4", "menu"]);
});
