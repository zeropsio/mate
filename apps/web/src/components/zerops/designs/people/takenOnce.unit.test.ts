import { expect, it } from "vite-plus/test";

import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, type DesignSessionStore } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const PAGE = `<title>Home</title>\n<body class="relative">\n  <p>Menu</p>\n  <div class="absolute left-[40px] top-[40px] size-10">Box</div>\n</body>\n`;

/** One canvas at `mate`. */
function canvas(mate: DesignMate) {
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    mayEdit: true,
    hands: [],
    files: mate.files(),
    assets: new Map(),
    order: { seat: mate.seat, clock: mate.clock() },
    write: (edits) => mate.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  mate.listen(() => store.getState().sync(source()));
  return store;
}

const textOf = (store: DesignSessionStore) => store.getState().files.get(HOME)?.text ?? "";
const nodeOf = (store: DesignSessionStore, tag: string) =>
  [...readScreen(textOf(store)).nodes.values()].find((node) => node.tag === tag)!.id;

// witness: apps/web/src/components/zerops/designs/designSession.ts | [...all, ...others.filter((step) => !knownToMate(step))].filter((step) => !holds(step)), → [...all, ...others.filter((step) => !knownToMate(step))],
it("PPL-TAKENONCE: Ana and Ben delete a box at once and Ben takes his deletion back while he types on in another line, his steps taken one by one as his words go on waiting: his canvas shows the box as his Mate does, gone, and his line as he types it; breaks: the box Ana deleted stands on his canvas with its old words for as long as he types, and what he copies from it keeps it", async () => {
  const tasks: Array<() => void> = [];
  const turns = async () => {
    for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
  };
  const run = async () => {
    await turns();
    while (tasks.length > 0) {
      tasks.shift()!();
      await turns();
    }
  };
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void tasks.push(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const mira = mates.get("mira")!;
  const ana = canvas(mates.get("juno")!);
  const ben = canvas(mira);
  const type = (words: string, typing: number) =>
    ben.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "words", node: nodeOf(ben, "p"), runs: [words] }] },
      typing,
    });
  /** A word more while the last write is out, then its answer: his words never stop waiting. */
  const on = async (words: ReadonlyArray<string>) => {
    for (const one of words) {
      type(one, 1);
      await turns();
      tasks.shift()?.();
      await turns();
    }
  };
  // Ana and Ben delete the box at once, both taken; Ben types in another line and, his words
  // waiting, takes his deletion back; he types on.
  ana.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [nodeOf(ana, "div")] }] },
  });
  ben.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [nodeOf(ben, "div")] }] },
  });
  const deletion = ben.getState().undo.at(-1)!.id;
  await run();
  type("Menu 1", 1);
  ben.getState().takeBackChange(deletion);
  await on(["Menu 12", "Menu 123", "Menu 1234", "Menu 12345", "Menu 123456", "Menu 1234567"]);
  const shown = mira.files().get(HOME)?.text ?? "";
  // His Mate holds his undo and Ana's deletion: the box stands only where the Mate keeps it.
  expect(textOf(ben).includes(">Box<")).toBe(shown.includes(">Box<"));
  expect(textOf(ben)).toContain("Menu 1234567");
  await run();
  expect(textOf(ben)).toBe(mira.files().get(HOME)?.text);
});
