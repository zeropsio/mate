import { expect, it } from "vite-plus/test";

import { applyEdit } from "./edit.ts";
import { editOps } from "./editOps.ts";
import type { ScreenEdit } from "./model.ts";
import { applyOps, idsOf } from "./ops.ts";
import { readScreen } from "./tree.ts";

const page = `<!doctype html><html><head><title>Home</title></head><body><h1 class="text-xl">Hi</h1><p>One</p><p>Two</p></body></html>`;
const ids = idsOf(page, "c0");
const node = (tag: string, nth = 0) =>
  [...readScreen(page).nodes.values()].filter((one) => one.tag === tag)[nth]!.id;
const step = { seat: "ana", clock: 7 };

// witness: packages/shared/src/design/editOps.ts | return { parent: idOf(parent), after: last === undefined ? null : idOf(last) }; → return { parent: idOf(parent), after: null };
it("DSG-EDIT-OPS: A person's edit said as ops on ids, applied by the ops' own rules to the page it was made on, gives the page the edit gives, for a property, a class, words, a piece put in, moved, copied and taken away; breaks: a step travels as ops that make another page on the other Mates than on the canvas that made it", () => {
  const edits: ReadonlyArray<ScreenEdit> = [
    { kind: "style", nodes: [node("h1")], set: { "font-weight": "700" } },
    { kind: "attribute", nodes: [node("h1")], name: "class", value: "text-xl underline" },
    { kind: "text", node: node("p"), text: "First" },
    { kind: "insert", parent: readScreen(page).body, index: 2, html: "<hr>" },
    { kind: "move", nodes: [node("p", 1)], parent: readScreen(page).body, index: 0 },
    { kind: "duplicate", nodes: [node("p")] },
    { kind: "remove", nodes: [node("p", 1)] },
  ];
  for (const edit of edits) {
    const ops = editOps({ text: page, ids }, edit, step, () => null);
    const byOps = applyOps("home.html", page, ids, ops).text;
    expect(byOps, edit.kind).toBe(applyEdit(page, edit, null)?.text);
  }
  expect(
    editOps(
      { text: page, ids },
      { kind: "move", nodes: [node("p", 1)], parent: readScreen(page).body, index: 0 },
      step,
      () => null,
    ),
  ).toEqual([
    {
      op: "move",
      id: "c:c0:2",
      from: { parent: "body", after: "c:c0:1" },
      parent: "body",
      after: null,
    },
  ]);
});
