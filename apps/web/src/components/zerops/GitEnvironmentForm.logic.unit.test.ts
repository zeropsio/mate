import type { HqGitAdoption, RepoListEntry } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { expect, it } from "vite-plus/test";
import {
  gitSetupBranchValid,
  gitSetupRepositories,
  gitSetupRepository,
  gitSetupReview,
} from "./GitEnvironmentForm.logic.ts";

const shopRemote = {
  url: "https://github.com/acme/shop",
  repositoryId: "501",
  keptAt: "2026-11-02T08:00:00Z",
  keptBy: "member-ada",
  expiresAt: null,
  invalidSince: null,
  via: "token" as const,
  githubAppId: null,
};
const apiRemote = { ...shopRemote, url: "https://github.com/acme/api", repositoryId: "502" };

const shop: RepoListEntry = {
  role: "project",
  name: "shop",
  mainHead: "1".repeat(40),
  updatedAt: "2026-11-02T08:00:00Z",
  remote: shopRemote,
  main: { branch: "main", head: "1".repeat(40), movedAt: null, movedBy: null },
};
const api: RepoListEntry = {
  role: "project",
  name: "api",
  mainHead: "2".repeat(40),
  updatedAt: "2026-11-02T08:00:00Z",
  remote: apiRemote,
  main: { branch: "main", head: "2".repeat(40), movedAt: null, movedBy: null },
};
const recipe: RepoListEntry = {
  role: "setup",
  name: RECIPE_REPO,
  mainHead: "3".repeat(40),
  updatedAt: "2026-11-02T08:00:00Z",
  main: { branch: "main", head: "3".repeat(40), movedAt: null, movedBy: null },
};

function reviewOf(repo: RepoListEntry, branch: string): HqGitAdoption {
  return {
    repo: repo.name,
    remote: { url: repo.remote!.url, repositoryId: repo.remote!.repositoryId },
    branch,
    mainHead: repo.mainHead,
    remoteHead: "9".repeat(40),
    changedFiles: 4,
    seed: false,
  };
}

// witness: apps/web/src/components/zerops/GitEnvironmentForm.logic.ts | (roster.length === 1 && roster[0]?.repo.remote == null ? roster[0]?.repo : undefined); → (roster.length === 1 ? roster[0]?.repo : undefined);
it("MN3: Direct Git setup with an address other than the application's sole connected repository never overwrites it, and an invalid address or a reserved or malformed branch cannot advance setup", () => {
  const other = gitSetupRepository([shop, recipe], "github.com/acme/blog");
  expect(other?.existing).toBeUndefined();
  expect(other?.name).toBe("blog");
  expect(other?.sameRemote).toBe(false);
  expect(other?.connected).toBe(false);

  expect(gitSetupRepository([shop], "https://user:secret@github.com/acme/blog")).toBeUndefined();
  expect(gitSetupRepository([shop], "github.com/acme")).toBeUndefined();
  expect(gitSetupRepository([], `github.com/acme/${RECIPE_REPO}`)).toBeUndefined();

  expect(gitSetupBranchValid("release/next")).toBe(true);
  expect(gitSetupBranchValid("mate/release")).toBe(false);
  expect(gitSetupBranchValid("refs/heads/main")).toBe(false);
  expect(gitSetupBranchValid("release..next")).toBe(false);
});

// witness: apps/web/src/components/zerops/GitEnvironmentForm.logic.ts | review.mainHead === repo.mainHead && →
it("MN4: Adopting existing code is accepted only with fresh tips of every connected repository, and unread repository evidence is never read as an empty application", () => {
  const roster = [shop, api, recipe];
  expect(gitSetupReview(roster, "live", [reviewOf(shop, "live"), reviewOf(api, "live")])).toBe(
    "ready",
  );

  const movedShop = { ...shop, mainHead: "4".repeat(40) };
  expect(
    gitSetupReview([movedShop, api, recipe], "live", [
      reviewOf(shop, "live"),
      reviewOf(api, "live"),
    ]),
  ).toBe("stale");
  expect(gitSetupReview(roster, "live", [reviewOf(shop, "live")])).toBe("stale");
  expect(gitSetupReview(roster, "live", [reviewOf(shop, "next"), reviewOf(api, "next")])).toBe(
    "stale",
  );

  expect(gitSetupReview(undefined, "live", [reviewOf(shop, "live")])).toBe("unread");
  expect(gitSetupRepository(undefined, "github.com/acme/shop")).toBeUndefined();
  expect(gitSetupReview([recipe], "live", undefined)).toBe("empty");
});

// witness: packages/client-runtime/src/zerops/repoConnection.ts | (remote.invalidSince === null && !APP_STOPS.has(word)) → remote.invalidSince === null
// witness: apps/web/src/components/zerops/GitEnvironmentForm.logic.ts | sameRemote && stop === undefined → sameRemote && remote.invalidSince === null
it("MN-GIT-APP-STOP: A repository whose GitHub app stopped is left out with the connection's own words, and its address asks for no token; breaks: the form says the remote refused a token nobody gave, or adds an environment nothing can be pushed to", () => {
  const app = {
    ...shop,
    remote: { ...shopRemote, via: "app" as const, githubAppId: 31 },
    connection: {
      stands: {
        word: "suspended",
        label: "Suspended",
        line: "GitHub suspended the app.",
        tone: "warning" as const,
        moving: false,
        since: null,
        seen: null,
      },
      turn: "structure-writers",
      githubAppId: "31",
      installationId: "124",
      account: "acme",
    },
  };
  const gone = { ...app, remote: { ...app.remote, invalidSince: "2026-11-03T08:00:00Z" } };
  const { connection: _, ...old } = gone;
  const refused = { ...shop, remote: { ...shopRemote, invalidSince: "2026-11-03T08:00:00Z" } };
  const said = "Paused · GitHub suspended the GitHub app on acme.";
  expect(
    gitSetupRepositories([app, gone, old, refused, shop])?.map((entry) => entry.leftOut),
  ).toEqual([
    said,
    said,
    "The GitHub connection has stopped.",
    "The remote refused its token. Replace it before adding this repository.",
    undefined,
  ]);
  const at = (repo: RepoListEntry) => {
    const found = gitSetupRepository([repo], shopRemote.url);
    return [found?.connected, found?.stopped];
  };
  expect([at(app), at(refused), at(shop)]).toEqual([
    [false, said],
    [false, undefined],
    [true, undefined],
  ]);
});
