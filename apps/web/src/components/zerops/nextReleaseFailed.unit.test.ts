import { failedProductionRelease } from "@t3tools/client-runtime/zerops/work/placeLine";
import { createElement, Fragment, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";

import { NextReleaseRow } from "../settingsNext/places/PlaceRuns.tsx";
import { NextRelease } from "./system/NextRelease.tsx";
import { nextReleaseView } from "./system/NextRelease.logic.ts";

const ready = {
  count: 3,
  changeCount: 2,
  atLeast: false,
  stage: "Stage",
  from: "v0.1.3",
};

// The flow's own reading of the releases says v0.1.4 failed to deploy.
const flowSaysFailed = failedProductionRelease({
  kind: "deploy-failed",
  tag: "v0.1.4",
  at: "2026-12-08T10:00:00Z",
  error: "storefront: build failed",
  services: ["storefront"],
});
const flowSaysLanded = {
  tag: "v0.1.4",
  outcome: { kind: "released" as const, at: "2026-12-08T10:00:00Z" },
};

const kindOf = (failed: string | undefined, standing: typeof flowSaysFailed) =>
  nextReleaseView({
    release: { offered: true, releasing: false, carries: 2, failed, standing },
    ready,
  }).kind;

// witness: apps/web/src/components/zerops/system/NextRelease.logic.ts | if (release.failed !== undefined) { → if (release.failed !== undefined || productionStanding(release.standing ?? {}).kind === "failed") {
it("MN546: Production's next release says it didn't go live only where HQ says the last release ended without landing, as the menu's chip reads it; breaks: the place page's Next release says didn't go live, with See why, beside a menu and Overview that say nothing failed, or says ready to release where HQ says the last one failed", () => {
  expect([
    kindOf(undefined, flowSaysFailed),
    kindOf("v0.1.4", flowSaysFailed),
    kindOf("v0.1.4", flowSaysLanded),
  ]).toEqual(["ready", "failed", "failed"]);
});

// witness: apps/web/src/components/settingsNext/places/PlaceRuns.tsx | view.kind === "failed" ? view.tag : undefined → undefined
it("MN-SEE-WHY: See why opens the failed release's own sheet, which says the cause and offers Run again, from Production's page as from the project's; breaks: See why opens the next version's slide with no cause", async () => {
  const opened = async (
    card: (release: Parameters<typeof NextReleaseRow>[0]["release"]) => ReactNode,
  ) => {
    const reviewed: (string | undefined)[] = [];
    const onReview = (_from: unknown, tag?: string) => void reviewed.push(tag);
    const release = {
      offered: true,
      releasing: false,
      failed: "v0.1.4",
      tag: "v0.1.5",
      carries: 2,
      reason: undefined,
      onReview,
    };
    let drawn: ReactTestRenderer | undefined;
    await act(async () => {
      drawn = create(createElement(Fragment, null, card(release)));
    });
    const press = drawn!.root.findByProps({ "data-zerops-primary-action": "Review release" });
    await act(async () => press.props.onClick({ currentTarget: undefined }));
    return reviewed;
  };
  expect([
    await opened((release) =>
      createElement(NextReleaseRow, { release, ready, count: 2, faces: [] }),
    ),
    await opened((release) => createElement(NextRelease, { release, ready })),
  ]).toEqual([["v0.1.4"], ["v0.1.4"]]);
});
