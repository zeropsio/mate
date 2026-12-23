import { expect, it } from "vite-plus/test";

import { drawnFrom, everyStatePage, systemPages, systemRedraws } from "./system.ts";

const THEME = `@theme {
  --color-ground: #faf8f3;
  --color-brand: #24573e;
  --color-brand-ink: #ffffff;
}
[data-theme="dark"] {
  --color-ground: #111513;
}
`;

const withTheme = (
  pages: ReadonlyArray<{ readonly file: string; readonly text: string }>,
  theme: string,
) =>
  new Map([
    ["theme.css", { text: theme }],
    ...pages.map((page) => [page.file, { text: page.text }] as const),
  ]);

// witness: packages/shared/src/design/system.ts | return drawn !== null && drawn.stands ? → return drawn !== null ?
it("DSG-SYSTEM-DRAWN: A page drawn from the theme is drawn again when the theme changes, and one a person changed by hand since is left as it is", () => {
  const pages = systemPages(THEME);
  expect(systemRedraws(withTheme(pages, THEME))).toEqual([]);

  const moved = THEME.replace("#24573e", "#1f4c36");
  const colours = pages.find((page) => page.kind === "colours")!;
  expect(systemRedraws(withTheme(pages, moved)).map((page) => page.file)).toEqual([colours.file]);
  expect(systemRedraws(withTheme(pages, moved))[0]!.text).toContain("#1f4c36");

  // Shown in another theme, it is still the canvas's, and keeps the theme it is shown in.
  const dark = colours.text.replace("<html>", '<html data-theme="dark">');
  expect(drawnFrom(dark)?.stands).toBe(true);
  expect(systemRedraws(withTheme([{ file: colours.file, text: dark }], moved))[0]!.text).toContain(
    '<html data-theme="dark">',
  );

  const byHand = colours.text.replace(">Colours</h1>", ">Our colours</h1>");
  expect(drawnFrom(byHand)).toEqual({ kind: "colours", of: null, stands: false });
  expect(systemRedraws(withTheme([{ file: colours.file, text: byHand }], moved))).toEqual([]);
});

// witness: packages/shared/src/design/system.ts | (theme) => token.themes[theme] !== undefined || on?.themes[theme] !== undefined, → (theme) => token.themes[theme] === undefined,
it("DSG-SYSTEM-THEMES: A colour stands once for each theme that gives it a value of its own, and what the theme writes on it is written on it", () => {
  const colours = systemPages(THEME).find((page) => page.kind === "colours")!.text;
  const tile = (name: string) =>
    colours.slice(
      colours.indexOf(`<figure data-name="${name}"`),
      colours.indexOf("</figure>", colours.indexOf(`<figure data-name="${name}"`)),
    );
  expect(tile("ground").match(/data-theme="dark"/g)).toHaveLength(1);
  expect(tile("ground")).toContain("#111513");
  expect(tile("brand").match(/data-theme="dark"/g)).toBeNull();
  expect(tile("brand")).toContain("bg-brand text-brand-ink");
});

// witness: packages/shared/src/design/system.ts | ...FORCED_STATES.filter((state) => state.uses.test(text)), → ...FORCED_STATES,
it("DSG-SYSTEM-STATES: A component stands in each of its choices, in each state its own classes speak of and in no other, and with its words made long", () => {
  const button = `<template variant="solid | ghost" label="Save">\n  <button class="bg-brand hover:bg-ground disabled:opacity-40" data-variant="{variant}">{label}</button>\n</template>\n`;
  const page = everyStatePage(
    new Map([
      ["theme.css", { text: THEME }],
      ["parts/button.html", { text: button }],
    ]),
    "button",
  )!;
  expect(page.file).toBe("button-states.html");
  expect(drawnFrom(page.text)).toEqual({ kind: "states", of: "button", stands: true });
  expect(page.text.match(/data-force="(\w+)"/g)).toEqual([
    'data-force="hover"',
    'data-force="disabled"',
    'data-force="hover"',
    'data-force="disabled"',
  ]);
  expect(page.text).toContain('<x-button variant="ghost"></x-button>');
  expect(page.text).toContain('<x-button variant="solid" label="A much longer label');

  // The component changes: its page is drawn again; the component goes: its page stays.
  const files = new Map([
    ["theme.css", { text: THEME }],
    ["parts/button.html", { text: button.replace("hover:bg-ground", "bg-ground") }],
    [page.file, { text: page.text }],
  ]);
  expect(systemRedraws(files)[0]!.text).not.toContain('data-force="hover"');
  files.delete("parts/button.html");
  expect(systemRedraws(files)).toEqual([]);
});
