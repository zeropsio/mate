import type { HqChange } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { navigationStandingLiteral, standingLiterals as L } from "./standingLiterals.ts";
import { yourAppHas } from "./yourAppHas.ts";

const older = {
  number: 3,
  title: "Colours",
  head: "a".repeat(40),
  acceptedAt: "2026-01-15T08:15:00Z",
};
const latest = {
  number: 4,
  title: "Layout",
  head: "b".repeat(40),
  acceptedAt: "2026-01-15T09:00:00Z",
};
const change = {
  ...navigationStandingLiteral(7, latest.title, L.newerWorkReader),
  acceptedVersion: latest,
};
const history: HqChange = {
  ...L.newerWorkReader,
  appId: "app",
  repo: change.repo,
  number: change.number,
  mateProjectId: change.mateProjectId,
  title: older.title,
  body: "",
  state: "open",
  head: older.head,
  mergedSha: null,
  landedHead: null,
  openedAt: older.acceptedAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: older.acceptedAt,
  mergeability: "unknown",
  behind: false,
  comments: 0,
  acceptedVersion: {
    ...older,
    text: "",
    main: null,
    builtTree: null,
    body: "",
    buildId: "b-3",
    latestBuildId: "b-3",
    snapshot: null,
    headRef: "refs/changes/7/versions/3/head",
    builtRef: "refs/changes/7/versions/3/built",
  },
  versions: [older],
};

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | record.mateProjectId === input.mateProjectId; → true;
it("ZV588: A change's preview names the change's latest Accepted version, from its listed record before its detail, and nothing of another Mate's change of the same number; breaks: a preview's address names a version it does not run, or another Mate's change", () => {
  const input = {
    runs: undefined,
    mateProjectId: change.mateProjectId,
    change: { repo: change.repo, number: change.number },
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
