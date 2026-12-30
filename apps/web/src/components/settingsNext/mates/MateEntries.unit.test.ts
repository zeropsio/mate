import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { stateElement } from "~/design/mount";
import entries from "~/design/mate-entries.flow";
import project from "~/design/project-mate.flow";

// witness: apps/web/src/components/settingsNext/mates/MateEntries.tsx | feed.latest → feed.lines
it("SNM-ENTRIES-PAGE: The owner's Mate page links its newest three visits and attempts to the full history, which a colleague cannot see.", () => {
  const owner = renderToStaticMarkup(stateElement(project, "kanboard-mate-tam"));
  expect(owner).toContain("sub=entries");
  expect(owner).toContain("Open in Platform");
  expect(owner).not.toContain("Nobody watched");
  expect(renderToStaticMarkup(stateElement(project, "xyz-reader-mate-toby"))).not.toContain(
    "sub=entries",
  );
  expect(owner).not.toContain("Zerops doesn&#x27;t tell us");
  const page = renderToStaticMarkup(stateElement(entries, "older"));
  expect(page).toContain("Zerops doesn&#x27;t tell us");
  expect(page).toContain("Nobody watched");
  expect(page).toContain("Show older");
  expect(renderToStaticMarkup(stateElement(entries, "colleague"))).toContain("Only this Mate");
  expect(renderToStaticMarkup(stateElement(entries, "failed"))).not.toContain("Nobody came in");
});
