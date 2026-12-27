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
  via: "app",
  githubAppId: 7,
} as const;
const kept = (name: string) =>
  ({
    role: "project",
    name,
    mainHead: null,
    updatedAt: syncedAt,
    remote: null,
    github: null,
    main: { branch: "main", head: null, movedAt: null, movedBy: null },
  }) as const;
const synced = (name: string): RepoListEntry & { readonly github: string } => ({
  ...kept(name),
  remote: { ...remote, url: `https://github.com/acme/${name}.git` },
  mirror: { syncedAt, divergedSince: null },
  github: `acme/${name}`,
});
const refused = (name: string) => {
  const repo = synced(name);
  return {
    ...repo,
    remote: { ...repo.remote!, via: "token", githubAppId: null, invalidSince: syncedAt } as const,
  };
};
const context = { now: NOW, apps: null, orgName: undefined, offered: true } as const;

// witness: packages/client-runtime/src/data/projections/project/repositoryLines.ts |     .sort((left, right) => Number(right.tone !== undefined) - Number(left.tone !== undefined)); →     .sort(() => 0);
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

const viaApp = (name: string, extra: Partial<NonNullable<RepoListEntry["remote"]>>) => {
  const repo = synced(name);
  return { ...repo, remote: { ...repo.remote!, ...extra } } as const;
};
const healthy = (name: string) => repositoryLinesOf([synced(name)], context).lines[0]?.text;
const said = (repo: RepoListEntry & { readonly github: string }) => {
  const [line] = repositoryLinesOf([repo], context).lines;
  return { tone: line?.tone, fix: line?.fix?.kind, inSync: line?.text === healthy(repo.name) };
};

// witness: packages/client-runtime/src/zerops/repoState.ts | if (lost !== undefined) return { destination, line: lost, tone: "bad", fix: "disconnect" }; → if (lost !== undefined && remote.invalidSince === null) return { destination, line: lost, tone: "bad", fix: "disconnect" };
it("PJ-GITHUB-GONE: A repository GitHub archived, deleted or put out of the app's reach, or names in a way this client does not know, stops reading In sync and offers Disconnect; breaks: an archived or deleted repository reads as a refused token to reconnect", () => {
  const lost = { invalidSince: syncedAt } as const;
  expect({
    archived: said(viaApp("a", { ...lost, githubState: "archived" })),
    gone: said(viaApp("b", { ...lost, githubState: "gone" })),
    later: said(viaApp("c", { ...lost, githubState: "frozen" })),
    present: said(viaApp("d", { githubState: "present" })),
  }).toEqual({
    archived: { tone: "danger", fix: "disconnect", inSync: false },
    gone: { tone: "danger", fix: "disconnect", inSync: false },
    later: { tone: "danger", fix: "disconnect", inSync: false },
    present: { tone: undefined, fix: undefined, inSync: true },
  });
});

// witness: packages/client-runtime/src/zerops/repoState.ts | const paused = pausedWords(remote.pauseReason); → const paused = pausedWords(remote.divergedSince);
it("PJ-MIRROR-PAUSED: A mirror HQ says stands still for HQ's own production rule, a refused main, an unreachable or refusing GitHub, or a reason this client does not know is never In sync; only GitHub's refusal of the app offers Reconnect, and a refused main offers Check again; breaks: a push HQ's own rule holds back sends the person to Reconnect GitHub, a paused mirror reads In sync, or a person who allowed the app on main waits for HQ's next retry with no way to ask now", () => {
  expect({
    refusedMain: said(viaApp("a", { pauseReason: "main_refused" })),
    productionBranch: said(viaApp("p", { pauseReason: "production_branch" })),
    unreachable: said(viaApp("b", { pauseReason: "github_unreachable" })),
    refused: said(viaApp("c", { pauseReason: "github_refused" })),
    later: said(viaApp("d", { pauseReason: "rate_limited" })),
    following: said(viaApp("e", { pauseReason: null })),
  }).toEqual({
    refusedMain: { tone: "warning", fix: "check", inSync: false },
    productionBranch: { tone: "warning", fix: undefined, inSync: false },
    unreachable: { tone: "warning", fix: undefined, inSync: false },
    refused: { tone: "warning", fix: "reconnect", inSync: false },
    later: { tone: "warning", fix: undefined, inSync: false },
    following: { tone: undefined, fix: undefined, inSync: true },
  });
});

// witness: packages/client-runtime/src/zerops/repoState.ts |   const branchWords = branch === undefined ? undefined : `follows ${branch}`; →   const branchWords = undefined;
it("PJ-MAIN-BRANCH: A repository kept on GitHub names on its line the default branch Mate's main follows there, as HQ names it; breaks: a repository following trunk reads as if it followed a main", () => {
  const app = synced("app");
  const trunk = { ...app, main: { ...app.main, branch: "trunk" } };
  expect([
    repositoryLinesOf([trunk], context).lines[0]?.text,
    repositoryLinesOf([synced("web")], context).lines[0]?.text,
  ]).toEqual(["follows trunk · pushed 4 minutes ago", "follows main · pushed 4 minutes ago"]);
});
