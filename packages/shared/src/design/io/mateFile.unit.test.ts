import { expect, it } from "vite-plus/test";

import { namingFiles, packDesign, standingAlone, unpackDesign } from "./mateFile.ts";

const bytes = (...held: number[]) => new Uint8Array(held);

// witness: packages/shared/src/design/io/mateFile.ts |         if (!texts.has(file)) texts.set(file, named); →         texts.set(file, named);
it("DIO-MATEALONE: A design taken to another project as a file carries everything it draws with, the components, look and pictures of the library it stood on too, its own winning and a picture of the same name kept beside the design's, and leaves behind only its old app's pages, counted; breaks: in the other project its buttons are empty boxes, or the library's logo replaces its own", () => {
  const design = {
    texts: new Map([
      [
        "design.json",
        JSON.stringify({
          name: "Tea shop",
          library: "brand",
          places: { "home.html": { x: 40, y: 0 } },
          live: [
            { id: "a", service: "web", path: "/" },
            { id: "b", url: "https://example.com/menu" },
          ],
        }),
      ],
      ["theme.css", "@theme { --color-*: initial; --color-ink: navy; }"],
      ["home.html", '<img src="assets/logo.png"><x-button></x-button><x-card></x-card>'],
      ["parts/card.html", "<div>Own card</div>"],
    ]),
    assets: new Map([["assets/logo.png", bytes(1)]]),
  };
  const library = {
    texts: new Map([
      ["design.json", JSON.stringify({ name: "Brand", isLibrary: true })],
      ["theme.css", '@import "tailwindcss";\n@theme { --color-brand: teal; }'],
      ["home.html", "The library's own page"],
      ["parts/button.html", '<a><img src="assets/logo.png"></a>'],
      ["parts/card.html", "<div>The library's card</div>"],
    ]),
    assets: new Map([["assets/logo.png", bytes(2)]]),
  };
  const { texts, assets, stayed, name } = unpackDesign(
    packDesign("Tea shop", standingAlone(design, library)),
  );
  expect({ name, stayed }).toEqual({ name: "Tea shop", stayed: 1 });
  expect(texts.get("home.html")).toBe(design.texts.get("home.html"));
  expect(texts.get("parts/card.html")).toBe("<div>Own card</div>");
  expect(texts.get("parts/button.html")).toBe('<a><img src="assets/logo-2.png"></a>');
  expect([...assets].map(([file, held]) => [file, [...held]])).toEqual([
    ["assets/logo.png", [1]],
    ["assets/logo-2.png", [2]],
  ]);
  const theme = texts.get("theme.css")!;
  expect(theme.startsWith('@import "tailwindcss";')).toBe(true);
  expect(theme.indexOf("--color-brand: teal")).toBeLessThan(theme.indexOf("--color-ink: navy"));
  expect(theme).not.toContain("initial");
  expect(JSON.parse(texts.get("design.json")!)).toEqual({
    name: "Tea shop",
    places: { "home.html": { x: 40, y: 0 } },
    live: [{ id: "b", url: "https://example.com/menu", width: 1440, height: 900, title: null }],
  });
});

// witness: packages/shared/src/design/io/mateFile.ts |     new RegExp(`(?<![\\w/-])((?:\\.\\.?/)*)(${any})`, "gu"), →     new RegExp(`((?:\\.\\.?/)*)(${any})`, "gu"),
it("DIO-MATENAMES: A page brought to another project names its pictures by the names they got there, however it wrote them, and never the end of another site's address; breaks: a brought page shows broken pictures, or one of another site's", () => {
  const names = new Map([
    ["assets/tea.png", "assets/tea-k2.png"],
    ["assets/tea.png.webp", "assets/tea-png-k2.webp"],
    ["assets/two cups.jpg", "assets/two-cups-k2.jpg"],
    ["assets/same.svg", "assets/same.svg"],
  ]);
  expect(
    namingFiles(
      '<img src="assets/tea.png"><img src="./assets/tea.png.webp"><img src="assets/two%20cups.jpg"><img src="assets/same.svg"><img src="https://example.com/assets/tea.png"><p style="background:url(../assets/two cups.jpg)">',
      names,
    ),
  ).toBe(
    '<img src="assets/tea-k2.png"><img src="./assets/tea-png-k2.webp"><img src="assets/two-cups-k2.jpg"><img src="assets/same.svg"><img src="https://example.com/assets/tea.png"><p style="background:url(../assets/two-cups-k2.jpg)">',
  );
});
