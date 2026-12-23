import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";
import { expect, it } from "vite-plus/test";

import { withEdits } from "@t3tools/shared/design/props";

import {
  innerElement,
  innerLine,
  partWithSetWords,
  wordsAsProp,
  wordsMarkup,
} from "./instanceSets";

const HERO = `<template>
  <section>
    <h1 class="font-display">Breakfast at <em class="text-brand">Ida's</em>.<br />Every weekend.</h1>
    <div class="h-40 bg-moss"></div>
  </section>
</template>
`;
const HOME = `<!doctype html>
<title>Home</title>
<body>
  <x-hero></x-hero>
</body>
`;
const file = (name: string, text: string): DesignText => ({ file: name, text, revision: "r1" });
const session = {
  files: new Map([
    ["home.html", file("home.html", HOME)],
    ["parts/hero.html", file("parts/hero.html", HERO)],
  ]),
  tree: (screen: string) => readScreen(screen === "home.html" ? HOME : HERO),
};
const part = readScreen(HERO);
const idOf = (tag: string) => [...part.nodes.values()].find((node) => node.tag === tag)!.id;
const use = [...readScreen(HOME).nodes.values()].find((node) => node.tag === "x-hero")!.id;

// witness: apps/web/src/components/zerops/designs/canvas/instanceSets.ts |     if (parent == null || !(holder?.typable === true || holder?.mixed === true)) break; →     if (parent == null || holder?.typable === true || holder?.mixed === true) break;
it("CNV-USE-LINE: Inside a component in use a press on any word means the whole line it stands in, a slanted word and a line break included, and that line can be written in; a box that holds no words cannot; breaks: pressing the slanted word of a headline edits two letters of it alone, or a headline with a slanted word takes no cursor at all", () => {
  const line = innerLine(session, "home.html", use, idOf("em"));
  expect(line).toBe(`${use}/${idOf("h1")}`);
  expect(innerLine(session, "home.html", use, idOf("h1"))).toBe(line);
  const headline = innerElement(session, "home.html", line)!;
  expect(headline.writable).toBe(true);
  expect(headline.words).toBe("Breakfast at Ida's.Every weekend.");
  expect(headline.wordsAt?.node).toBe(idOf("h1"));
  expect(innerElement(session, "home.html", `${use}/${idOf("div")}`)!.writable).toBe(false);
});

// witness: apps/web/src/components/zerops/designs/canvas/instanceSets.ts |         : `${opening}${wordsMarkup(run.runs, text, tree)}</${element.tag}>`; →         : `<${element.tag}>${wordsMarkup(run.runs, text, tree)}</${element.tag}>`;
it("CNV-USE-MARKS: Words written in a use are written with the marks that stood around them, each as the component writes it, and only the words differ; breaks: the slanted word of a headline changed in one use loses its colour, or its line break", () => {
  const markup = wordsMarkup(
    [
      "Lunch at ",
      { node: idOf("em"), runs: ["Ida's own"] },
      ".",
      { node: idOf("br"), runs: [] },
      "On <Sundays>.",
    ],
    HERO,
    part,
  );
  expect(markup).toBe('Lunch at <em class="text-brand">Ida\'s own</em>.<br />On &lt;Sundays&gt;.');
});

const CARD = `<template>
  <article>
    <h3 data-name="Title">Ceramic vase</h3>
    <p>Hand thrown <em>stoneware</em></p>
  </article>
</template>
`;
const SHOP = `<!doctype html>
<title>Shop</title>
<body>
  <x-card></x-card>
  <x-card></x-card>
</body>
`;

// witness: apps/web/src/components/zerops/designs/canvas/instanceSets.ts |   if (inner.set !== null || !runs.every((run) => typeof run === "string")) return null; →   if (inner.set !== null || runs.length > 0) return null;
it("CNV-USE-PROP: Plain words written in one use make a choice of every use named after the line, the component keeping its words as the default and this use setting its own; a line with marks in it stays this use's own set; breaks: writing in one card changes every card, or none", () => {
  const shop = {
    files: new Map([
      ["shop.html", file("shop.html", SHOP)],
      ["parts/card.html", file("parts/card.html", CARD)],
    ]),
    tree: (screen: string) => readScreen(screen === "shop.html" ? SHOP : CARD),
  };
  const card = readScreen(CARD);
  const at = (tag: string) => [...card.nodes.values()].find((node) => node.tag === tag)!.id;
  const second = [...readScreen(SHOP).nodes.values()].filter((node) => node.tag === "x-card")[1]!
    .id;
  const title = innerElement(shop, "shop.html", `${second}/${at("h3")}`)!;
  const made = wordsAsProp(CARD, title, "Tall vase", ["Tall vase"]);
  expect(made?.edit).toEqual({
    kind: "attribute",
    nodes: [second],
    name: "title",
    value: "Tall vase",
  });
  const written = withEdits(CARD, made!.part)!;
  expect(written).toContain('<template title="Ceramic vase">');
  expect(written).toContain('<h3 data-name="Title">{title}</h3>');
  const line = innerElement(shop, "shop.html", `${second}/${at("p")}`)!;
  expect(wordsAsProp(CARD, line, "Glazed", ["Glazed"])).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/canvas/instanceSets.ts |   const written = `${openingOf(source)}${inside.trim()}</${element.tag}>`; →   const written = `${openingOf(source)}</${element.tag}>`;
it("CNV-USE-EVERYWHERE: Change it everywhere writes what one use says of a line into the component, words and marks as the use wrote them, in the line's own tags; breaks: the press empties the headline in every use, or drops the slanted word's colour", () => {
  const changed = partWithSetWords(
    HERO,
    part,
    idOf("h1"),
    '<x-set name="Title">Lunch at <em class="text-brand">Ida\'s own</em>.<br />Every weekend.</x-set>',
  );
  expect(changed).toBe(
    HERO.replace(
      /<h1[\s\S]*<\/h1>/u,
      '<h1 class="font-display">Lunch at <em class="text-brand">Ida\'s own</em>.<br />Every weekend.</h1>',
    ),
  );
  expect(partWithSetWords(HERO, part, "n99", "<x-set>Words</x-set>")).toBeNull();
});
