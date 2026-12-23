import { expect, it } from "vite-plus/test";

import { detachInstance, readPart } from "./parts.ts";
import { bindingEdits, newLookEdits, propBindingsOf, unbindingEdits, withEdits } from "./props.ts";

const CARD = `<template>
  <article class="rounded-card bg-card p-4">
    <img src="assets/vase.png" alt="" />
    <h3 data-name="Title">Ceramic vase</h3>
    <span data-name="Badge">New</span>
  </article>
</template>
`;

// witness: packages/shared/src/design/props.ts | edits: [onTemplate(current), { kind: "words", node, runs: [`{${name}}`] }], → edits: [{ kind: "words", node, runs: [`{${name}}`] }],
it("DSG-PROP-BIND: An element of a component made a prop is named by itself, keeps what it shows as the default, and a use that sets it draws its own value while the others draw the default; taken away, the element shows the default as its own again", () => {
  const words = bindingEdits(CARD, "n3", "words", "Ceramic vase")!;
  const picture = bindingEdits(withEdits(CARD, words.edits)!, "n2", "picture", "assets/vase.png")!;
  const both = withEdits(withEdits(CARD, words.edits)!, picture.edits)!;
  const shown = bindingEdits(both, "n4", "shown", "")!;
  const all = withEdits(both, shown.edits)!;
  const parts = new Map([["parts/card.html", all]]);
  expect([words.name, picture.name, shown.name]).toEqual(["title", "picture", "show-badge"]);
  expect(readPart("parts/card.html", all).props.map((prop) => [prop.name, prop.fallback])).toEqual([
    ["title", "Ceramic vase"],
    ["picture", "assets/vase.png"],
    ["show-badge", "Shown"],
  ]);
  expect([...propBindingsOf(all)]).toEqual([
    ["picture", { kind: "picture", node: "n2" }],
    ["title", { kind: "words", node: "n3" }],
    ["show-badge", { kind: "shown", node: "n4" }],
  ]);
  const own = detachInstance(
    `<x-card title="Tall vase" picture="assets/tall.png" show-badge="Hidden"></x-card>`,
    parts,
  );
  expect(own).toContain(">Tall vase</h3>");
  expect(own).toContain('src="assets/tall.png"');
  expect(own).toContain('data-show-badge="Hidden"');
  expect(detachInstance(`<x-card></x-card>`, parts)).toContain(">Ceramic vase</h3>");
  const colour = bindingEdits(all, "n3", "colour", "var(--color-ink)")!;
  expect(colour.name).toBe("title-colour");
  expect(
    detachInstance(
      `<x-card title-colour="#c2185b"></x-card>`,
      new Map([["parts/card.html", withEdits(all, colour.edits)!]]),
    ),
  ).toContain('style="color: #c2185b"');
  // Bound already, it is that prop again; words with marks in them are no prop.
  expect(bindingEdits(all, "n3", "words", "x")).toEqual({ name: "title", edits: [] });
  expect(
    bindingEdits("<template><h3>A <em>b</em></h3></template>", "n1", "words", "A b"),
  ).toBeNull();
  expect(withEdits(all, unbindingEdits(all, "n3", "words")!)).toBe(
    withEdits(withEdits(CARD, picture.edits)!, shown.edits),
  );
});

// witness: packages/shared/src/design/props.ts | { kind: "attribute", nodes: [tree.body], name: prop, value: [...values, look].join(" | ") }, → { kind: "attribute", nodes: [tree.body], name: prop, value: look },
it("DSG-PROP-LOOK: One look more stands beside the first as a choice the root carries, and again beside those", () => {
  const first = newLookEdits(CARD, null)!;
  const once = withEdits(CARD, first.edits)!;
  expect(readPart("parts/card.html", once).props).toEqual([
    { name: "look", choices: ["Default", "Look 2"], fallback: "Default" },
  ]);
  expect(once).toContain('data-look="{look}"');
  const again = withEdits(
    once,
    newLookEdits(once, { prop: "look", values: ["Default", "Look 2"] })!.edits,
  )!;
  expect(readPart("parts/card.html", again).props[0]?.choices).toEqual([
    "Default",
    "Look 2",
    "Look 3",
  ]);
});
