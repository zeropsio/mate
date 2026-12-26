import type { DesignText } from "@t3tools/shared/design/model";
import { expect, it } from "vite-plus/test";

import { pagesUsing } from "./variables.logic";

const files = (texts: Readonly<Record<string, string>>): ReadonlyMap<string, DesignText> =>
  new Map(Object.entries(texts).map(([file, text]) => [file, { file, revision: "r0", text }]));

const page = (body: string) => `<title>Page</title>\n<body>\n  ${body}\n</body>\n`;

// witness: apps/web/src/components/zerops/designs/system/variables.logic.ts | if (!changed) break; → break;
it("SYS-PAGES-USING: A colour of the design dragged in its picker shows on every page that uses it, by a class, by its variable, through a component, a component inside a component or a variable that takes its value from it, and on no other page; breaks: a page whose button is a component keeps the old brand colour while it is dragged, or sixty pages that never use it repaint at every move", () => {
  const design = files({
    "theme.css": `@theme {\n  --color-brand: #2f6f4f;\n  --color-accent: var(--color-brand);\n  --color-ink: #111;\n}\n`,
    "parts/hero.html": `<template><section><x-button></x-button></section></template>\n`,
    "parts/button.html": `<template><button class="bg-brand">Go</button></template>\n`,
    "parts/note.html": `<template><p class="text-ink">Note</p></template>\n`,
    "classed.html": page(`<p class="text-brand">Hi</p>`),
    "styled.html": page(`<p style="color: var(--color-brand)">Hi</p>`),
    "button.html": page(`<x-button></x-button>`),
    "hero.html": page(`<x-hero></x-hero>`),
    "accent.html": page(`<p class="border-accent">Hi</p>`),
    "plain.html": page(`<p class="text-ink">Hi</p><x-note></x-note>`),
    "design.json": `{"rows":{"classed.html":{"at":1,"n":0}}}`,
  });
  expect(pagesUsing("--color-brand", design).toSorted()).toEqual([
    "accent.html",
    "button.html",
    "classed.html",
    "hero.html",
    "styled.html",
  ]);
});
