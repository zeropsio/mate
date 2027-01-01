import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import type { PlaceServiceRow } from "~/components/zerops/place/place.logic";

import { PlaceServiceWork } from "./PlaceServiceWork";

// witness: apps/web/src/components/settingsNext/places/PlaceServiceWork.tsx | [drift?.line, job?.line, reason] → [drift?.line ?? job?.line, drift === undefined ? reason : undefined]
it("SNL-DRIFT-FAILED: A service changed by hand whose redeploy failed says both, keeps the failed deploy's log and its Deploy again; breaks: the press fails and its row stands as if nobody pressed it", () => {
  const redeploy = { service: "app", sha: "a".repeat(40), after: "2" };
  const row = {
    hostname: "app",
    code: {
      drift: { line: "app runs another version", redeploy },
      job: { state: "failed", line: "aaaaaaa failed 1 min ago", reason: "npm ci failed" },
      deployLog: { jobId: "2" },
    },
  } as unknown as PlaceServiceRow;
  const html = renderToStaticMarkup(
    createElement(PlaceServiceWork, {
      absentVerb: () => null,
      answered: new Map(),
      byRelease: false,
      deployAgain: { running: () => false, onDeployAgain: () => undefined },
      projectId: "project",
      rows: [row],
      said: undefined,
      slots: [],
    }),
  );
  expect(html).toContain("app runs another version · aaaaaaa failed 1 min ago · npm ci failed");
  expect(html).toContain("Deploy aaaaaaa again");
});
