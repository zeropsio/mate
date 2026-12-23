import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";
import { expect, it } from "vite-plus/test";

import { innerElement, innerLine, wordsMarkup } from "./instanceSets";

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

// witness: apps/web/src/components/zerops/designs/canvas/instanceSets.ts |     if (parent == null || !holder?.typable) break; →     if (parent == null || holder?.typable) break;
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
