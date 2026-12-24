import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { sameThingsLine, takenWords } from "./clashLines";
import { ownWork } from "./ownWork";

const HOME = "home.html";
const MINUTE = 60_000;
const card = (name: string, words: string) =>
  `  <section><h2>${name}</h2><p>${words}</p></section>\n`;
const page = (heading: string, ...cards: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n  <h1>${heading}</h1>\n${cards.join("")}</body>\n`;
const [zine, hours] = [card("Featured zine", "Low tide"), card("Hours", "Noon to six")];
const start = page("The calendar", zine, hours);

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts | const kept = joinFile(file, held.without, after!, before!); → const kept = joinFile(file, before!, after!, held.without);
it("PPL-WORKTAKEN: Whatever another person changes, deletes or takes back of what I changed in the last ten minutes is offered back to me with who did it, alone and with the rest of their change left standing; what they change beside it, or after that time, is no news; breaks: my heading and the block I just wrote vanish with no word and no way back", () => {
  const wrote = page("Ben weekends", card("Featured zine", "High tide"), hours);
  const told = (after: string, minutes = 1) => {
    const work = ownWork();
    work.changed(HOME, start, page("Ben weekends", zine, hours), 0);
    work.changed(HOME, page("Ben weekends", zine, hours), wrote, 0);
    const taken = work.changedBy(HOME, wrote, after, minutes * MINUTE);
    return taken && { line: takenWords(taken, () => "Home", "Ana").line, back: taken.mine };
  };
  const later = card("Hours", "Noon to ten");
  expect(told(page("Ana evenings", card("Featured zine", "High tide"), later))).toEqual({
    line: "Ana changed the words of Home's heading after you did.",
    back: page("Ben weekends", card("Featured zine", "High tide"), later),
  });
  expect(told(page("Ben weekends", hours))).toEqual({
    line: "Ana deleted “Featured zine”, which you changed.",
    back: wrote,
  });
  expect(told(page("Ben weekends", zine, hours))).toEqual({
    line: "Ana changed Home after you did.",
    back: wrote,
  });
  expect(told(page("Ben weekends", card("Featured zine", "High tide"), later))).toBeNull();
  expect(told(page("Ana evenings", hours), 11)).toBeNull();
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
