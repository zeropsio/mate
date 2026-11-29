import type { HqChange } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { navigationStandingLiteral, standingLiterals as L } from "./standingLiterals.ts";
import { yourAppHas } from "./yourAppHas.ts";

const older = {
  number: L.previewVersion.version,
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
  ...navigationStandingLiteral(L.previewVersion.number, latest.title, L.newerWorkReader),
  acceptedVersion: latest,
};
const history: HqChange = {
  ...L.newerWorkReader,
  appId: "app",
  repo: change.repo,
  number: change.number,
  mateProjectId: change.mateProjectId,
  title: latest.title,
  body: "",
  state: "open",
  head: latest.head,
  mergedSha: null,
  landedHead: null,
  openedAt: older.acceptedAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: latest.acceptedAt,
  mergeability: "unknown",
  behind: false,
  comments: 0,
  versions: [latest, older],
};

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | candidate.number === preview.version → candidate.number !== preview.version
it("ZV243: Your app shows the Accepted version HQ reports on that Preview part, with details for that exact version when held; breaks: a partial deploy labels a part with a newer version it never ran.", () => {
  const input = {
    mateProjectId: change.mateProjectId,
    part: L.previewVersion.part,
    changes: [change],
    history: [history],
  };
  const preview = [{ ...L.previewVersion, part: "api", version: latest.number }, L.previewVersion];
  expect(yourAppHas({ ...input, preview })).toMatchObject({
    phraseKey: "preview-version",
    version: older.number,
    title: older.title,
    at: older.acceptedAt,
  });
  expect(yourAppHas({ ...input, preview, part: "api" })).toMatchObject({
    phraseKey: "preview-version",
    version: latest.number,
    title: latest.title,
    at: latest.acceptedAt,
  });
  expect(
    yourAppHas({
      ...input,
      preview,
      history: [
        { ...history, repo: "elsewhere" },
        { ...history, number: 8 },
        { ...history, mateProjectId: "other-mate" },
      ],
    }),
  ).toMatchObject({ phraseKey: "preview-version", version: older.number });
  for (const current of [
    undefined,
    [],
    [L.previewBirth],
    [L.previewUnknown],
    [L.previewUnpassed],
    [L.previewWork],
  ]) {
    expect(yourAppHas({ ...input, preview: current })).toBeUndefined();
  }
});
