import { expect, it } from "vite-plus/test";

import { inheritedLook } from "./inherited.ts";
import { readScreen } from "./tree.ts";

// witness: packages/shared/src/design/inherited.ts | const gives = sets(token).filter((property) => !covered.has(property)); → const gives: string[] = [];
it("DSG-INHERITED: A thing taken out of what holds it carries the type and ink those elements gave it, the nearest one's word winning and its own word kept, its page's body only where it goes to another page; breaks: a headline pulled out of a hero onto the ground turns into the body's small grey sans", () => {
  const tree = readScreen(
    `<body class="font-sans text-ink"><section class="font-display text-rose-700 text-6xl md:text-7xl p-8"><div class="tracking-tight text-moss"><h1 class="font-bold">Fresh bread</h1></div></section></body>`,
  );
  const headline = [...tree.nodes.values()].find((node) => node.tag === "h1")!.id;
  expect(inheritedLook(tree, headline, null).classes.toSorted()).toEqual(
    ["font-display", "md:text-7xl", "text-6xl", "text-moss", "tracking-tight"].toSorted(),
  );
  const bare = readScreen(`<body class="font-serif text-ink"><p>Fresh bread</p></body>`);
  const words = [...bare.nodes.values()].find((node) => node.tag === "p")!.id;
  expect(inheritedLook(bare, words, null).classes).toEqual([]);
  expect(inheritedLook(bare, words, null, true).classes.toSorted()).toEqual(
    ["font-serif", "text-ink"].toSorted(),
  );
});
