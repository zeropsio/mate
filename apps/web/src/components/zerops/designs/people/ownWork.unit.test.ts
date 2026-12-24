import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { editOps } from "@t3tools/shared/design/editOps";
import type { DesignText } from "@t3tools/shared/design/model";
import { fileNow, idsOf } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { sameThingsLine } from "./clashLines";
import { ownWork } from "./ownWork";

const HOME = "home.html";
const MINUTE = 60_000;
const card = (name: string, words: string) =>
  `  <section><h2>${name}</h2><p>${words}</p></section>\n`;
const page = (heading: string, ...cards: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n  <h1>${heading}</h1>\n${cards.join("")}</body>\n`;
const [zine, hours] = [card("Featured zine", "Low tide"), card("Hours", "Noon to six")];
const start = page("The calendar", zine, hours);

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts | if (standing === undefined) { → if (false) {
it("PPL-WORKTAKEN: What another's change took of what I made or set lately is told by my things' ids: set otherwise, taken away, or brought back after I deleted it, each by its own name, and nothing where my things stand as I left them; never a neighbour of the same kind; breaks: a recolour of my box is told as a deletion of another box, and its later deletion as nothing", () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <div data-name="h3" class="absolute left-[40px] top-[200px] size-40 bg-[#eeeeee]"></div>\n  <div data-name="h4" class="absolute left-[10px] top-[10px] size-20 bg-[#123123]"></div>\n</body>\n`;
  let page: DesignText = {
    file: HOME,
    revision: "r0",
    text: PAGE,
    ids: [...idsOf(PAGE, "c0").values()],
  };
  const work = ownWork();
  let clock = 0;
  /** A step of mine (`seat` juno.a) or of somebody else's on the page as it stands. */
  const step = (seat: string, edit: Parameters<typeof editOps>[1]) => {
    clock += 1;
    const idText = { text: page.text, ids: new Map(page.ids!.map((id, at) => [at, id] as const)) };
    const ops = editOps(idText, edit, { seat, clock }, () => null);
    if ("apart" in ops) throw new Error("the page's ids are apart");
    const next = fileNow(HOME, idText, [{ seat, clock, file: HOME, ops }]).file!;
    page = {
      file: HOME,
      revision: `r${String(clock)}`,
      text: next.text,
      ids: [...next.ids.values()],
    };
    return ops;
  };
  const node = (name: string) =>
    [...readScreen(page.text).nodes.values()].find(
      (one) => one.attributes.get("data-name") === name,
    )!.id;
  const mine = (edit: Parameters<typeof editOps>[1]) => {
    const ops = step("juno.a", edit);
    work.stepped(HOME, ops, page, MINUTE);
  };
  /** What another's change says of mine: changed, deleted, brought back. */
  const theirs = (edit: Parameters<typeof editOps>[1]) => {
    const before = page.text;
    step("mira.b", edit);
    const taken = work.changedBy(HOME, before, page, 2 * MINUTE);
    return taken && [taken.met.map(({ label }) => label), taken.deleted, taken.broughtBack];
  };
  const body = readScreen(PAGE).body;
  mine({
    kind: "insert",
    parent: body,
    index: 2,
    html: `<div data-name="k0" class="absolute left-[300px] top-[54px] size-16 bg-[#f8bb36]"></div>`,
  });
  mine({ kind: "style", nodes: [node("k0")], set: { "background-color": "#9c38f5" } });
  // Somebody moves another box of the same kind: nothing of mine.
  expect(theirs({ kind: "style", nodes: [node("h4")], set: { left: "20px" } })).toBeNull();
  // My other seat recolours my box: changed, my box, never its neighbour.
  expect(
    theirs({ kind: "style", nodes: [node("k0")], set: { "background-color": "#551eb8" } }),
  ).toEqual([["k0"], [], []]);
  // Then deletes it: deleted, my box.
  expect(theirs({ kind: "remove", nodes: [node("k0")] })).toEqual([[], ["k0"], []]);
  // I delete a box; somebody brings it back.
  const h3 = PAGE.slice(PAGE.indexOf("  <div"), PAGE.indexOf("\n", PAGE.indexOf("  <div")) + 1);
  mine({ kind: "remove", nodes: [node("h3")] });
  // Somebody puts a copy of it in: a new thing, not mine brought back.
  expect(
    theirs({ kind: "insert", parent: readScreen(page.text).body, index: 0, html: h3.trim() }),
  ).toBeNull();
  expect([sameThingsLine(new Set(["Ana"])), sameThingsLine(new Set(["Ana", "Cy"]))]).toEqual([
    "You and Ana changed the same things, and theirs stand.",
    "You and others changed the same things, and theirs stand.",
  ]);
});

const named = mateNamedFiles();

// witness: apps/web/src/components/zerops/designs/designSession.ts | : text.by === undefined || text.back !== undefined; → : text.by === undefined;
it("PPL-WORKWHOSE: Only another person's or another Mate's change takes my work, named: not my own from my other Mate, not a change the Mate names nobody for, not what my Mate draws as I asked it, not an earlier state brought back, which is said whole; breaks: every heading I ask my Mate to rewrite is offered back to me, or my own quick changes come back as someone's", () => {
  const source = (text: string, told: Partial<DesignText> = {}): DesignSource => ({
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, { ...named(HOME, text), ...told }]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const person = (id: string, name: string) => ({ kind: "person" as const, id, name });
  const takenBy = (told: Partial<DesignText>) => {
    const store = createDesignSession(source(start));
    store.getState().sync(source(start));
    store.getState().setPerson("Ben", "ben");
    const heading = [...readScreen(start).nodes.values()].find((node) => node.tag === "h1")!.id;
    store.getState().edit(HOME, { kind: "text", node: heading, text: "Ben weekends" });
    // The Mate tells the person's own write back, then the other's change over it.
    store.getState().sync(source(store.getState().files.get(HOME)!.text, { by: "person" }));
    store.getState().sync(source(page("Ana evenings", zine, hours), told));
    return store.getState().taken.map(({ who }) => who.map(({ name }) => name));
  };
  expect(takenBy({ by: "project", who: [person("ana", "Ana")] })).toEqual([["Ana"]]);
  expect(takenBy({ by: "person" })).toEqual([]);
  expect(takenBy({ by: "project", who: [person("ben", "Ben")] })).toEqual([]);
  expect(takenBy({})).toEqual([]);
  const back = "2026-12-23T10:00:00.000Z";
  expect(takenBy({ by: "project", who: [person("ana", "Ana")], back })).toEqual([]);
});
