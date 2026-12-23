import { expect, it } from "vite-plus/test";

import { bringOutsideIn, type OutsideReader } from "./outside.ts";
import { siteFiles } from "./site.ts";

const SHEET = "https://fonts.googleapis.com/css2?family=Fraunces:wght@400;700&display=swap";
const FACE = "https://fonts.gstatic.com/s/fraunces/v31/abc.woff2";
/** A font sheet as Google answers it: a face whose file stands at another site. */
const SHEET_TEXT = `@font-face { font-family: 'Fraunces'; font-weight: 400 700; src: url(${FACE}) format('woff2'); }`;
const WOFF2 = "data:font/woff2;base64,d09GMg==";

/** The reading passed in: the sheet and its font answer, nothing else does. */
const reader: OutsideReader = {
  text: async (url) => (url === SHEET ? SHEET_TEXT : null),
  data: async (url) => (url === FACE ? WOFF2 : null),
};

const PAGE = `<!doctype html>
<html>
<head>
<style>@import url("${SHEET}");</style>
<style type="text/tailwindcss">@import "tailwindcss";
h1 { font-family: Fraunces, serif; }</style>
</head>
<body><h1>Ida's breakfast</h1></body>
</html>`;

// witness: packages/shared/src/design/io/outside.ts |       const text = depth < 3 ? await textOf(url) : null; →       const text: string | null = null;
it("DIO-OUTSIDEFONTS: A page whose theme imports a font sheet from another site goes out with that font as a file of its own and no outside address; a sheet that cannot be read is named and taken away", async () => {
  const brought = await bringOutsideIn(PAGE, reader);
  expect(brought.missing).toEqual([]);
  const folder = siteFiles({
    name: "Ida's breakfast",
    screens: [
      {
        file: "home.html",
        title: "Home",
        page: brought.page,
        place: { x: 0, y: 0, width: 1440, height: 900 },
        rules: null,
        picture: null,
      },
    ],
    tailwind: new Uint8Array(),
    viewer: { script: new Uint8Array(), style: new Uint8Array() },
    design: { files: new Map(), assets: new Map(), library: null },
  });
  const home = new TextDecoder().decode(folder.get("home.html"));
  expect(home).not.toMatch(/https?:\/\//u);
  expect(home).toContain(`src: url("assets/font-1.woff2") format('woff2')`);
  expect([...folder.get("assets/font-1.woff2")!]).toEqual([119, 79, 70, 50]);

  const unread = await bringOutsideIn(PAGE, { text: async () => null, data: async () => null });
  expect(unread.missing).toEqual(["Fraunces"]);
  expect(unread.page).not.toContain("googleapis");
});
