import type { HqChange } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  changeRepoLiteral,
  navigationStandingLiteral,
  standingLiterals as L,
} from "./standingLiterals.ts";
import { draftVersionParts } from "./draftAddress.ts";
import { COPY_WORDS } from "./phaseWords.ts";
import { yourAppHas } from "./yourAppHas.ts";

const older = {
  number: 3,
  title: "Colours",
  heads: { web: "a".repeat(40) },
  acceptedAt: "2026-01-15T08:15:00Z",
};
const latest = {
  number: 4,
  title: "Layout",
  heads: { web: "b".repeat(40) },
  acceptedAt: "2026-01-15T09:00:00Z",
};
const change = {
  ...navigationStandingLiteral(7, latest.title, L.newerWorkReader),
  acceptedVersion: latest,
};
const history: HqChange = {
  ...L.newerWorkReader,
  appId: "app",
  repos: [changeRepoLiteral("web", older.heads.web)],
  number: change.number,
  mateProjectId: change.mateProjectId,
  title: older.title,
  body: "",
  state: "open",
  openedAt: older.acceptedAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: older.acceptedAt,
  comments: 0,
  acceptedVersion: {
    number: older.number,
    title: older.title,
    acceptedAt: older.acceptedAt,
    repos: [
      {
        repo: "web",
        head: older.heads.web,
        main: null,
        builtTree: null,
        headRef: "refs/changes/7/versions/3/head",
        builtRef: "refs/changes/7/versions/3/built",
      },
    ],
    text: "",
    body: "",
    buildId: "b-3",
    latestBuildId: "b-3",
    snapshot: null,
  },
  versions: [older],
};

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | record.mateProjectId === input.mateProjectId; → true;
it("ZV588: A change's preview names the change's latest Accepted version, from its listed record before its detail, and nothing of another Mate's change of the same number; breaks: a preview's address names a version it does not run, or another Mate's change", () => {
  const input = {
    runs: undefined,
    mateProjectId: change.mateProjectId,
    change: change.number,
  };
  expect(yourAppHas({ ...input, changes: [change], history: [history] })).toEqual({
    version: latest.number,
    title: latest.title,
    at: latest.acceptedAt,
  });
  expect(yourAppHas({ ...input, changes: undefined, history: [history] })).toEqual({
    version: older.number,
    title: older.title,
    at: older.acceptedAt,
  });
  expect(
    yourAppHas({
      ...input,
      changes: [{ ...change, mateProjectId: "other-mate" }],
      history: [{ ...history, mateProjectId: "other-mate" }],
    }),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | at: acceptedTime({ acceptedVersion: version, previewBuild: record.previewBuild }), → at: version.acceptedAt,
it("ZV-ACCEPTEDAT: A preview's Accepted version is dated by its Accept's press, the build that press made, as its card dates it, and by HQ's record once a later build replaced that one; breaks: the Mate's page reads accepted 6:25 for an Accept pressed at 6:23", () => {
  const input = { runs: undefined, mateProjectId: change.mateProjectId, change: change.number };
  const build = (version: number) => ({
    id: "b-4",
    number: change.number,
    repos: [{ repo: "web", head: latest.heads.web }],
    origin: "accept" as const,
    version,
    state: "passed" as const,
    at: "2026-01-15T08:58:30Z",
  });
  const at = (version: number) =>
    yourAppHas({ ...input, changes: [{ ...change, previewBuild: build(version) }], history: [] })
      ?.at;
  expect([at(latest.number), at(latest.number + 1)]).toEqual([
    "2026-01-15T08:58:30Z",
    latest.acceptedAt,
  ]);
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | ...(main === undefined ? {} : { main }), →
it("ZV-PREVIEW-ON-MAIN: The Browser's address menu says the main a Preview was built on and the Draft beside it in its card's words: before a repository's main moved, today's while a Draft copy stands beside it, and its Draft newer than the accepted version; breaks: the menu's Preview reads version 4 where its card reads version 4 on main as it was before api moved", () => {
  const input = { runs: undefined, mateProjectId: change.mateProjectId, change: change.number };
  const main = (record: typeof change) =>
    yourAppHas({ ...input, changes: [record], history: [] })?.main;
  const moved = navigationStandingLiteral(7, latest.title, L.mainMovedMerger);
  const open = { kind: "preview", state: "running", url: "https://draft.example", parts: [] };
  expect([
    main(change),
    main({ ...moved, acceptedVersion: latest }),
    main({ ...change, draftCopy: open } as unknown as typeof change),
    draftVersionParts({ title: "Layout", number: 7, newerThan: 4 }),
  ]).toEqual([
    undefined,
    COPY_WORDS.onMainBefore("api"),
    COPY_WORDS.onTodaysMain,
    ["Layout", "#7", COPY_WORDS.newerThan(4), "temporary"],
  ]);
});
