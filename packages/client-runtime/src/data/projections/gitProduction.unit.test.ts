import { expect, it } from "vite-plus/test";

import type { ProjectionReads } from "../store.ts";
import { gitProductionOf } from "./place/gitProduction.ts";

const key = {
  orgId: "org",
  appId: "shop",
  hqAddress: undefined,
  viewer: undefined,
  environmentId: "production",
};

/** What the page reads of an application whose one place is `environment`. */
const pageOf = (environment: object) =>
  gitProductionOf(
    {
      derived: () => ({
        environments: [{ id: "production", ...environment }],
        merged: [{ number: 7, mateProjectId: "mate" }],
        releases: [
          { tag: "v1.1.0", history: { changes: [{ number: 7 }, { number: 8 }] } },
          { tag: "v1.0.0", history: undefined },
        ],
        releasesRead: "answered",
      }),
    } as unknown as ProjectionReads,
    key,
  );

const git = (standing: string) => ({
  target: { kind: "git", branch: "main", delivery: "direct" },
  git: {
    standing,
    line: "Pushed v1.1.0",
    nextAction: "",
    remotes: [{ repo: "web", url: "https://github.com/shop/web.git" }],
    repositories: [{ repo: "web", confirmed: undefined, job: undefined }],
  },
});

// witness: packages/client-runtime/src/data/projections/place/gitProduction.ts | git.standing === "not-released" ? [] : → false ? [] :
it("PJ-GITPRODUCTION: A Production delivered to Git says where a release goes, how the last push stands once there was one, and each release with the makers HQ recorded; any other place says nothing; breaks: its page lists no release, a release of unread changes counts none, or a Production no release reached speaks of a push", () => {
  const page = pageOf(git("pushed"));
  expect(page?.repositories).toEqual([
    {
      repo: "web",
      goes: "Moves on release · pushes to github.com/shop/web main",
      stands: "Pushed v1.1.0",
    },
  ]);
  expect(page?.releases.map(({ release, makers }) => [release.tag, makers])).toEqual([
    ["v1.1.0", [{ mateProjectId: "mate" }, { mateProjectId: undefined }]],
    ["v1.0.0", undefined],
  ]);
  expect(pageOf(git("not-released"))?.repositories[0]?.stands).toBeUndefined();
  expect(pageOf({ target: { kind: "zerops", projectId: "p" } })).toBeUndefined();
});
