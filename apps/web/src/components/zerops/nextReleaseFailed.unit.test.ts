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

// witness: apps/web/src/components/settingsNext/places/PlaceRuns.tsx | release.keyless ? undefined : release.reason → release.reason
it("MN-NEXT-KEY: On Production's page the next release leaves the refused key to the sentence above it, which mends it, and keeps every other reason; breaks: the page sends its reader to the page they are on", async () => {
  const said = async (keyless: true | undefined) => {
    const release = {
      offered: false,
      releasing: false,
      failed: undefined,
      tag: "v0.1.5",
      reason: "Renew the key on Production's page.",
      keyless,
      onReview: () => undefined,
    };
    let drawn: ReactTestRenderer | undefined;
    await act(async () => {
      drawn = create(createElement(NextReleaseRow, { release, ready, count: 2, faces: [] }));
    });
    return JSON.stringify(drawn!.toJSON()).includes(release.reason);
  };
  expect([await said(true), await said(undefined)]).toEqual([false, true]);
});

// witness: apps/web/src/components/zerops/system/NextRelease.logic.ts | return release.keyless === true && release.failed !== undefined; → return false;
it("MN-NEXT-FAILED-KEY: Where Production's deploy key is refused too, the next release still says the last one did not go live and leads to why, on the project's page and on Production's; breaks: a refused key hides that the last release failed", async () => {
  const release = {
    offered: false,
    releasing: false,
    failed: "v0.1.4",
    tag: "v0.1.5",
    carries: 2,
    reason: "Renew the key on Production's page.",
    keyless: true as const,
    onReview: () => undefined,
  };
  expect(nextReleaseView({ release, ready })).toMatchObject({ kind: "failed", tag: "v0.1.4" });
  // Any other refusal offers nothing, as before.
  expect(nextReleaseView({ release: { ...release, keyless: undefined }, ready }).kind).toBe("none");
  let drawn: ReactTestRenderer | undefined;
  await act(async () => {
    drawn = create(createElement(NextReleaseRow, { release, ready, count: 2, faces: [] }));
  });
  expect(JSON.stringify(drawn!.toJSON())).toContain("See why");
});

// witness: apps/web/src/components/zerops/system/NextRelease.logic.ts | if (release.failed !== undefined && release.missed !== undefined) → if (false)
it("MN-NEXT-GIT: The next release of a Git production says of the last one only whether it was pushed; breaks: the page says a release didn't go live, which Mate cannot know of a repository", () => {
  const said = (missed: "none" | "part" | "unknown") =>
    nextReleaseView({
      release: { offered: true, releasing: false, carries: 2, failed: "v0.1.4", missed },
      ready,
    });
  expect([said("none"), said("part"), said("unknown")]).toMatchObject([
    { pill: "v0.1.4 wasn't pushed", facts: [] },
    { pill: "v0.1.4 was only partly pushed", facts: [] },
    { pill: "The push of v0.1.4 isn't confirmed", facts: [] },
  ]);
});
