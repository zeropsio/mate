import { changeWorkKey } from "@t3tools/shared/hqWork";
import { expect, it } from "vite-plus/test";

import { placeVersion } from "../data/projections/place/placeVersion.ts";

const running = (sha: string) =>
  ({
    served: { name: undefined, commit: sha, sha, taggedBy: undefined, label: sha },
  }) as const;

// witness: packages/client-runtime/src/data/projections/place/placeVersion.ts | : merged.find((entry) => shasOf(entry).some((each) => sameCommit(commit, each))); → : merged.at(0);
it("ZV406: Stage names the merge it is serving even after a newer merge", () => {
  const deployed = {
    repos: [{ repo: "web", mergedSha: "a".repeat(40) }],
    number: 4,
    mergedAt: "2026-11-28T07:15:00Z",
    work: {
      key: changeWorkKey(4),
      title: "Show notes by tag",
      state: "merged" as const,
      stands: null,
    },
  };
  const next = {
    ...deployed,
    number: 5,
    repos: [{ repo: "web", mergedSha: "b".repeat(40) }],
    mergedAt: "2026-11-28T07:20:00Z",
    work: {
      key: changeWorkKey(5),
      title: "Filter results",
      state: "merged" as const,
      stands: null,
    },
  };
  const merged = [next, deployed];
  expect(placeVersion(running("aaaaaaa"), { role: "stage", merged })).toEqual({
    role: "stage",
    label: "aaaaaaa",
    sha: "aaaaaaa",
    key: "aaaaaaa",
    title: "Show notes by tag",
    at: deployed.mergedAt,
  });
  expect(placeVersion(running("ccccccc"), { role: "stage", merged })).toEqual({
    role: "stage",
    label: "ccccccc",
    sha: "ccccccc",
    key: "ccccccc",
  });
});
