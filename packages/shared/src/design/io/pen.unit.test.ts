import { expect, it } from "vite-plus/test";

import { penToDesign } from "./pen.ts";

/** A pen.dev file as its public format page writes one: two screens on a page, a component and its instance, themed variables. */
const DOC = {
  version: "2.28",
  themes: { mode: ["light", "dark"] },
  variables: {
    "color.ink": {
      type: "color",
      value: [
        { value: "#111111", theme: { mode: "light" } },
        { value: "#EEEEEE", theme: { mode: "dark" } },
      ],
    },
    "space.m": { type: "number", value: 16 },
  },
  children: [
    {
      type: "page",
      id: "page",
      name: "Shop",
      children: [
        {
          id: "button",
          type: "frame",
          reusable: true,
          name: "Button",
          cornerRadius: 9999,
          padding: [8, 16],
          fill: "#2F6F4F",
          children: [
            { id: "label", type: "text", name: "Label", content: "Submit", fill: "#FFFFFF" },
          ],
        },
        {
          id: "home",
          type: "frame",
          name: "Home",
          x: 0,
          y: 0,
          width: 400,
          height: 300,
          layout: "vertical",
          gap: "$space.m",
          padding: 24,
          fill: "#FFFFFF",
          children: [
            {
              id: "title",
              type: "text",
              content: "Ferns",
              fontSize: 32,
              fontWeight: "700",
              fill: "$color.ink",
            },
            { id: "buy", type: "ref", ref: "button", descendants: { label: { content: "Buy" } } },
          ],
        },
        {
          id: "cart",
          type: "frame",
          name: "Cart",
          x: 520,
          y: 0,
          width: 400,
          height: 300,
          theme: { mode: "dark" },
        },
        { id: "remark", type: "note", content: "Check the price", x: 0, y: 400 },
      ],
    },
  ],
};

const DESIGN = penToDesign(DOC, { taken: () => false, icon: () => null });
const FILES = Object.fromEntries(DESIGN.files.map((file) => [file.file, file.text]));

// witness: packages/shared/src/design/io/pen.ts |       css.push(["display", "flex"], ["flex-direction", layout === "horizontal" ? "row" : "column"]); →       css.push(["display", "flex"], ["flex-direction", "row"]);
it("DIO-PENSCREENS: A pen.dev file's frames on a page are screens of their size where they stood, a layout their flex with its gap and padding, words in their size and weight, a variable a theme variable, a frame's own theme its data attribute, and a note the canvas's", () => {
  expect(DESIGN.screens.map((screen) => [screen.name, screen.file])).toEqual([
    ["Home", "home.html"],
    ["Cart", "cart.html"],
  ]);
  expect(DESIGN.places["cart.html"]).toEqual({ x: 520, y: 0 });
  expect(FILES["home.html"]).toContain('content="width=400, height=300"');
  expect(FILES["home.html"]).toMatch(
    /<body class="[^"]*flex flex-col gap-\[calc\(var\(--space-m\)_\*_1px\)\] py-\[24px\] px-\[24px\][^"]*" data-brought>/u,
  );
  expect(FILES["home.html"]).toContain("text-[32px]");
  expect(FILES["home.html"]).toContain("font-[700]");
  expect(FILES["home.html"]).toContain(">Ferns</p>");
  expect(FILES["cart.html"]).toContain('data-theme="dark"');
  expect(FILES["theme.css"]).toContain("--color-ink: #111111;");
  expect(FILES["theme.css"]).toContain('[data-theme="dark"] {\n  --color-ink: #EEEEEE;\n}');
  expect(DESIGN.notes).toEqual([{ text: "Check the price", x: 0, y: 400 }]);
});

// witness: packages/shared/src/design/io/pen.ts |             ? escapeText(change.content).replace(/\n/gu, "<br />") →             ? null
it("DIO-PENPARTS: A pen.dev component is a part, standing where it is drawn as its own first instance, and an instance names it with what it changes as x-sets on the layers it names", () => {
  expect(FILES["parts/button.html"]).toContain('data-name="Label"');
  expect(FILES["parts/button.html"]).toContain(">Submit</p>");
  expect(FILES["home.html"]).toMatch(
    /<x-button[^>]*>\s*<x-set name="Label">Buy<\/x-set>\s*<\/x-button>/u,
  );
  expect(DESIGN.left.size).toBe(0);
});
