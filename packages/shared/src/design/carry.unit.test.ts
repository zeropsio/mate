import { expect, it } from "vite-plus/test";

import { carryLook, inheritedOf, landLook, type CarriedLook } from "./carry.ts";

/** Tailwind's own theme, as much of it as the cases use. */
const DEFAULTS = `@theme {
  --font-sans: ui-sans-serif, system-ui, sans-serif;
  --spacing: 0.25rem;
  --radius-lg: 0.5rem;
  --text-lg: 1.125rem;
  --text-lg--line-height: calc(1.75 / 1.125);
}
`;
const SOURCE_THEME = `@import url("https://fonts.googleapis.com/css2?family=Brygada+1918&display=swap");

@theme {
  --color-brand: oklch(0.5 0.195 6);
  --color-ink: oklch(0.24 0.045 155);
  --color-action: var(--color-brand);
  --font-display: "Brygada 1918", Georgia, serif;
  --font-body: system-ui, sans-serif;
  --text-title: 3rem;
  --text-title--line-height: 1.1;
}

[data-theme="dark"] {
  --color-brand: oklch(0.7 0.15 6);
  --color-ink: oklch(0.95 0.01 155);
}
`;
const HEADER = `<template><header class="bg-action p-4"><x-logo></x-logo></header></template>`;
const LOGO = `<template><span class="font-display text-title">Kiln</span></template>`;
const SOURCE_PARTS = new Map([
  ["parts/site-header.html", HEADER],
  ["parts/logo.html", LOGO],
]);
const PIECE = `<section class="rounded-lg bg-brand text-lg"><x-site-header></x-site-header><h2 class="text-ink">Prices</h2></section>`;

const copied = (around: ReadonlyArray<ReadonlyArray<string>> = []): CarriedLook =>
  carryLook({
    markup: PIECE,
    theme: SOURCE_THEME,
    parts: SOURCE_PARTS,
    defaults: DEFAULTS,
    around,
    own: ["rounded-lg", "bg-brand", "text-lg"],
  });
const landed = (
  theme: string | null,
  parts: ReadonlyMap<string, string> = new Map(),
  look = copied(),
  around: ReadonlyArray<ReadonlyArray<string>> = [],
) =>
  landLook(look, {
    theme,
    parts,
    defaults: DEFAULTS,
    inherited: inheritedOf(around, ["rounded-lg", "bg-brand", "text-lg"], theme),
  });

// witness: packages/shared/src/design/carry.ts |     const here = members.every((one) => sameToken(one, known.at(one.name), themes)); →     const here = false;
it("DSG-CARRYSAME: A piece pasted where every name it uses means the same as where it was copied brings nothing: no theme written, no component made, its markup as copied; breaks: pasting within one design rewrites its theme, or a paste that needs nothing is slow", () => {
  const here = landed(SOURCE_THEME, SOURCE_PARTS);
  expect([here.theme, here.parts, here.markup(PIECE)]).toEqual([null, [], PIECE]);
});

// witness: packages/shared/src/design/carry.ts |     const name = free ? token.name : freeName(token.name, taken); →     const name = token.name;
it("DSG-CARRYLOOK: A piece pasted into another design looks as it looked: each variable it uses comes with its dark value where the target lacks it, one the target holds otherwise (Tailwind's own included) comes under a free name its markup then says, aliases and a text style's lines come along, its fonts' import comes, and its components with those they use, one the target holds otherwise under a free name; the target's own values stay; breaks: a section copied out of Kiln comes into Larch with its orange gone, its bars black and 'No component site header'", () => {
  const target = `@theme {\n  --color-brand: oklch(0.6 0.2 250);\n  --radius-lg: 1rem;\n}\n`;
  const otherHeader = `<template><header class="bg-white">Larch</header></template>`;
  const there = landed(target, new Map([["parts/site-header.html", otherHeader]]));
  const theme = there.theme ?? "";
  // The target's own brand and radius stand; the pasted piece's come beside them.
  expect(theme).toContain("--color-brand: oklch(0.6 0.2 250);");
  expect(theme).toContain("--color-brand-2: oklch(0.5 0.195 6);");
  expect(theme).toContain("--color-brand-2: oklch(0.7 0.15 6);");
  expect(theme).toContain("--radius-lg: 1rem;");
  expect(theme).toContain("--radius-lg-2: 0.5rem;");
  expect(theme).toContain("--color-action: var(--color-brand-2);");
  expect(theme).toContain("--text-title--line-height: 1.1;");
  expect(theme).toContain("family=Brygada+1918");
  expect(there.markup(PIECE)).toBe(
    `<section class="rounded-lg-2 bg-brand-2 text-lg"><x-site-header-2></x-site-header-2><h2 class="text-ink">Prices</h2></section>`,
  );
  expect(there.parts.map((part) => part.file).toSorted()).toEqual([
    "parts/logo.html",
    "parts/site-header-2.html",
  ]);
  expect(there.parts.find((part) => part.file === "parts/site-header-2.html")?.text).toBe(HEADER);
});

// witness: packages/shared/src/design/carry.ts |     return as === here ? [] : [as]; →     return [];
it("DSG-CARRYINHERITED: What a piece inherited where it was copied (its face, colour, size, line, spacing, weight, alignment) and would inherit otherwise where it lands goes onto its root by the same classes; what it would inherit alike adds nothing; breaks: a heading copied out of a page whose body says font-body text-ink takes the other page's face and colour", () => {
  const look = copied([["font-body", "text-ink", "p-8"]]);
  expect([look.inherited.family, look.inherited.color]).toEqual(["font-body", "text-ink"]);
  const other = landed(SOURCE_THEME, SOURCE_PARTS, look, [["font-display", "text-ink"]]);
  expect(other.markup(PIECE)).toBe(
    PIECE.replace('class="rounded-lg', 'class="font-body rounded-lg'),
  );
  const alike = landed(SOURCE_THEME, SOURCE_PARTS, look, [["text-ink", "font-body"]]);
  expect(alike.markup(PIECE)).toBe(PIECE);
  // What the piece sets itself (its own text-lg) it keeps, whatever it lands in.
  const small = landed(SOURCE_THEME, SOURCE_PARTS, look, [["font-body", "text-ink", "text-sm"]]);
  expect(small.markup(PIECE)).toBe(PIECE);
});

// witness: packages/shared/src/design/carry.ts |       return [[property, page[property] ?? null]]; →       return [[property, null]];
it("DSG-CARRYPAGERULE: What a theme's page rule gives every element (body { font-family: var(--font-body) }, html, :root, @layer base) is inherited as the class that says the same, and a piece pasted where the page says otherwise takes it onto its root; breaks: a heading from a design whose theme sets the body's face lands in another in that design's face", () => {
  const theme = `${SOURCE_THEME}\nbody {\n  font-family: var(--font-body);\n  color: var(--color-ink);\n}\n`;
  const look = carryLook({
    markup: PIECE,
    theme,
    parts: SOURCE_PARTS,
    defaults: DEFAULTS,
    around: [],
    own: ["rounded-lg", "bg-brand", "text-lg"],
  });
  expect([look.inherited.family, look.inherited.color]).toEqual(["font-body", "text-ink"]);
  const there = landed(SOURCE_THEME, SOURCE_PARTS, look);
  expect(there.markup(PIECE)).toBe(
    PIECE.replace('class="rounded-lg', 'class="font-body text-ink rounded-lg'),
  );
  const same = landed(theme, SOURCE_PARTS, look);
  expect(same.markup(PIECE)).toBe(PIECE);
});
