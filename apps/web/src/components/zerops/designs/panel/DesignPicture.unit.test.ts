import type { DesignText } from "@t3tools/shared/design/model";
import { expect, it } from "vite-plus/test";

import { cardSheetsOf } from "./DesignPicture";

const text = (file: string, body: string): readonly [string, DesignText] => [
  file,
  { file, revision: file, text: body },
];
const page = (title: string) =>
  `<!doctype html><title>${title}</title><meta name="viewport" content="width=1440, height=900" /><body><main><h1>${title}</h1><p>Sign the book.</p></main></body>`;
const shape = (title: string) =>
  `<!doctype html><title>${title}</title><meta name="viewport" content="width=120, height=80" /><body><div class="absolute left-0 top-0 h-[80px] w-[120px] bg-brand" data-name="${title}"></div></body>`;

// witness: apps/web/src/components/zerops/designs/panel/DesignPicture.tsx | return text !== undefined && looseThingOf(readScreen(text), theme) === null; → return text !== undefined;
it("DP-PAGESONLY: A design's card counts and draws its pages only, never a shape lying loose on the canvas beside them; breaks: Guestbook's card says 4 pages and draws two blank tiles for a rectangle and an ellipse", () => {
  const card = cardSheetsOf(
    new Map([
      text("home.html", page("Home")),
      text("sign.html", page("Sign")),
      text("rectangle--x7f3.html", shape("Rectangle")),
      text("ellipse--x7f3.html", shape("Ellipse")),
    ]),
  );
  expect(card.pages).toBe(2);
  expect(card.sheets.map((sheet) => sheet.file).toSorted()).toEqual(["home.html", "sign.html"]);
});
