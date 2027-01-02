import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import type { PlaceRunsOlder } from "~/zerops/useOlderReleases";

import { PlaceRuns } from "./PlaceRuns";

// witness: apps/web/src/components/settingsNext/places/PlaceRuns.tsx | const older = runs?.kind === "rows" && (all || earlier === 0) ? runs.older : undefined; → const older = undefined;
it("SNL-RUNSOLDER: A Production's whole list ends with the press for its older releases, which waits while they are read and says so with Try again where the read failed, and a folded list shows its own earlier ones first; breaks: Show all releases ends at the tenth with no way on", () => {
  const drawn = (older: PlaceRunsOlder | undefined, count = 2) =>
    renderToStaticMarkup(
      createElement(PlaceRuns, {
        title: "Releases",
        help: createElement("i"),
        top: [],
        runs: {
          kind: "rows",
          rows: Array.from({ length: count }, (_, at) => createElement("p", { key: at }, "row")),
          older,
        },
      }),
    );
  const none = () => undefined;
  expect(drawn({ kind: "more", onShow: none })).toContain("Show older");
  expect(drawn({ kind: "reading" })).toContain('aria-busy="true"');
  expect(drawn({ kind: "failed", onAgain: none })).toMatch(/load older releases.*Try again/su);
  expect(drawn(undefined)).not.toContain("Show older");
  const folded = drawn({ kind: "more", onShow: none }, 10);
  expect(folded).toContain("earlier");
  expect(folded).not.toContain("Show older");
});
