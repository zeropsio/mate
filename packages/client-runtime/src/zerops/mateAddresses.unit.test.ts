import { expect, it } from "vite-plus/test";

import { pooledDraftRead, previewStageRead } from "./__fixtures__/addressFacts.ts";
import { sitesDraftLiterals } from "./standingLiterals.ts";
import { draftAtAddress, stageAddressVersion } from "./mateAddresses.ts";

// witness: packages/client-runtime/src/zerops/mateAddresses.ts | return changes.find((change) => sameCommit(sha, shaOf(change))); → return changes.at(0);
it("ZV406: Stage names the merge it is serving even after a newer merge", () => {
  const deployed = {
    repo: "web",
    title: "Show notes by tag",
    mergedSha: "a".repeat(40),
    mergedAt: "2026-11-28T07:15:00Z",
  };
  const next = {
    ...deployed,
    title: "Filter results",
    mergedSha: "b".repeat(40),
    mergedAt: "2026-11-28T07:20:00Z",
  };
  expect(stageAddressVersion("aaaaaaa", [next, deployed])).toEqual({
    role: "stage",
    title: deployed.title,
    at: deployed.mergedAt,
  });
  expect(stageAddressVersion("ccccccc", [next, deployed])).toEqual({ role: "stage" });
});

// witness: packages/client-runtime/src/zerops/mateAddresses.ts | branch: change.branch, → branch: lease?.branch ?? change.branch,
it("ZV407: A leased Draft address names only the change on its checked-out branch", () => {
  const { value: lease } = pooledDraftRead;
  const repo = {
    ...sitesDraftLiterals.repo,
    name: previewStageRead.placement.repo,
    url: lease.repo!,
  };
  const change = { ...sitesDraftLiterals.change, repo: repo.name, branch: lease.branch };
  const draft = draftAtAddress({
    drafts: [{ ...change, branch: "other-branch", number: 31 }, change],
    service: lease.alias,
    pooled: true,
    lease,
    repositories: [repo],
    copies: undefined,
  });
  expect(draft?.number).toBe(change.number);
});
