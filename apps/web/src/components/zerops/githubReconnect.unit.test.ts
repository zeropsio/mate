import { expect, it } from "vite-plus/test";

import { repositoryLinesOf } from "@t3tools/client-runtime/data/repositoryLines";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import {
  connectProgress,
  heldOutOfReach,
  openingAccount,
  pickerAccounts,
  pickerRepositories,
} from "./github/githubConnect.logic";

const app = {
  appId: 7,
  name: "Mate",
  slug: "mate",
  owner: "tea-co",
  ownerType: "Organization",
  botLogin: "mate[bot]",
  setUpBy: "u-dana",
  setUpAt: "2026-11-01T08:00:00.000Z",
  public: true,
  installUrl: "https://github.com/apps/mate/installations/new",
  appUrl: "https://github.com/apps/mate",
  installTrip: true,
  unanswered: 0,
} as const;

const installation = (account: string, repositories: ReadonlyArray<string>) =>
  ({
    installationId: account.length,
    appId: 7,
    account,
    accountType: "Organization",
    standing: "accepted",
    addedBy: "u-dana",
    manageUrl: `https://github.com/organizations/${account}/settings/installations/1`,
    createsRepositories: false,
    repositories: repositories.map((name, id) => ({
      id,
      fullName: `${account}/${name}`,
      private: true,
      defaultBranch: "main",
      usedBy: null,
      archived: false,
    })),
  }) as const;

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts |   if (reached) return null; →   if (!reached) return null;
it("MN-REACHAGAIN: Reconnecting a repository whose account no longer gives Mate's app access to it opens on that account and says the repository first, with where to give access again; one an account still reaches is listed as ever; breaks: Reconnect GitHub opens a picker that never mentions the repository that was connected", () => {
  const accounts = pickerAccounts(
    {
      kind: "ready",
      apps: [app],
      installations: [installation("bakery", ["site"]), installation("tea-co", ["tea-shop"])],
    },
    "u-dana",
    [],
  );
  const lost = "tea-co/shop";
  expect({
    opens: openingAccount(accounts, { repo: "appdev", held: lost, fresh: new Set() }),
    says: heldOutOfReach(accounts, lost)?.account?.installation.manageUrl ?? null,
    reached: heldOutOfReach(accounts, "tea-co/tea-shop"),
  }).toEqual({
    opens: "tea-co",
    says: "https://github.com/organizations/tea-co/settings/installations/1",
    reached: null,
  });
});

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | const inactive = repository.archived → const inactive = !repository.archived
it("MN-ARCHIVEDINACTIVE: A repository archived on GitHub is listed inactive with its reason, last, and never suggested, even named like the code; breaks: the picker suggests or lets the person press a repository HQ will refuse to connect", () => {
  const repository = (name: string, archived: boolean) => ({
    id: name.length,
    fullName: `tea-co/${name}`,
    private: true,
    defaultBranch: "main",
    usedBy: null,
    archived,
  });
  const [account] = pickerAccounts(
    {
      kind: "ready",
      apps: [app],
      installations: [
        {
          ...installation("tea-co", []),
          repositories: [repository("appdev", true), repository("shop", false)],
        },
      ],
    },
    "u-dana",
    [],
  );
  const rows = pickerRepositories({
    account: account!,
    project: "tea",
    repo: "appdev",
    held: null,
    fresh: new Set(),
    projectNameOf: () => undefined,
  });
  expect(rows.map((row) => [row.repository.fullName, row.inactive, row.suggested])).toEqual([
    ["tea-co/shop", null, false],
    ["tea-co/appdev", "Archived on GitHub", false],
  ]);
});

const archived = (mirror: RepoListEntry["mirror"]): RepoListEntry => ({
  role: "project",
  name: "appdev",
  mainHead: null,
  main: { branch: "main", head: null, movedAt: null, movedBy: null },
  updatedAt: "2026-12-01T08:00:00.000Z",
  remote: {
    url: "https://github.com/tea-co/shop.git",
    repositoryId: "7",
    keptAt: "2026-12-01T08:00:00.000Z",
    keptBy: "Dana",
    expiresAt: null,
    invalidSince: "2026-12-01T08:00:00.000Z",
    via: "app",
    githubAppId: 7,
    githubState: "archived",
  },
  ...(mirror === undefined ? {} : { mirror }),
});

const progressOf = (entry: RepoListEntry) =>
  connectProgress({
    answered: true,
    entry,
    line: repositoryLinesOf([{ ...entry, github: null }], {
      now: 0,
      apps: null,
      orgName: "Tea Co",
      offered: true,
    }).lines[0],
    syncedAt: entry.mirror == null ? undefined : entry.mirror.syncedAt,
    rules: { kind: "read", governance: "no_ruleset" },
  });

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts |   if (input.line.tone !== undefined) →   if (input.line.tone === "warning")
it("MN-CONNECTARCHIVED: Connecting a repository archived on GitHub ends stopped, as its row says, never pushing main or in sync; breaks: the connect picker says In sync, or Pushing main forever, for a repository HQ will never push to", () => {
  expect([
    progressOf(archived(undefined)),
    progressOf(archived({ syncedAt: null, divergedSince: null })),
  ]).toEqual(["stopped", "stopped"]);
});
