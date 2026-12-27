import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { expect, it } from "vite-plus/test";

import {
  readableRepos,
  reposRead,
  reposToldApart,
  reviewAsk,
  reviewDrawn,
  reviewedRepo,
  sideRepos,
} from "./changeRepos.ts";
import { changeHoldRepo } from "./workStep.ts";

// witness: packages/client-runtime/src/zerops/work/changeRepos.ts |     repos.find(({ landing }) => landing === "lands" || landing === "landed") ?? →
it("WSA-REVIEW-REPO: Where nobody chose a repository a change's review is of the first one it lands or landed something in, else the first that holds its work, else its first, and stays the one it opened in while that holds work; breaks: a change with work only in its second repository opens on an empty one", () => {
  const open = (...repos: Parameters<typeof reviewedRepo>[0]) => reviewedRepo(repos);
  expect([
    open(
      { repo: "api", head: null, landing: "none" },
      { repo: "web", head: "b", landing: "lands" },
    ),
    open(
      { repo: "api", head: "a", landing: "nothing" },
      { repo: "web", head: "b", landing: "landed" },
    ),
    open({ repo: "api", head: null }, { repo: "web", head: "b" }),
    open({ repo: "api", hasHead: false }, { repo: "web", hasHead: true }),
    open({ repo: "api", head: null, landing: "none" }, { repo: "web", head: null }),
    open(),
    // One opened in web stays there once api joins before it, unless web holds nothing or lands nothing.
    reviewedRepo(
      [
        { repo: "api", head: "a" },
        { repo: "web", head: "b" },
      ],
      "web",
    ),
    reviewedRepo(
      [
        { repo: "api", head: "a" },
        { repo: "web", head: null },
      ],
      "web",
    ),
    reviewedRepo(
      [
        { repo: "api", head: "a", landing: "lands" },
        { repo: "web", head: "b", landing: "nothing" },
      ],
      "web",
    ),
  ]).toEqual(["web", "web", "web", "web", "api", undefined, "web", "api", "api"]);
});

// witness: packages/client-runtime/src/zerops/work/changeRepos.ts | reviewed === repos.at(0)?.repo ? undefined : reviewed → undefined
it("WSA-REVIEW-ASK: A read of a change's review names the repository meant where that is not the change's first, which HQ answers a read that names none with; breaks: the files of the first repository are drawn under the second one's name", () => {
  const web = { repo: "web", head: "b" };
  expect([
    reviewAsk([{ repo: "api" }, web], "web"),
    reviewAsk([web, { repo: "api" }], "web"),
    reviewAsk([web], undefined),
  ]).toEqual(["web", undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/work/changeRepos.ts | answered.read.kind === "unavailable" → answered.read.kind === "unanswered"
it("WSA-REVIEW-DRAWN: While a review moves to another repository, or HQ does not answer that one, the one read last stays drawn under its own repository, and a change gone or refused goes; breaks: a repository joining the change, or its first read failing, empties the sheet and takes a Send back note nobody sent yet", () => {
  const answer = (kind: string, repo: string) => ({ read: { kind }, repo });
  const web = answer("read", "web");
  const reading = answer("reading", "api");
  const gone = answer("gone", "api");
  const unanswered = answer("unavailable", "api");
  expect(reviewDrawn(reading, web)).toBe(web);
  expect(reviewDrawn(unanswered, web)).toEqual({
    read: { kind: "read", unavailable: true },
    repo: "web",
  });
  expect(reviewDrawn(unanswered, undefined)).toBe(unanswered);
  expect(reviewDrawn(gone, web)).toBe(gone);
  expect(reviewDrawn(reading, undefined)).toBe(reading);
  expect(reviewDrawn(reading, { ...web, repo: "api" })).toBe(reading);
});

// witness: packages/client-runtime/src/zerops/work/changeRepos.ts | (head == null && landedHead == null ? [] : [repo]) → [repo]
it("WSA-READABLE: A change's files are offered in the repositories its work is or landed in, never in one it was only opened in; breaks: a change opened in one repository with its work in another offers an empty list of files", () => {
  expect(
    readableRepos([
      { repo: "api", head: "a" },
      { repo: "app", head: null, landedHead: "b" },
      { repo: "web", head: null, landedHead: null },
    ]),
  ).toEqual(["api", "app"]);
});

// witness: packages/client-runtime/src/zerops/work/changeRepos.ts |   side?.repos ?? (side?.repo →   (side?.repo
it("WSA-SIDE-REPOS: A side of the standing is about every repository HQ lists, or the one an older HQ names, and only a change that touches several says them, the project's own as its files; breaks: a clash in two repositories names one, or a one-repository change names its only one", () => {
  const both = sideRepos({ kind: "conflict", repo: "api", repos: ["api", RECIPE_REPO] });
  expect(both).toEqual(["api", RECIPE_REPO]);
  expect(sideRepos({ kind: "conflict", repo: "api" })).toEqual(["api"]);
  expect(sideRepos(null)).toEqual([]);
  expect([
    reposToldApart(both, [{ repo: "api" }, { repo: RECIPE_REPO }]),
    reposToldApart(["api"], [{ repo: "api" }]),
    reposToldApart([], [{ repo: "api" }, { repo: "web" }]),
    reposRead(["api"]),
  ]).toEqual(["api and project files", undefined, undefined, "api"]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | (side?.kind === "blocked" ? sideRepos(side).at(0) : publicationRefusalOf(repos)?.repo) → (publicationRefusalOf(repos)?.repo ?? sideRepos(side).at(0))
it("WSA-HOLD-REPO: The press that frees a change on GitHub acts on the repository HQ says holds it, else, with the connection standing, the one GitHub refused, else the one that merges there, else its only one, and names none where several might be meant; breaks: Reconnect mends the first repository while the second is the one disconnected", () => {
  const github = { via: "github" } as const;
  const blocked = (repos?: ReadonlyArray<string>) => ({
    change: { kind: "blocked", ...(repos === undefined ? {} : { repos }) },
  });
  const both = [
    { repo: "api", mergeRoute: github },
    { repo: "web", mergeRoute: github },
  ];
  expect([
    changeHoldRepo({ repos: both, standing: blocked(["web"]) }),
    changeHoldRepo({
      repos: [
        { repo: "api", mergeRoute: github },
        { repo: "web", mergeRoute: { ...github, publicationRefusal: "github_refused" } },
      ],
    }),
    // An older HQ names no repository on a lost connection: what GitHub refused in another is not it.
    changeHoldRepo({
      repos: [
        { repo: "api", mergeRoute: github },
        { repo: "web", mergeRoute: { ...github, publicationRefusal: "github_refused" } },
      ],
      standing: blocked(),
    }),
    changeHoldRepo({ repos: [{ repo: "api" }, { repo: "web", mergeRoute: github }] }),
    changeHoldRepo({ repos: [{ repo: "api" }] }),
    changeHoldRepo({ repos: [{ repo: "api" }, { repo: "web" }] }),
  ]).toEqual(["web", "web", "api", "web", "api", undefined]);
});
