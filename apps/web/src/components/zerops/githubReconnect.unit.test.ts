import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { repositoryLinesOf } from "@t3tools/client-runtime/data/repositoryLines";
import { repoRelationship } from "@t3tools/client-runtime/zerops/repoState";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import {
  connectProgress,
  heldOutOfReach,
  openingAccount,
  pickerAccounts,
  pickerRepositories,
} from "./github/githubConnect.logic";
import { GithubConnectPickerView } from "./github/GithubConnectPicker";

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
    relationship: repoRelationship({ remote: null }),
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

const base = archived(undefined);
const remote = { ...base.remote!, repositoryId: "1", invalidSince: null, githubState: "present" };
const imported = { ...base, remote: null, follows: remote.url };
const connected = { ...imported, remote };

function picker(entry: RepoListEntry | undefined, inUse = false) {
  const installed = installation(app.owner, [base.name, "shop"]);
  const repositories = installed.repositories.map((repo) => ({
    ...repo,
    usedBy:
      inUse && repo.fullName === `${app.owner}/shop`
        ? { application: "p", repo: base.name, githubAppId: app.appId }
        : null,
  }));
  return renderToStaticMarkup(
    createElement(GithubConnectPickerView, {
      apps: { kind: "ready", apps: [app], installations: [{ ...installed, repositories }] },
      entry,
      project: "p",
      projectName: "p",
      repo: entry?.name ?? base.name,
      line: undefined,
      rules: undefined,
      usedApps: [],
      viewerId: app.setUpBy,
      admin: true,
      orgName: undefined,
      nameOf: () => undefined,
      projectNameOf: () => undefined,
      authority: null,
      fresh: new Set<string>(),
      returned: null,
      press: { kind: "none" },
      installing: { kind: "idle" },
      density: "compact",
      actions: {
        connectViaApp: async () => null,
        install: async () => false,
        again: () => {},
        checking: false,
        leaving: () => {},
        dismiss: () => {},
      },
    }),
  );
}

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | connected === key || → mine || key === held ||
it("MN-IMPORTSOURCE: Connect suggests the source of a one-time import and marks it connected only while HQ records the remote", () => {
  const first = picker(imported);
  expect(first).toContain("Connect shop");
  expect(first).not.toContain("connected now");
  expect(picker(connected)).toContain("connected now");
  expect(picker(undefined, true)).toContain("connected now");
  expect(picker(imported, true)).not.toContain("connected now");
});

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | (mine && (relationship.kind === "connected" || relationship.kind === "unknown")) → (mine && relationship.kind === "unknown")
it("MN-RENAMEDREPO: Reconnect marks a repository renamed on GitHub as connected now, since HQ knows it by its id; breaks: the picker says Mate cannot reach the old name and marks nothing", () => {
  const renamed = { ...connected, remote: { ...remote, url: "https://github.com/tea-co/old.git" } };
  expect(picker(renamed, true)).toContain("connected now");
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | row.suggested && row.nameMatches && !row.current → row.suggested && !row.current
it("MN-IMPORTNAME: Connect shows a name match only when the suggested source shares the code repository's name", () => {
  expect(picker(imported)).not.toContain("name matches");
  expect(picker({ ...imported, name: "shop" })).toContain("name matches");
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
