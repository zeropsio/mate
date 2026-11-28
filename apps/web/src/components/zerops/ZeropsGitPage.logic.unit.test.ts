import { expect, it } from "vite-plus/test";
import type { CodeStanding, GitRepositoryFacts } from "@t3tools/client-runtime/zerops";
import { validateGitSearch } from "~/routes/git";
import { gitPageOverview, repositoryWhere, type GitPageState } from "./ZeropsGitPage.logic";

const remote = (url: string): NonNullable<GitRepositoryFacts["remote"]> => ({
  url,
  repositoryId: null,
  keptAt: "2026-11-20T00:00:00Z",
  keptBy: "p1",
  expiresAt: null,
  invalidSince: null,
  via: "token",
  githubAppId: null,
});
const updatedAt = "2026-11-20T00:00:00Z";

// witness: apps/web/src/components/zerops/ZeropsGitPage.logic.ts | if (address === undefined) return "Only in Mate"; → if (address === undefined || githubName(address) === null) return "Only in Mate";
it("MN79: A repository's row says where its code also lives from its remote on any host, else what it follows, else that it is only in Mate; breaks: a repository on another host than GitHub reads as only in Mate", () => {
  expect(repositoryWhere({ updatedAt, remote: remote("https://github.com/acme/app.git") })).toBe(
    "GitHub acme/app",
  );
  expect(repositoryWhere({ updatedAt, remote: remote("https://gitlab.com/team/app.git") })).toBe(
    "GitLab team/app",
  );
  expect(
    repositoryWhere({ updatedAt, remote: remote("https://git.example.com/team/app.git") }),
  ).toBe("git.example.com team/app");
  expect(repositoryWhere({ updatedAt, follows: "https://github.com/acme/app.git" })).toBe(
    "Follows GitHub acme/app",
  );
  expect(repositoryWhere({ updatedAt })).toBe("Only in Mate");
  expect(repositoryWhere(undefined)).toBeUndefined();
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

// witness: apps/web/src/routes/git.tsx | return Option.getOrElse(decodeGitSearch(search), () => ({})); → return Option.getOrElse(decodeGitSearch(search), () => ({ filter: typeof search.filter === "string" ? search.filter : "" }));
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
