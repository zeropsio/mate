import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import type { CodeStanding, GitRepositoryFacts } from "@t3tools/client-runtime/zerops";
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import { validateGitSearch } from "~/components/zerops/gitBrowser/gitSearch";
import type { GitSearch } from "~/components/zerops/gitBrowser/gitSearch";
import { changeOffers } from "~/zerops/useChangeOffers";
import { GitRepositoryRows } from "./GitProjectGroup";
import { GitRepoChanges } from "./gitBrowser/GitRepoChanges";
import {
  gitPageOverview,
  gitPageRepositories,
  gitPageState,
  repositoryWhere,
  type GitPageApp,
  type GitPageState,
} from "./ZeropsGitPage.logic";

const remote = (url: string): NonNullable<GitRepositoryFacts["remote"]> => ({
  url,
});
const updatedAt = "2026-11-20T00:00:00Z";

// witness: apps/web/src/components/zerops/ZeropsGitPage.logic.ts | if (address === undefined) return "Only in Mate"; → if (address === undefined || github === null) return "Only in Mate";
it("MN79: A repository's row says where its code also lives from its remote on any host, else what it was brought in from once, else that it is only in Mate; breaks: a repository on another host than GitHub reads as only in Mate, or one Mate keeps says it follows GitHub while a push there never arrives", () => {
  expect(repositoryWhere({ updatedAt, remote: remote("https://github.com/acme/app.git") })).toBe(
    "GitHub acme/app",
  );
  expect(repositoryWhere({ updatedAt, remote: remote("https://gitlab.com/team/app.git") })).toBe(
    "GitLab team/app",
  );
  expect(
    repositoryWhere({ updatedAt, remote: remote("https://git.example.com/team/app.git") }),
  ).toBe("git.example.com team/app");
  const facts = { updatedAt, remote: null, follows: "https://github.com/example/app.git" };
  const rows = createElement(GitRepositoryRows, {
    appId: "p",
    repositories: [{ name: "site", facts, coverage: "complete", open: false, changes: [] }],
  });
  expect(renderToStaticMarkup(rows)).toContain("From GitHub example/app");
  expect(repositoryWhere({ updatedAt })).toBe("Only in Mate");
  expect(repositoryWhere(undefined)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/gitBrowser/GitRepoChanges.tsx | const { connectedGithub } = repoRelationship(repository?.facts); → const { github: connectedGithub } = repoRelationship(repository?.facts);
it("MN-PULLSLINK: Changes links to pull requests only on the connected GitHub repository", () => {
  const follows = "https://github.com/example/source.git";
  const links = (url: string | null) => {
    const facts = { updatedAt, remote: url === null ? null : remote(url), follows };
    const page = createElement(GitRepoChanges, {
      appId: "p",
      project: "p",
      repo: "site",
      search: {},
      repository: { name: "site", facts, coverage: "complete", open: false, changes: [] },
    });
    return renderToStaticMarkup(page);
  };
  expect(links(null)).not.toContain("/pulls");
  expect(links("https://github.com/example/site.git")).toContain(
    "https://github.com/example/site/pulls",
  );
  expect(links("https://gitlab.com/example/site.git")).not.toContain("/pulls");
});

// witness: apps/web/src/components/zerops/ZeropsGitPage.logic.ts | else if (needle !== "") { → else if (needle !== "" && tab !== "all") {
it("MN175: Git's overview uses the tab and filter from its address and says when they leave no rows; breaks: opening Kept code from a saved address shows All projects, or a filter hides every row silently", () => {
  const repo = (name: string, open = false) => ({
    name,
    open,
    coverage: "complete" as const,
    changes: [],
  });
  const docs = { appId: "docs", name: "Docs", repositories: [repo("docs")] };
  const state: GitPageState = {
    kind: "read",
    apps: [
      { appId: "shop", name: "Shop", repositories: [repo("storefront", true), repo("tools")] },
      docs,
      { appId: "archive", name: "Archive", repositories: [repo("old-store"), repo("legacy")] },
    ],
    failure: null,
  };
  const standingOf = (appId: string): CodeStanding =>
    appId === "archive"
      ? { kind: "kept", holds: "code" }
      : { kind: "in-use", mate: true, leaving: false };
  const cases = [
    [{}, "all", ["docs", "storefront", "tools"], ["old-store", "legacy"], null],
    [{ tab: "open" }, "open", ["storefront"], [], null],
    [{ tab: "kept" }, "kept", [], ["old-store", "legacy"], null],
    [{ filter: "  STORE  " }, "all", ["storefront"], ["old-store"], null],
    [{ tab: "open", filter: "store" }, "open", ["storefront"], [], null],
    [{ tab: "kept", filter: "store" }, "kept", [], ["old-store"], null],
    [{ filter: "billing" }, "all", [], [], "filter"],
    [{ tab: "open", filter: "old-store" }, "open", [], [], "filter"],
    [{ tab: "kept", filter: "storefront" }, "kept", [], [], "filter"],
  ] as const;
  for (const [search, tab, projects, kept, empty] of cases) {
    const answer = gitPageOverview(state, validateGitSearch(search), standingOf, []);
    expect(answer.tab, JSON.stringify(search)).toBe(tab);
    expect(
      answer.shown.projects.flatMap(({ repositories }) => repositories.map(({ name }) => name)),
    ).toEqual(projects);
    expect(
      answer.shown.kept.flatMap(({ repositories }) => repositories.map(({ name }) => name)),
    ).toEqual(kept);
    expect(answer.empty).toBe(empty);
  }
  const docsOnly = { ...state, apps: [docs] };
  for (const tab of ["open", "kept"] as const) {
    expect(gitPageOverview(docsOnly, { tab }, standingOf, []).empty).toBe(tab);
  }
});

// witness: apps/web/src/components/zerops/gitBrowser/gitSearch.ts | return Option.getOrElse(decodeGitSearch(search), () => ({})); → return Option.getOrElse(decodeGitSearch(search), () => ({ filter: typeof search.filter === "string" ? search.filter : "" }));
it("MN176: An invalid Git tab clears the search like the other invalid Git fields, and repository search stays separate from the overview filter; breaks: an invalid tab leaves Git filtered, or a repository search becomes an overview filter", () => {
  expect(validateGitSearch({ tab: "unknown", filter: "billing" })).toEqual({});
  const state = { kind: "read", apps: [], failure: null } as const;
  const answer = gitPageOverview(
    state,
    validateGitSearch({ q: "billing" }),
    () => ({ kind: "unread" }),
    [],
  );
  expect(answer.filter).toBe("");
});

const quiet: GitPageApp = {
  appId: "docs",
  name: "Library",
  read: true,
  repositories: [{ name: "docs", updatedAt }],
  changes: [],
  failure: undefined,
};
const changed: GitPageApp = {
  ...quiet,
  appId: "store",
  name: "Store",
  changes: [
    {
      repos: [{ repo: "docs", headSha: "head" }],
      number: 7,
      title: "Update checkout",
      kind: "code",
      mateProjectId: "store-mate",
      url: undefined,
      merged: false,
      mergedAt: undefined,
      state: "open",
      baseBranch: "main",
      line: "#7",
      updatedAt,
    },
  ],
};
const pending: GitPageApp = {
  ...quiet,
  appId: "waiting",
  name: "Waiting workspace",
  repositories: undefined,
  changes: undefined,
};
const failed: GitPageApp = {
  ...pending,
  appId: "unconfirmed",
  name: "Unconfirmed workspace",
  failure: { kind: "failed", code: "unavailable", message: "upstream_timeout" },
};
const denied: GitPageApp = {
  ...changed,
  appId: "hidden-workspace",
  name: "Private workspace",
  failure: { kind: "denied", code: "app_not_found", message: "no-access" },
};
const forbidden: GitPageApp = {
  ...changed,
  appId: "hidden-team",
  name: "Private team",
  failure: { kind: "denied", code: "forbidden", message: "no-access" },
};
const notOffered: GitPageApp = {
  ...quiet,
  appId: "withheld",
  name: "Team workspace",
  read: false,
  readReason: hqRefusalWords({ code: "forbidden", reason: "changes_not_seen" }),
};

// witness: apps/web/src/zerops/useChangeOffers.ts | read: can === undefined ? undefined : read.kind === "allowed", → read: read.kind === "allowed",
it("MN240: Git settles and leaves out a listed project whose offer record HQ decided without its change offer, and waits, never saying no access, while the record is not read yet, settling on the read's failure; breaks: Git says a person has no access to a project whose structure or Zerops facts are still in flight, or never settles", () => {
  const refusal = { code: "forbidden", reason: "changes_not_seen" } as const;
  const reason = hqRefusalWords(refusal);
  const offers = [
    { can: { read_change: { allow: true } }, read: true, reason: undefined },
    { can: { read_change: { allow: false, reason: refusal.reason } }, read: false, reason },
    { can: {}, read: false, reason: undefined },
    { can: undefined, read: undefined, reason: undefined },
  ] as const;
  for (const answer of offers) {
    const { read, why } = changeOffers(answer.can);
    expect(read).toBe(answer.read);
    expect(why.read).toBe(answer.reason);
  }

  const unstated: GitPageApp = { ...pending, appId: "unstated", read: false };
  const read = gitPageState({
    appsKnown: true,
    apps: [changed, unstated],
    mateName: () => undefined,
  });
  expect(read).toMatchObject({ kind: "read", apps: [{ appId: changed.appId }], failure: null });
  expect(read).not.toHaveProperty("reading");
  expect(read).not.toHaveProperty("refusals");
  expect(gitPageState({ appsKnown: true, apps: [unstated], mateName: () => undefined })).toEqual({
    kind: "refused",
    reason,
  });

  // Its record not read yet: the page waits, and says no refusal.
  const awaiting: GitPageApp = {
    ...pending,
    appId: "awaiting",
    read: changeOffers(undefined).read,
  };
  const waits = gitPageState({ appsKnown: true, apps: [awaiting], mateName: () => undefined });
  expect(waits).toMatchObject({ kind: "unread", reading: true, failure: null });
  expect(
    gitPageState({ appsKnown: true, apps: [changed, awaiting], mateName: () => undefined }),
  ).toMatchObject({ kind: "read", apps: [{ appId: changed.appId }], reading: true });
  // The read it waits on failed: the page settles on that failure, still no refusal.
  const unreadable = "Couldn't read your projects from Zerops.";
  expect(
    gitPageState({
      appsKnown: true,
      failure: unreadable,
      apps: [awaiting],
      mateName: () => undefined,
    }),
  ).toMatchObject({ kind: "unread", failure: unreadable });
});

const questions = [denied, forbidden].map(({ appId, name }) => ({ appId, appName: name }));
const overviewOf = (apps: ReadonlyArray<GitPageApp>, search: GitSearch) =>
  gitPageOverview(
    gitPageState({ appsKnown: true, apps, mateName: () => undefined }),
    search,
    () => ({ kind: "in-use", mate: true, leaving: false }),
    questions.filter(({ appId }) => apps.some((app) => app.appId === appId)),
  );

const answers = [
  {
    apps: [changed],
    projects: ["docs", "store"],
    open: ["store"],
    refused: [],
    failure: false,
    reading: false,
  },
  { apps: [pending], projects: ["docs"], open: [], refused: [], failure: false, reading: true },
  { apps: [failed], projects: ["docs"], open: [], refused: [], failure: true, reading: false },
  {
    apps: [denied, forbidden],
    projects: ["docs"],
    open: [],
    refused: [],
    failure: false,
    reading: false,
  },
  {
    apps: [notOffered],
    projects: ["docs"],
    open: [],
    refused: ["withheld"],
    failure: false,
    reading: false,
  },
] as const;
const searches: ReadonlyArray<GitSearch> = [{}, { tab: "open" }];
const wireCodes =
  /no-access|forbidden|app_not_found|unavailable|upstream_timeout|changes_not_seen/iu;

// witness: apps/web/src/components/zerops/ZeropsGitPage.logic.ts | const apps = input.apps.filter((app) => !deniedAppIds.has(app.appId)); → const apps = input.apps.filter((app) => !deniedAppIds.has(app.appId) || app.read === true);
it("MN179: Git keeps readable projects and change refusal rows and omits projects whose read was denied; breaks: Git names or counts an inaccessible project or shows a wire code", () => {
  for (const answer of answers) {
    for (const search of searches) {
      const tab = search.tab ?? "all";
      const view = overviewOf([quiet, ...answer.apps], search);
      expect(view.shown.projects.map(({ appId }) => appId)).toEqual(
        tab === "all" ? answer.projects : answer.open,
      );
      expect(view.shown.refusals.map(({ appId }) => appId)).toEqual(
        tab === "all" ? answer.refused : [],
      );
      expect(view.overview.projects).toBe(answer.projects.length);
      expect(view.overview.repositories).toBe(answer.projects.length);
      expect(view.overview.openChanges).toBe(answer.open.length);
      expect(view.failure !== null).toBe(answer.failure);
      expect(view.failure ?? "").not.toContain(failed.name);
      const output = JSON.stringify(view);
      expect(output).not.toMatch(wireCodes);
      for (const app of [denied, forbidden]) {
        expect(output).not.toContain(app.name);
        expect(output).not.toContain(app.appId);
      }
    }
  }
  for (const search of searches) {
    const view = overviewOf([denied, forbidden], search);
    expect(view.overview.projects).toBe(0);
    expect(view.empty).toBe("organization");
    expect(view.failure).toBeNull();
    expect(JSON.stringify(view)).not.toMatch(wireCodes);
  }
  const refused = gitPageState({ appsKnown: true, apps: [notOffered], mateName: () => undefined });
  expect(refused.kind).toBe("refused");
  expect(JSON.stringify(refused)).not.toMatch(wireCodes);
});

// witness: apps/web/src/components/zerops/ZeropsGitPage.logic.ts | if (nothing && !reading && state.kind !== "refused") { → if (nothing && !reading && failure === null && state.kind !== "refused") {
it("MN180: A Git tab with no rows or pending reads shows its empty state beside any read failure; breaks: Open changes leaves a blank page under a banner", () => {
  for (const answer of answers) {
    for (const search of searches) {
      const tab = search.tab ?? "all";
      const view = overviewOf([quiet, ...answer.apps], search);
      const hasRows = tab === "all" || answer.open.length > 0;
      expect(view.reading).toBe(answer.reading);
      expect(view.empty).toBe(hasRows || answer.reading ? null : tab);
      expect(view.showingLastReadList).toBe(answer.failure && hasRows);
      expect(JSON.stringify(view)).not.toMatch(wireCodes);
    }
  }
  for (const search of searches) {
    const firstFailure = overviewOf([failed], search);
    const tab = search.tab ?? "all";
    expect(firstFailure.empty).toBe(tab);
    expect(firstFailure.showingLastReadList).toBe(false);
    const stillReading = overviewOf([failed, pending], search);
    expect(stillReading.reading).toBe(true);
    expect(stillReading.empty).toBeNull();
  }
  const lastRead = overviewOf([{ ...changed, failure: failed.failure }], { tab: "open" });
  expect(lastRead.showingLastReadList).toBe(true);
  expect(lastRead.failure).not.toContain(changed.name);
  const filtered = overviewOf([{ ...changed, failure: failed.failure }], {
    tab: "open",
    filter: "library",
  });
  expect(filtered.empty).toBe("filter");
  expect(filtered.showingLastReadList).toBe(false);
});

// witness: apps/web/src/components/zerops/ZeropsGitPage.logic.ts | : list.complete && repositories === undefined → : repositories === undefined
it("MN-ONE-LIST: Git reads each project's repositories from HQ's one list, waits while HQ has not answered it, and leaves out a project the whole list does not name, except the open one; breaks: the page asks HQ once a project, a project still being read is gone, or a refused list reads as no projects", () => {
  const repos = [{ name: "web", updatedAt, remote: null }];
  const unread = { repositories: undefined, failure: undefined };
  const list = { apps: { shop: repos }, complete: true, failure: null };
  const read = (over: Partial<Parameters<typeof gitPageRepositories>[0]> = {}) =>
    gitPageRepositories({ appId: "shop", selected: false, detail: unread, list, ...over });
  expect(read()).toEqual({ repositories: repos, failure: undefined });
  expect(read({ appId: "new" }).failure?.kind).toBe("denied");
  expect(read({ appId: "new", selected: true })).toEqual(unread);
  expect(read({ appId: "new", list: { ...list, complete: false } })).toEqual(unread);
  expect(read({ list: { ...list, failure: "HQ is away" } })).toEqual({
    repositories: repos,
    failure: { kind: "failed", message: "HQ is away" },
  });
  expect(
    read({ selected: true, list: { ...list, failure: "HQ is away" } }).failure,
  ).toBeUndefined();
  const own = [{ name: "api", updatedAt }];
  expect(read({ detail: { ...unread, repositories: own } }).repositories).toBe(own);
});
