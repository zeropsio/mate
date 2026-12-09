import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { repositoryLinesOf } from "./project/repositoryLines.ts";

const NOW = Date.parse("2026-12-09T12:00:00.000Z");
const syncedAt = "2026-12-09T11:56:00.000Z";
const remote = {
  repositoryId: "1",
  keptAt: syncedAt,
  keptBy: "studio-viewer",
  expiresAt: null,
  invalidSince: null,
  via: "token",
  githubAppId: null,
} as const;
const kept = (name: string) =>
  ({
    role: "project",
    name,
    mainHead: null,
    updatedAt: syncedAt,
    remote: null,
    github: null,
  }) as const;
const synced = (name: string): RepoListEntry & { readonly github: string } => ({
  ...kept(name),
  remote: { ...remote, url: `https://github.com/acme/${name}.git` },
  mirror: { syncedAt, divergedSince: null },
  github: `acme/${name}`,
});
const refused = (name: string) => {
  const repo = synced(name);
  return { ...repo, remote: { ...repo.remote!, invalidSince: syncedAt } };
};
const context = { now: NOW, apps: null, orgName: undefined, offered: true } as const;

// witness: packages/client-runtime/src/data/projections/project/repositoryLines.ts | ].sort((left, right) => Number(right.tone !== undefined) - Number(left.tone !== undefined)); → ].sort(() => 0);
it("PJ331: A project's repositories list one whose sync stopped before the healthy ones, and a line all of them share is said once only where there are several; breaks: a stopped repository hides below healthy ones, or one repository's line moves to the list's head", () => {
  const mixed = repositoryLinesOf(
    [synced("harbor-web"), refused("harbor-api"), kept("weather")],
    context,
  );
  const allKept = repositoryLinesOf([kept("app"), kept("web")], context);
  expect({
    order: mixed.lines.map(({ name, tone }) => [name, tone]),
    mixed: mixed.together,
    allKept: allKept.together,
    one: repositoryLinesOf([kept("app")], context).together,
  }).toEqual({
    order: [
      ["harbor-api", "danger"],
      ["harbor-web", undefined],
      ["weather", undefined],
    ],
    mixed: undefined,
    allKept: "All kept in Mate",
    one: undefined,
  });
});
