import { expect, it } from "vite-plus/test";

import { applyEdit } from "./edit.ts";
import { editOps } from "./editOps.ts";
import { copyName, layerChildren, titledCard } from "./naming.ts";
import { fileNow, idsOf } from "./ops.ts";
import type { ScreenEdit } from "./model.ts";
import {
  carriedSource,
  followNodes,
  readScreen,
  readScreenSource,
  type ScreenSource,
  writesWords,
} from "./tree.ts";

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

// witness: packages/shared/src/design/tree.ts | if (fromA.length !== fromB.length) continue; → if (fromB.length === 0) continue;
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

// witness: packages/shared/src/design/tree.ts | const found = new Map([[0, 0], ...inOrder, ...whole]); → const found = new Map([[0, 0], ...inOrder]);
it("DSG-FOLLOWHELD: Among parts of one look an element is followed by what it holds: moved, it is itself where it stands now, and one taken away while the next was written in has no answer; breaks: another person's move or removal puts my selection, or the words I type, on the part beside mine", () => {
  const invite = (...names: ReadonlyArray<string>) =>
    readScreen(
      `<body>\n${names.map((name) => `  <section class="py-6"><h2>${name}</h2></section>\n`).join("")}</body>`,
    );
  // n1 to n6: Hero and its words, Calendar and its words, Visit and its words.
  const before = invite("Hero", "Calendar", "Visit");
  const all = ["n1", "n2", "n3", "n4", "n5", "n6"];
  expect(Object.fromEntries(followNodes(before, invite("Visit", "Calendar", "Hero"), all))).toEqual(
    { n1: "n5", n2: "n6", n3: "n3", n4: "n4", n5: "n1", n6: "n2" },
  );
  expect(Object.fromEntries(followNodes(before, invite("Hero", "Visit us"), all))).toEqual({
    n1: "n1",
    n2: "n2",
  });
});

// witness: packages/shared/src/design/tree.ts | (startsA[at] === startsB[box] || !asRead(box)), → (startsA[at] === startsB[box] || asRead(box)),
it("DSG-FOLLOWSTART: An element written with the start tag it was read with is itself whatever it holds now, and no element read with another start tag takes its place: a box taken out from inside it dissolves; breaks: an agent's ungroup of the inner box keeps the inner box in the outer's place, so the outer and a colour set on the inner go untold", () => {
  const card = (inside: string, beside = "") =>
    readScreen(`<body><div class="card">${inside}<p>B</p></div>${beside}</body>`);
  // n1 the card, n2 the inner box, n3 its heading, n4 the card's words.
  const before = card(`<div class="relative bg-red-500"><h2>A</h2></div>`);
  const all = ["n1", "n2", "n3", "n4"];
  const found = { n1: "n1", n3: "n2", n4: "n3" };
  expect(Object.fromEntries(followNodes(before, card(`<h2>A</h2>`), all))).toEqual(found);
  // The inner box's own words left loose in the card change what the card holds, not which it is.
  const worded = card(`<div class="relative bg-red-500">Hi<h2>A</h2></div>`);
  expect(Object.fromEntries(followNodes(worded, card(`Hi<h2>A</h2>`), all))).toEqual(found);
  // Another card of that look beside it, found by what it holds, leaves this one its own.
  const twin = `<div class="card"><p>C</p></div>`;
  expect(
    Object.fromEntries(
      followNodes(
        card(`<div class="relative bg-red-500"><h2>A</h2></div>`, twin),
        card(`<h2>A</h2>`, twin),
        all,
      ),
    ),
  ).toEqual(found);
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

// witness: packages/shared/src/design/naming.ts | return alt || label || file || "Picture"; → return file || alt || label || "Picture";
it("DSG-NAME: An element is named by the name it was given, its component, its words when it is words, a picture's alt before its file, else by what it is (Icon, Picture), never by its tag; breaks: a chip or a layer says h1 or img where the person sees a headline or a picture of beans", () => {
  const tree = readScreen(
    '<title>Home</title><body><h1>Slow coffee, <em>by post.</em> Every week</h1><img src="assets/hero-2.png?v=3"><img src="a.png" alt="Beans in a jar"><x-bean-card></x-bean-card><section data-name="Offer"><p>Hi</p></section><svg class="size-4"></svg></body>',
  );
  expect([...tree.nodes.values()].slice(1).map((node) => node.label)).toEqual([
    "Slow coffee, by post. Every week",
    "by post.",
    "hero-2.png",
    "Beans in a jar",
    "Bean card",
    "Offer",
    "Hi",
    "Icon",
  ]);
});

const PAGE = `<title>Home</title><body>
<header><div class="mx-auto flex"><a>Fernwood</a><nav><a>Shop</a><a>Care</a></nav></div></header>
<main>
  <section><div><h1>Plants that stay</h1><p>Grown slowly.</p><div class="flex gap-3"><button>Shop</button><a>Find yours</a></div></div></section>
  <section><h2>Bestsellers</h2><div class="grid grid-cols-3"><div class="border p-4"><h3>Fig</h3><p>64</p></div><div class="border p-4"><h3>Fern</h3><p>32</p></div><div class="border p-4"><h3>Pot</h3><p>18</p></div></div></section>
</main>
<footer><p>Free delivery</p></footer>
</body>`;

// witness: packages/shared/src/design/naming.ts | if (heading?.tag === "h1") return "Hero"; → if (heading?.tag === "h2") return "Hero";
it("DSG-NAME-PLACE: A container is named by its part of the page: its tag or role, the block that holds the headline, its own heading as a title, what it holds and how it lays it out, never by the words inside it run together; breaks: three rows in a row read the same glued sentence and nobody can tell the navigation from the hero", () => {
  const tree = readScreen(PAGE);
  const held = [...tree.nodes.values()].filter((node) => node.children.length > 0).slice(1);
  expect(held.map((node) => `${node.tag} ${node.label}`)).toEqual([
    "header Header",
    "div Row",
    "nav Navigation",
    "main Content",
    "section Hero",
    "div Group",
    "div Buttons",
    "section Bestsellers",
    "div Grid of 3",
    "div Card",
    "div Card",
    "div Card",
    "footer Footer",
  ]);
});

// witness: packages/shared/src/design/naming.ts | node.children.length === 1 && plain(node, source, PLAIN); → node.children.length >= 1 && plain(node, source, PLAIN);
it("DSG-FOLD: A list of the page leaves out a box that only stands around one element, or is all a named part holds, and has no name, paint or place of its own, and the runs inside a text; a box that is kept (the selected one) shows; breaks: a heading sits five rows deep under boxes nobody drew, or the box a person just selected is nowhere in the list", () => {
  const tree = readScreen(
    `<body><header><div class="mx-auto flex"><a>Fernwood</a><nav><a>Shop</a><a>Care</a></nav></div></header><section><div class="mx-auto"><div class="px-6"><h2>Care <em>guides</em></h2><p>Water weekly.</p></div></div></section><div class="bg-white p-4"><div><p>One</p><p>Two</p></div><p>Free delivery</p></div></body>`,
  );
  const rows = (node: string, kept: ReadonlyArray<string> = []) =>
    layerChildren(tree, node, { everything: false, kept: new Set(kept) }).map(
      (id) => `${tree.nodes.get(id)!.tag} ${tree.nodes.get(id)!.label}`,
    );
  const idOf = (tag: string, at = 0) =>
    [...tree.nodes.values()].filter((node) => node.tag === tag)[at]!.id;
  expect(rows(tree.body)).toEqual(["header Header", "section Care guides", "div Section"]);
  expect(rows(idOf("header"))).toEqual(["a Fernwood", "nav Navigation"]);
  expect(rows(idOf("section"))).toEqual(["h2 Care guides", "p Water weekly."]);
  expect(rows(idOf("div", 3))).toEqual(["div Text block", "p Free delivery"]);
  expect(rows(idOf("h2"))).toEqual([]);
  expect(rows(idOf("header"), [idOf("div")])).toEqual(["div Row"]);
  expect(layerChildren(tree, idOf("header"), { everything: true, kept: new Set() })).toEqual([
    idOf("div"),
  ]);
});

// witness: packages/shared/src/design/naming.ts | if (max ? width >= px : width < px) return null; → if (max ? width >= px : width > px) return null;
it("DSG-MARK: An element's mark is read from its classes as they apply on a screen of its width: a row, a column, a grid, placed by itself, not drawn; breaks: a phone screen's stacked menu wears the desktop's row mark, and what the phone hides looks drawn", () => {
  const body =
    '<body><div class="flex flex-col md:flex-row"><p>a</p><img></div><div class="hidden md:grid"><p>a</p><img></div><div class="absolute grid"><p>a</p><img></div></body>';
  const marks = (width: number) =>
    [...readScreen(`<meta name="viewport" content="width=${width}">${body}`).nodes.values()]
      .filter((node) => node.tag === "div")
      .map((node) => [node.layer.kind, node.layer.undrawn, node.layer.absolute]);
  expect(marks(390)).toEqual([
    ["column", false, false],
    ["group", true, false],
    ["grid", false, true],
  ]);
  expect(marks(1440)).toEqual([
    ["row", false, false],
    ["grid", false, false],
    ["grid", false, true],
  ]);
});

// witness: packages/shared/src/design/naming.ts | classes.some((utility) => /^p[xy]?-/u.test(utility)) → classes.some((utility) => /^m[xy]?-/u.test(utility))
it("DSG-PRESS: A link drawn as a button, with a ground of its own and padding around its words, is a button to every surface, and a plain link stays a link; breaks: a page's main press wears the link's mark, and the component made of it is called Link", () => {
  const tree = readScreen(
    '<body><a class="rounded bg-brand px-4 py-2.5 text-white">Book a seat</a><a class="underline">Read the terms</a><a class="bg-transparent px-2">Skip</a></body>',
  );
  expect([...tree.nodes.values()].slice(1).map((node) => [node.label, node.layer.kind])).toEqual([
    ["Book a seat", "button"],
    ["Read the terms", "link"],
    ["Skip", "link"],
  ]);
});

// witness: packages/shared/src/design/naming.ts |       variants.length > 0 && variants.every((one) => one.startsWith("data-")) && paints(utility) →       false
it("DSG-NAME-PAINTED: A box whose ground a prop's value chooses (data-[tone=moss]:bg-moss) is a Rectangle as one with a plain ground is, and only a box nothing paints is a Spacer; breaks: a product card's colour swatch is called Spacer on its card", () => {
  const part = readScreen(
    '<template tone="moss | clay"><article><div class="aspect-square data-[tone=moss]:bg-moss data-[tone=clay]:bg-clay" data-tone="{tone}"></div><div class="h-4 bg-sand"></div><div class="h-4 hover:bg-sand"></div><div class="h-4"></div></article></template>',
  );
  expect([...part.nodes.values()].slice(2).map((node) => node.label)).toEqual([
    "Rectangle",
    "Rectangle",
    "Spacer",
    "Spacer",
  ]);
});

// witness: packages/shared/src/design/naming.ts |   nodes.set(root.id, { ...root, label: title }); →   nodes.set(root.id, root);
it("DSG-NAME-CARD: A component's card is titled by the component's name and its root is called by it too; a heading's prop place names nothing inside it either, the prop's default does; breaks: the product card's root reads {name} in the sheet's head and the path above it", () => {
  const card = titledCard(
    "parts/product-card.html",
    readScreen(
      '<template name="Plant" price="24"><article><div><section><h3>{name}</h3></section><p>{price}</p></div></article></template>',
    ),
  );
  expect(card.head.title).toBe("Product card");
  expect([...card.nodes.values()].slice(1).map((node) => node.label)).toEqual([
    "Product card",
    expect.any(String),
    "Plant",
    "Plant",
    "24",
  ]);
});

// witness: packages/shared/src/design/naming.ts | return first === "" ? partWords(name) : first; → return first === "" ? first : partWords(name);
it("DSG-NAME-PROP: On a component's card an element whose words are a prop's place is named by the prop's default, as the card draws it, or by the prop's name where it has none; a screen's own braces stay words; breaks: the inspector and the layers call a button's text {label}", () => {
  const part = readScreen(
    '<template label="Save" hint="" tone="moss | clay"><button><span>{label}</span><small>{hint}</small><b>{tone} pot</b></button></template>',
  );
  expect([...part.nodes.values()].slice(2).map((node) => node.label)).toEqual([
    "Save",
    "Hint",
    "moss pot",
  ]);
  const screen = readScreen("<body><p>{label}</p></body>");
  expect([...screen.nodes.values()].slice(1).map((node) => node.label)).toEqual(["{label}"]);
});

// witness: packages/shared/src/design/naming.ts |   for (let n = numbered ? Number(numbered[2]) + 1 : 2; ; n += 1) { →   for (let n = 2; ; n += 1) {
it("DSG-COPY-NAME: A copy of a screen is called by the screen's name and the next free number, and a copy of a numbered one counts on from its number; breaks: four copies in a row end as Board copy copy copy copy, or a copy of Board 3 is called Board 2 again", () => {
  const taken = new Set(["Board", "Board 2", "Board 4"]);
  expect(copyName("Board", taken)).toBe("Board 3");
  expect(copyName("Board 2", taken)).toBe("Board 3");
  expect(copyName("Board 4", taken)).toBe("Board 5");
  expect(copyName("Home, phone", new Set())).toBe("Home, phone 2");
});

// witness: packages/shared/src/design/tree.ts | const shift = (at: number) => (at >= gone ? at + delta : at); → const shift = (at: number) => at;
it("DSG-CARRY: A page whose look changed on one element is read from its last reading as a fresh reading reads it, every element's place, attributes, name and layer alike, its classes or its style changed, set or taken away; breaks: a held arrow key makes the canvas select, name or edit the wrong element", () => {
  const before = `<!doctype html><title>Home</title><body class="p-4">\n  <div class="block" data-name="Hero">\n    <h1 class="text-xl">Hello</h1>\n    <p>Come <em>in</em></p>\n  </div>\n  <section><a href="#" class="underline">Go</a></section>\n</body>`;
  const tree = readScreen(before);
  const id = (tag: string) => [...tree.nodes.values()].find((node) => node.tag === tag)!.id;
  const edits: ReadonlyArray<ScreenEdit> = [
    { kind: "style", nodes: [id("h1")], set: { "margin-top": "12px" } },
    { kind: "style", nodes: [id("div")], set: { display: "flex" } },
    { kind: "style", nodes: [id("a")], set: { "text-decoration-line": null } },
    { kind: "attribute", nodes: [id("p")], name: "style", value: "color: red" },
  ];
  const plain = (source: ScreenSource) => ({
    nodes: [...source.tree.nodes.values()].map((node) => ({
      ...node,
      attributes: [...node.attributes],
      label: node.label,
      layer: node.layer,
    })),
    ranges: [...source.attributeRanges].map(([node, ranges]) => [node, [...ranges]]),
  });
  let text = before;
  let source = readScreenSource(before);
  for (const edit of edits) {
    const after = applyEdit(text, edit, null, source)!.text;
    const carried = carriedSource(source, text, after);
    expect(carried, edit.kind).not.toBeNull();
    expect(plain(carried!), JSON.stringify(edit)).toEqual(plain(readScreenSource(after)));
    [text, source] = [after, carried!];
  }
  // Anything but a look is read again.
  const linked = applyEdit(
    text,
    { kind: "attribute", nodes: [id("a")], name: "href", value: "/x" },
    null,
  )!;
  expect(carriedSource(source, text, linked.text)).toBeNull();
});

// witness: packages/shared/src/design/tree.ts |   "cite", →   "x-cite",
it("DSG-QUOTEWORDS: A quote with its own words and a cite, as agents write it, is one text a person writes in: her word changed, its cite stands with its class and words; breaks: double-pressing the quote or pressing Enter on it opens nothing", () => {
  const PAGE = `<title>Home</title>\n<body>\n  <blockquote>The best crust in the street.<cite class="block">A neighbour</cite></blockquote>\n</body>\n`;
  const tree = readScreen(PAGE);
  const quote = [...tree.nodes.values()].find((node) => node.tag === "blockquote")!.id;
  const cite = [...tree.nodes.values()].find((node) => node.tag === "cite")!.id;
  const ids = idsOf(PAGE, "c0");
  const edit = {
    kind: "words" as const,
    node: quote,
    runs: ["The best pizza in the street.", { node: cite, runs: ["A neighbour"] }],
  };
  const ops = editOps({ text: PAGE, ids }, edit, { seat: "juno.a", clock: 5 }, () => null);
  const folded =
    "apart" in ops
      ? null
      : fileNow("home.html", { text: PAGE, ids }, [
          { seat: "juno.a", clock: 5, file: "home.html", ops },
        ]).file?.text;
  expect([writesWords(tree, quote), folded]).toEqual([
    true,
    `<title>Home</title>\n<body>\n  <blockquote>The best pizza in the street.<cite class="block">A neighbour</cite></blockquote>\n</body>\n`,
  ]);
});
