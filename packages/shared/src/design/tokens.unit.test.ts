import { expect, it } from "vite-plus/test";

import {
  addTheme,
  bringInTheme,
  inlineToken,
  readTokens,
  removeTheme,
  renameToken,
  setToken,
  themeDifferences,
  tokenUses,
} from "./tokens.ts";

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

// witness: packages/shared/src/design/tokens.ts | return current?.trim() === value.trim() → return current?.trim() !== value.trim()
it("DSG-TOKEN-APP: An app's stylesheet, its :root and its .dark as a theme, brings in only the values the design states otherwise, and says each one", () => {
  const app = `:root {\n  --color-brand: oklch(0.6 0.2 250);\n  --color-surface: #fafafa;\n}\n.dark {\n  --color-surface: #000;\n}\n`;
  expect(themeDifferences(THEME, app)).toEqual([
    { name: "--color-surface", theme: null, design: "#fff", app: "#fafafa" },
    { name: "--color-surface", theme: "dark", design: "#0b0b0c", app: "#000" },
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
