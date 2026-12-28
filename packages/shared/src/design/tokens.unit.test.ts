import { expect, it } from "vite-plus/test";

import {
  addTheme,
  bringInTheme,
  chosenAround,
  inlineToken,
  readTokens,
  removeTheme,
  renameToken,
  setToken,
  sideOf,
  themeAxes,
  themeAgreed,
  themedValue,
  themeDifferences,
  themeKeyOf,
  tokenUses,
} from "./tokens.ts";
import { readScreen } from "./tree.ts";

const THEME = `@import "tailwindcss";

@theme {
  --color-*: initial;
  --color-brand: oklch(0.6 0.2 250);
  --color-surface: #fff; /* page */
  --radius-card: 12px;
}

@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));

[data-theme="dark"] {
  --color-surface: #0b0b0c;
}
`;

// witness: packages/shared/src/design/tokens.ts | if (!match[1]!.endsWith("*")) { → if (match[1]) {
it("DSG-TOKENS: A theme's variables read with their value in each theme, and resets and variants are no variables", () => {
  expect(readTokens(THEME)).toEqual({
    themes: ["dark"],
    tokens: [
      { name: "--color-brand", kind: "color", value: "oklch(0.6 0.2 250)", themes: {} },
      { name: "--color-surface", kind: "color", value: "#fff", themes: { dark: "#0b0b0c" } },
      { name: "--radius-card", kind: "length", value: "12px", themes: {} },
    ],
  });
});

// witness: packages/shared/src/design/tokens.ts | return text.slice(0, existing.value[0]) + change.value + text.slice(existing.value[1]); → return text.slice(0, existing.from) + change.value + text.slice(existing.value[1]);
it("DSG-TOKEN-WRITE: A variable is written in place, added after its rule's last, removed with its line, and a theme comes and goes whole", () => {
  const changed = setToken(
    setToken(setToken(THEME, { name: "--color-brand", theme: "dark", value: "red" }), {
      name: "--color-surface",
      theme: null,
      value: null,
    }),
    { name: "--radius-card", theme: null, value: "16px" },
  );
  expect(changed).toBe(
    THEME.replace("  --color-surface: #fff; /* page */\n", "")
      .replace("--radius-card: 12px", "--radius-card: 16px")
      .replace(
        "  --color-surface: #0b0b0c;\n",
        "  --color-surface: #0b0b0c;\n  --color-brand: red;\n",
      ),
  );
  expect(
    removeTheme(
      setToken(addTheme(THEME, "sepia"), { name: "--color-brand", theme: "sepia", value: "#a52" }),
      "sepia",
    ),
  ).toBe(THEME);
});

// witness: packages/shared/src/design/tokens.ts | `^(!?-?(?:${tailwind.utilities.map(escapeRegExp).join("|")})-)${escapeRegExp(tailwind.key)}((?:/[^\\s!]+)?!?)$`, → `^(!?-?(?:${tailwind.utilities.map(escapeRegExp).join("|")})-)${escapeRegExp(tailwind.key)}(.*)$`,
it("DSG-TOKEN-RENAME: A variable renamed follows into its declarations, every var() and every Tailwind class naming it, variants and opacity kept, never into a longer name; deleted, its uses keep its value", () => {
  const screen = `<body class="bg-brand md:hover:bg-brand/50 text-brand-ink p-4"><p class="!border-t-brand x" style="color: var(--color-brand)">Hi</p></body>`;
  expect(renameToken(screen, "--color-brand", "--color-primary")).toBe(
    `<body class="bg-primary md:hover:bg-primary/50 text-brand-ink p-4"><p class="!border-t-primary x" style="color: var(--color-primary)">Hi</p></body>`,
  );
  expect(renameToken(THEME, "--color-brand", "--color-primary")).toBe(
    THEME.replace("--color-brand:", "--color-primary:"),
  );
  expect(tokenUses(screen, "--color-brand")).toBe(4);
  expect(inlineToken(screen, "--color-brand", "#2f6f4f")).toBe(
    `<body class="bg-[#2f6f4f] md:hover:bg-[#2f6f4f]/50 text-brand-ink p-4"><p class="!border-t-[#2f6f4f] x" style="color: #2f6f4f">Hi</p></body>`,
  );
});

// witness: packages/shared/src/design/tokens.ts |     const written = utility.replace(uses, arbitrary); →     const written = utility;
it("DSG-TOKEN-INLINE-GRADIENT: A deleted variable a gradient class names goes into that class as Tailwind writes a value, its spaces as _, so the gradient stays; breaks: the bar turns plain once its colour variable is deleted", () => {
  const bar = `<div class="h-2 bg-[linear-gradient(90deg,var(--color-brand),var(--color-signal))]"></div>`;
  expect(inlineToken(bar, "--color-brand", "oklch(0.55 0.18 250)")).toBe(
    `<div class="h-2 bg-[linear-gradient(90deg,oklch(0.55_0.18_250),var(--color-signal))]"></div>`,
  );
});

// witness: packages/shared/src/design/tokens.ts | === place.app.trim()) return []; → !== place.app.trim()) return [];
it("DSG-TOKEN-APP: An app's stylesheet, its :root and its .dark as a theme, brings in only the values the design states otherwise, and says each one", () => {
  const app = `:root {\n  --color-brand: oklch(0.6 0.2 250);\n  --color-surface: #fafafa;\n}\n.dark {\n  --color-surface: #000;\n}\n`;
  expect(themeDifferences(THEME, app)).toEqual([
    { name: "--color-surface", theme: null, design: "#fff", app: "#fafafa", side: "unseen" },
    { name: "--color-surface", theme: "dark", design: "#0b0b0c", app: "#000", side: "unseen" },
  ]);
  const brought = bringInTheme(THEME, app);
  expect(readTokens(brought).tokens.find((token) => token.name === "--color-surface")).toEqual({
    name: "--color-surface",
    kind: "color",
    value: "#fafafa",
    themes: { dark: "#000" },
  });
  expect(themeDifferences(brought, app)).toEqual([]);
});

// witness: packages/shared/src/design/tokens.ts | ? "app" → ? "here"
it("DSG-TOKEN-SIDE: A value that differs from the app's is told by the side that moved it since both last held it alike, and one never held alike is unseen", () => {
  const app = `:root {\n  --color-brand: oklch(0.6 0.2 250);\n  --color-surface: #fafafa;\n}\n.dark {\n  --color-surface: #000;\n}\n`;
  const alike = bringInTheme(THEME, app);
  const agreed = themeAgreed(alike, app, {});
  expect(themeDifferences(alike, app, agreed)).toEqual([]);
  const here = setToken(alike, { name: "--color-surface", theme: null, value: "#eee" });
  const there = app.replace("#000", "#111");
  const sides = (design: string, css: string) =>
    themeDifferences(design, css, agreed).map((each) => [each.name, each.theme, each.side]);
  expect(sides(here, app)).toEqual([["--color-surface", null, "here"]]);
  expect(sides(alike, there)).toEqual([["--color-surface", "dark", "app"]]);
  expect(sides(here, app.replace("#fafafa", "#ddd"))).toEqual([["--color-surface", null, "both"]]);
  expect(themeDifferences(here, app, {}).map((each) => each.side)).toEqual(["unseen"]);
  expect(sideOf(themeDifferences(here, there, agreed))).toBe("both");
  // Held alike again, the record follows; a place no longer held alike keeps its last.
  expect(themeAgreed(here, app, agreed)).toEqual(agreed);
});

// witness: packages/shared/src/design/tokens.ts | if (target === null || seen.has(target) || !found.has(target)) → if (true)
it("DSG-TOKEN-KINDS: A variable reads as a word when quoted, as an on/off when it asks a yes or no in 1 or 0, and one that points at another as that one's kind; breaks: an alias of a colour shows as Other and takes no colour picker", () => {
  const theme = `@theme {\n  --brand: #2f6f4f;\n  --action: var(--brand);\n  --loop-a: var(--loop-b);\n  --loop-b: var(--loop-a);\n  --label-sale: "Sale";\n  --show-badge: 1;\n  --columns: 3;\n}\n`;
  expect(
    Object.fromEntries(readTokens(theme).tokens.map((token) => [token.name, token.kind])),
  ).toEqual({
    "--brand": "color",
    "--action": "color",
    "--loop-a": "other",
    "--loop-b": "other",
    "--label-sale": "word",
    "--show-badge": "switch",
    "--columns": "number",
  });
});

// witness: packages/shared/src/design/tokens.ts | if (fits && (best === null || count >= best.parts)) best = { key, parts: count }; → if (fits && best === null) best = { key, parts: count };
it("DSG-TOKEN-AXES: A second axis is its own blocks, where two meet a block of both decides as the cascade does, and a theme of one axis reads and writes as it always did; breaks: dark kiln draws kiln's brand", () => {
  const AXES = `@theme {
  --color-brand: #e9644a;
  --color-ink: #111;
}

[data-theme="dark"] {
  --color-brand: #ff8a65;
  --color-ink: #eee;
}

[data-brand="kiln"] {
  --color-brand: #b5542f;
}

[data-brand="kiln"][data-theme="dark"] {
  --color-brand: #d9774f;
}
`;
  const { tokens, themes } = readTokens(AXES);
  expect(themes).toEqual(["dark", "brand=kiln", "dark+brand=kiln"]);
  expect(themeAxes(themes)).toEqual([
    { axis: "theme", values: ["dark"] },
    { axis: "brand", values: ["kiln"] },
  ]);
  const brand = tokens.find((token) => token.name === "--color-brand")!;
  const ink = tokens.find((token) => token.name === "--color-ink")!;
  expect(themedValue(brand, { theme: "dark", brand: "kiln" })).toBe("#d9774f");
  expect(themedValue(brand, { theme: null, brand: "kiln" })).toBe("#b5542f");
  expect(themedValue(ink, { theme: "dark", brand: "kiln" })).toBe("#eee");
  expect(themedValue(ink, { theme: null, brand: null })).toBe("#111");
  // A meeting written anew lands in a block of both, written theme first, and nested either way.
  const key = themeKeyOf({ brand: "kiln", theme: "dark" })!;
  expect(key).toBe("dark+brand=kiln");
  const met = setToken("@theme {\n  --color-ink: #111;\n}\n", {
    name: "--color-ink",
    theme: key,
    value: "#fff",
  });
  expect(met).toContain(
    '[data-theme="dark"][data-brand="kiln"],\n[data-theme="dark"] [data-brand="kiln"],\n[data-brand="kiln"] [data-theme="dark"] {\n  --color-ink: #fff;\n}',
  );
  expect(readTokens(met).tokens[0]!.themes).toEqual({ "dark+brand=kiln": "#fff" });
  // One axis: the same file, the same keys, the same writes as before there were axes.
  const one = readTokens(THEME);
  expect(one.themes).toEqual(["dark"]);
  expect(setToken(THEME, { name: "--color-surface", theme: "dark", value: "#000" })).toBe(
    THEME.replace("--color-surface: #0b0b0c;", "--color-surface: #000;"),
  );
  // An app's own dark mode by class still comes in as the dark theme.
  expect(bringInTheme(THEME, ".dark { --color-surface: #111; }")).toContain(
    '[data-theme="dark"] {\n  --color-surface: #111;',
  );
});

// witness: packages/shared/src/design/tokens.ts |       chosen[axis] = own; →       chosen[axis] = shown[axis] ?? null;
it("DSG-TOKEN-DRAWNIN: A variable beside an element is drawn in the theme the element is drawn in: the nearest element around it that sets one, else what the canvas shows; a variable with no value for that theme is its base; breaks: the colour picker of a box on a dark page lists sand as its light beige", () => {
  const [sand, line] = readTokens(
    '@theme { --color-sand: #efe6cf; --color-line: #e5e1d7; }\n[data-theme="dark"] { --color-sand: #433c2b; }',
  ).tokens;
  const page = (body: string, inner: string) =>
    readScreen(`<!doctype html><body${body}><section${inner}><p>Hi</p></section><p>Out</p></body>`);
  const at = (tree: ReturnType<typeof readScreen>, words: string) =>
    [...tree.nodes.values()].find((node) => node.text === words)!.id;
  const drawn = (tree: ReturnType<typeof readScreen>, words: string, shown: string | null) =>
    [sand, line].map((token) =>
      themedValue(token!, chosenAround(tree, at(tree, words), { theme: shown }, ["theme"])),
    );
  const light = page("", "");
  const dark = page(' data-theme="dark"', "");
  const island = page("", ' data-theme="dark"');
  const table: ReadonlyArray<
    readonly [ReturnType<typeof readScreen>, string, string | null, ReadonlyArray<string>]
  > = [
    [light, "Hi", null, ["#efe6cf", "#e5e1d7"]],
    [light, "Hi", "dark", ["#433c2b", "#e5e1d7"]],
    [dark, "Hi", null, ["#433c2b", "#e5e1d7"]],
    [island, "Hi", null, ["#433c2b", "#e5e1d7"]],
    [island, "Out", null, ["#efe6cf", "#e5e1d7"]],
  ];
  for (const [tree, words, shown, values] of table)
    expect(drawn(tree, words, shown)).toEqual(values);
});
