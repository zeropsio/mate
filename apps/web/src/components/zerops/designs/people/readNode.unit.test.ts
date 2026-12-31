import { expect, it } from "vite-plus/test";
import { readScreenSource } from "@t3tools/shared/design/tree";

import { readNode } from "./readNode";

// witness: apps/web/src/components/zerops/designs/people/readNode.ts | for (const words of place.words) { → for (const words of [...place.words].reverse()) {
it("PPL-WRITENEAR: A running write's place on its page is the element holding the first of its words that stands there, strongest first; words naming only what the page does not hold yet place it nowhere; breaks: the pointer stands on the hero, which the script only names, while it replaces the reviews' heading", () => {
  const text = `<title>Lumi</title>\n<body>\n  <section data-name="Hero">\n    <h1>Sleep under the sky</h1>\n  </section>\n  <section data-name="Reviews">\n    <h2>Reviews</h2>\n    <p>Two nights from 90</p>\n  </section>\n</body>\n`;
  const { tree } = readScreenSource(text);
  const tagOf = (words: ReadonlyArray<string>) => {
    const id = readNode(text, tree, { kind: "near", words });
    return id === null ? null : `${tree.nodes.get(id)?.tag} ${tree.nodes.get(id)?.label}`;
  };
  const reviews = tagOf(['data-name="Reviews"']);
  expect([
    tagOf(["<h2>Reviews</h2>", 'data-name="Hero"']),
    tagOf(['data-name="Map"', "Two nights from 90"]),
    tagOf(['data-name="Map"', ">Getting here<"]),
    reviews,
  ]).toEqual(["h2 Reviews", "p Two nights from 90", null, reviews]);
});
