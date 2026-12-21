import { expect, it } from "vite-plus/test";

import { originMountStep } from "./originAsk.logic";

const app = {
  appId: 7,
  name: "Mate",
  slug: "mate",
  owner: "krls2020",
  ownerType: "User",
  botLogin: "mate[bot]",
  setUpBy: "u-dana",
  setUpAt: "2026-11-01T08:00:00.000Z",
  public: true,
  installUrl: "https://github.com/apps/mate/installations/new",
  appUrl: "https://github.com/apps/mate",
  installTrip: true,
  unanswered: 0,
} as const;

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |           branch: reach.repository.defaultBranch, →           branch: "main",
it("OASK-MOUNT-BRANCH: Before a GitHub repository is connected, the connect sheet's ready step carries the branch GitHub names as the repository's default, so the sheet names trunk for a trunk repository; breaks: the sheet tells a person whose default branch is trunk that Mate follows main (repo-intake F73)", () => {
  const step = originMountStep({
    ask: { url: "https://github.com/krls2020/ri-trunk", repo: "app" },
    apps: {
      kind: "ready",
      apps: [app],
      installations: [
        {
          installationId: 1,
          appId: 7,
          account: "krls2020",
          accountType: "User",
          standing: "accepted",
          addedBy: "u-dana",
          manageUrl: "https://github.com/settings/installations/1",
          createsRepositories: false,
          repositories: [
            {
              id: 1,
              fullName: "krls2020/ri-trunk",
              private: true,
              defaultBranch: "trunk",
              usedBy: null,
            },
          ],
        },
      ],
    } as never,
    repos: [{ name: "app" }] as never,
    mountable: true,
    viewerId: "u-dana",
    admin: true,
    organization: undefined,
  });
  expect(step).toEqual({
    kind: "ready",
    name: "Mate",
    appId: 7,
    repository: "krls2020/ri-trunk",
    branch: "trunk",
    words: null,
    press: null,
  });
});
