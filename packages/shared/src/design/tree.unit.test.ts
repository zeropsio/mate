import { expect, it } from "vite-plus/test";

import { applyEdit } from "./edit.ts";
import { followNodes, readScreen } from "./tree.ts";

// witness: packages/shared/src/design/tree.ts | startsTag(text, location.startTag.startOffset, child.tagName) && → true &&
it("DSG-IDS: Every node of a screen names bytes its file has: elements HTML invents (a tbody, an img read from <image>) or head-only elements get none, svg shapes do", () => {
  const text = `<title>Home</title>\n<style>p { color: red }</style>\n<table><tr><td>1</td></tr></table>\n<p>a<div>b</div>c</p>\n<image src="a.png">\n<svg viewBox="0 0 1 1"><path d="M0"/></svg>\n<script>1</script>`;
  const tree = readScreen(text);
  const nodes = [...tree.nodes.values()];
  expect(
    nodes.map((node) => [node.tag, node.parent, text.slice(node.startTag[0], node.startTag[1])]),
  ).toEqual([
    ["body", null, ""],
    ["table", "n0", "<table>"],
    ["tr", "n1", "<tr>"],
    ["td", "n2", "<td>"],
    ["p", "n0", "<p>"],
    ["div", "n0", "<div>"],
    ["svg", "n0", '<svg viewBox="0 0 1 1">'],
    ["path", "n6", '<path d="M0"/>'],
  ]);
  expect(tree.head).toEqual({ title: "Home", width: 1440, height: null });
});

// witness: packages/shared/src/design/tree.ts | if (fromA.length === fromB.length) found.set(id, fromB[fromA.indexOf(node)]!.candidate.id); → if (fromB.length > 0) found.set(id, fromB[0]!.candidate.id);
it("DSG-FOLLOW: A selected element is found again after an agent writes around it or changes it in place, and one that is gone has no answer", () => {
  const before = readScreen(
    `<body>\n  <h1 class="a">Hi</h1>\n  <ul>\n    <li>One</li>\n    <li>Two</li>\n  </ul>\n  <p>Gone</p>\n</body>`,
  );
  const after = readScreen(
    `<body>\n  <nav>New</nav>\n  <h1 class="a b">Hi there</h1>\n  <ul>\n    <li>One</li>\n    <li>2</li>\n    <li>Three</li>\n  </ul>\n</body>`,
  );
  // h1 changed in place, ul and li One moved down by one; li Two has two places it could be; p is gone.
  expect(Object.fromEntries(followNodes(before, after, ["n1", "n2", "n3", "n4", "n5"]))).toEqual({
    n1: "n2",
    n2: "n3",
    n3: "n4",
  });
});

// witness: packages/shared/src/design/tree.ts | const root = template ?? body; → const root = body;
it("DSG-TEMPLATE: A component's file, one template and nothing else, reads as a page of what its template holds, the template's own tags and props standing for the body, so an edit lands in the file's own bytes; a screen that holds a template among its content reads as before", () => {
  const part = `<!-- a press -->\n<template variant="solid | ghost" label="Save">\n  <button class="rounded-lg" data-variant="{variant}"><slot>{label}</slot></button>\n</template>\n`;
  const tree = readScreen(part);
  const body = tree.nodes.get(tree.body)!;
  expect(part.slice(body.startTag[0], body.startTag[1])).toBe(
    '<template variant="solid | ghost" label="Save">',
  );
  expect([...body.attributes]).toEqual([
    ["variant", "solid | ghost"],
    ["label", "Save"],
  ]);
  expect(
    [...tree.nodes.values()].map((node) => [node.tag, node.parent, part.slice(...node.startTag)]),
  ).toEqual([
    ["body", null, '<template variant="solid | ghost" label="Save">'],
    ["button", "n0", '<button class="rounded-lg" data-variant="{variant}">'],
    ["slot", "n1", "<slot>"],
  ]);
  const edited = applyEdit(part, {
    kind: "attribute",
    nodes: ["n1"],
    name: "type",
    value: "button",
  });
  expect(edited?.text).toBe(part.replace('"{variant}">', '"{variant}" type="button">'));

  const screen = readScreen(`<body>\n  <template><p>Later</p></template>\n  <p>Now</p>\n</body>`);
  expect([...screen.nodes.values()].map((node) => node.tag)).toEqual(["body", "p"]);
});

// witness: packages/shared/src/design/tree.ts | ?? "Box"; → ?? node.tag;
it("DSG-NAME: An element is named by its data-name, its part, else its words cut short, else by what it is (Text, Picture, Button, Link, Box), never by its tag; breaks: a chip or a layer says h1 or div where the person sees a headline or a box", () => {
  const tree = readScreen(
    '<title>Home</title><body><h1>Slow coffee, <em>by post.</em> Every week</h1><img src="a.png"><div></div><a>Shop</a><section data-name="Hero"><p>Hi</p></section></body>',
  );
  expect([...tree.nodes.values()].slice(1).map((node) => node.label)).toEqual([
    "Slow coffee, by post…",
    "by post.",
    "Picture",
    "Box",
    "Shop",
    "Hero",
    "Hi",
  ]);
});
