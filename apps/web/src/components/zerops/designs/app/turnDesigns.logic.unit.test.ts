import { expect, it } from "vite-plus/test";

import { laySheets, type DesignSheet } from "./turnDesigns.logic";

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
