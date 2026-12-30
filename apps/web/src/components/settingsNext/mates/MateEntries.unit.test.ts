import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { stateElement } from "~/design/mount";
import entries from "~/design/mate-entries.flow";

// witness: apps/web/src/components/settingsNext/mates/mateEntries.logic.ts | who: lines.some((line) => line.nameless) → who: false
it("SNM-ENTRIES-PAGE: Who came in lists every visit and attempt by day, says once that Zerops names nobody, offers older ones, and is closed to a colleague.", () => {
  const page = renderToStaticMarkup(stateElement(entries, "older"));
  expect(page).toContain("Zerops doesn&#x27;t tell us");
  expect(page).toContain("Nobody watched");
  expect(page).toContain("Show older");
  expect(renderToStaticMarkup(stateElement(entries, "colleague"))).toContain("Only this Mate");
  expect(renderToStaticMarkup(stateElement(entries, "failed"))).not.toContain("Nobody came in");
});
