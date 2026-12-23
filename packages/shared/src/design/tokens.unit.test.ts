import { expect, it } from "vite-plus/test";

import { addTheme, readTokens, removeTheme, setToken } from "./tokens.ts";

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
