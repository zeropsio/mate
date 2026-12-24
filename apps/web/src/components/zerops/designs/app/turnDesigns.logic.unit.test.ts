import { expect, it } from "vite-plus/test";

import { laySheets, sheetsGuessed, turnDesignRows, type DesignSheet } from "./turnDesigns.logic";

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
