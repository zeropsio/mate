import { expect, it } from "vite-plus/test";

import { pooledDraftRead, previewStageRead } from "./__fixtures__/addressFacts.ts";
import { changeRepoLiteral, sitesDraftLiterals } from "./standingLiterals.ts";
import { draftAtAddress } from "./mateAddresses.ts";

const { value: lease } = pooledDraftRead;
const repository = {
  ...sitesDraftLiterals.repo,
  name: previewStageRead.placement.repo,
  url: lease.repo!,
};
const leasedChange = {
  ...sitesDraftLiterals.change,
  repos: [changeRepoLiteral(repository.name, null)],
  branch: lease.branch,
};
const leasedAddress = {
  drafts: [leasedChange],
  service: lease.alias,
  pooled: true,
  lease,
  repositories: [repository],
  copies: undefined,
};

// witness: packages/client-runtime/src/zerops/mateAddresses.ts | leaseMayBeOf(lease.repo, changeRepo) → true
it("ZV200: A leased Draft address names only the change in its repository or its matching mirrored remote", () => {
  const otherRepo = repository.url.replace(/\/[^/]+$/u, "/other.git");
  expect(draftAtAddress(leasedAddress)).toBe(leasedChange);
  expect(
    draftAtAddress({ ...leasedAddress, lease: { ...lease, repo: otherRepo } }),
  ).toBeUndefined();
  expect(
    draftAtAddress({ ...leasedAddress, lease: { ...lease, repo: undefined } }),
  ).toBeUndefined();

  const remote = "https://git.example/app/web.git";
  expect(
    draftAtAddress({
      ...leasedAddress,
      lease: { ...lease, repo: remote },
      repositories: [{ ...repository, follows: remote }],
    }),
  ).toBe(leasedChange);
});

// witness: packages/client-runtime/src/zerops/mateAddresses.ts | lease.branch !== branch || → lease.unverified === true || lease.branch !== branch ||
it("ZV212: A leased Draft address keeps the identity of its held, parked or unmounted checkout while verification is pending", () => {
  for (const state of ["held", "parked", "unmounted"] as const) {
    const checkout = { ...lease, state, unverified: true };
    expect(draftAtAddress({ ...leasedAddress, lease: checkout })).toBe(leasedChange);
  }
  expect(draftAtAddress({ ...leasedAddress, lease: { ...lease, state: "lost" } })).toBeUndefined();
  expect(
    draftAtAddress({ ...leasedAddress, lease: { ...lease, acquiredAt: undefined } }),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateAddresses.ts | lease.branch !== branch || → false ||
it("ZV407: A leased Draft address names only the change on its checked-out branch", () => {
  const other = { ...leasedChange, branch: "other-branch", number: 31 };
  const draft = draftAtAddress({
    ...leasedAddress,
    drafts: [other, leasedChange],
  });
  expect(draft).toBe(leasedChange);
});
