import { expect, it } from "vite-plus/test";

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
