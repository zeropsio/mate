import { expect, it } from "vite-plus/test";

import type { DesignText } from "@t3tools/shared/design/model";

import {
  laySheets,
  sheetsGuessed,
  sheetsOf,
  turnDesignRows,
  type DesignSheet,
  type TurnDesign,
} from "./turnDesigns.logic";
import { drawnUnnamed } from "./stepPages.logic";

const page = (title: string): DesignSheet => ({
  file: `${title}.html`,
  width: 1440,
  height: 960,
  cut: false,
  how: "added",
  title,
  pair: null,
});

// witness: apps/web/src/components/zerops/designs/app/turnDesigns.logic.ts | Math.max(Math.min(share, Math.max(NAME_LEAST, namedPx(sheet)), NAME_MOST), sheet.width * scale) → Math.max(NAME_LEAST, Math.min(NAME_MOST, namedPx(sheet)), sheet.width * scale)
it("DA-SHEET-NAMES: A narrow reply's new pages share its whole width however long their names are; breaks: three pages with ordinary names shrink to nothing over their names", () => {
  const { lines } = laySheets(["Farmers Market", "Bakery Poster", "Quiet Table"].map(page), 380);
  const widths = lines.flatMap((line) => line.sheets.map((sheet) => sheet.width));
  expect(widths).toHaveLength(3);
  expect(Math.min(...widths)).toBeGreaterThan(100);
});

const outcome = {
  wrote: [
    "/app/design/checkout/home.html",
    "/app/design/checkout/home-phone.html",
    "/app/design/checkout/gift.html",
  ],
  looked: [],
  drew: [{ design: "checkout", file: "gift.html", how: "removed" as const }],
};

// witness: apps/web/src/components/zerops/designs/app/turnDesigns.logic.ts | ahead: list.state === "reading" ? designsAhead(wrote, looked, drew) : [] → ahead: designsAhead(wrote, looked, drew)
it("DA-ROWS-AHEAD: A reply holds room for the pages its turn drew only while the Mate's list is read; breaks: a design deleted since, or a list that could not be read, keeps an empty room for ever", () => {
  const reading = turnDesignRows({ list: { state: "reading" }, ...outcome });
  expect(reading.designs).toEqual([]);
  expect(reading.ahead).toEqual([{ folder: "checkout", pages: ["home.html", "home-phone.html"] }]);
  expect(sheetsGuessed(reading.ahead[0]!.pages).map((sheet) => sheet.width)).toEqual([1440, 390]);
  const gone = turnDesignRows({
    list: { state: "known", designs: [{ path: "app/design/other", name: "Other" }] },
    ...outcome,
  });
  expect(gone).toEqual({ designs: [], ahead: [] });
  expect(turnDesignRows({ list: { state: "failed" }, ...outcome })).toEqual({
    designs: [],
    ahead: [],
  });
});

const screenText = (title: string) =>
  `<!doctype html><html><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`;

// witness: apps/web/src/components/zerops/designs/app/turnDesigns.logic.ts | (file) => told(design, file) && !stands(file), → (file) => !stands(file),
it("DA-GONE-TOLD: A reply says a page its turn drew is no longer there only where its Mate told what the work left of it and the design no longer holds it; a page a call names that the Mate has not seen yet, or saw made and gone again while it was written, is neither shown nor said gone; breaks: under a reply stands No longer there: Checkout phone while that page comes a moment later and stands", () => {
  const design: TurnDesign = {
    path: "app/design/tidewater",
    name: "Tidewater",
    screens: ["cart.html", "checkout-phone.html", "gift.html"],
    parts: [],
    theme: false,
    added: ["cart.html", "gift.html"],
    changed: [],
    removed: [],
  };
  const files = new Map<string, DesignText>([
    ["cart.html", { file: "cart.html", revision: "r1", text: screenText("Cart") }],
  ]);
  const sheets = sheetsOf(design, files);
  expect(sheets.sheets.map((sheet) => sheet.file)).toEqual(["cart.html"]);
  expect(sheets.gone).toEqual(["gift.html"]);
});

const shapeText = (title: string, look: string) =>
  `<!doctype html><title>${title}</title><meta name="viewport" content="width=120, height=80" /><body><div class="absolute left-0 top-0 h-[80px] w-[120px] ${look}" data-name="${title}"></div></body>`;

// witness: apps/web/src/components/zerops/designs/app/turnDesigns.logic.ts | return tree === undefined || looseThingOf(tree, theme) === null; → return true;
it("DA-LOOSE: A reply whose turn coloured a design's theme shows its pages, never a shape lying loose on the canvas beside them; breaks: under a red Guestbook stand small pictures named Ellipse and Rectangle", () => {
  const design: TurnDesign = {
    path: "app-designs/design/guestbook",
    name: "Guestbook",
    screens: [],
    parts: [],
    theme: true,
    added: [],
    changed: ["theme.css"],
    removed: [],
  };
  const files = new Map<string, DesignText>(
    [
      ["home.html", screenText("Home")],
      ["rectangle--x7f3.html", shapeText("Rectangle", "bg-brand")],
      ["ellipse--x7f3.html", shapeText("Ellipse", "rounded-[50%] bg-brand")],
    ].map(([file, text]) => [file!, { file: file!, revision: "r1", text: text! }]),
  );
  expect(sheetsOf(design, files).sheets.map((sheet) => sheet.file)).toEqual(["home.html"]);
});

// witness: apps/web/src/components/zerops/designs/app/stepPages.logic.ts | return drew.filter((drawn) => isDrawnFile(drawn.file) && !named.has(drawnLinePath(drawn))); → return drew.filter((drawn) => !named.has(drawnLinePath(drawn)));
it("DA-DRAWN: A working card's line of what its run drew names the pages, components and theme, never a picture or a font it brought into the design; breaks: the card reads Drew Guestbook banner svg and Libre franklin latin woff2", () => {
  expect(
    drawnUnnamed(
      [
        { design: "guestbook", file: "home.html", how: "changed" as const },
        { design: "guestbook", file: "assets/guestbook-banner.svg", how: "added" as const },
        { design: "guestbook", file: "assets/libre-franklin-latin.woff2", how: "added" as const },
      ],
      [],
    ).map((drawn) => drawn.file),
  ).toEqual(["home.html"]);
});
