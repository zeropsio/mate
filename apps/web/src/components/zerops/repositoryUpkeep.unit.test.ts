import { expect, it } from "vite-plus/test";
import {
  connectionOffers,
  githubDisconnected,
  repoState,
} from "@t3tools/client-runtime/zerops/repoState";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import {
  deleteFromMateKeeps,
  holdsChanges,
  repositoryMenu,
  repositoryUpkeep,
  repositoryUpkeepGroups,
  type RepoRowActions,
  type RepositoryUpkeepEntry,
} from "./github/repoUpkeep.logic";

const remote = {
  url: "https://github.com/acme/code.git",
  repositoryId: "7",
  keptAt: "2026-11-01T00:00:00Z",
  keptBy: "Alex",
  expiresAt: null,
  invalidSince: null,
  via: "app",
  githubAppId: 1,
} satisfies NonNullable<RepoListEntry["remote"]>;
const token = {
  ...remote,
  via: "token",
  githubAppId: null,
  url: "https://gitlab.com/acme/code.git",
} as const;
const destination = { label: "acme/code", href: "https://github.com/acme/code" };
const actions: RepoRowActions = {
  sendDisconnect: () => ({ requestId: "r1", sent: Promise.resolve() }),
  replaceToken: async () => ({ ok: false, reason: "refused" }),
  unfollow: async () => {},
  deleteRepository: async () => {},
};

// witness: apps/web/src/components/zerops/github/repoUpkeep.logic.ts | writes && press === null && remote != null && manage → press === null && remote != null && manage
it("MN82: A repository's upkeep menu offers each verb only to who may change remotes and only where the repository's remote makes it mean something, and Delete to whom HQ allows it, and is absent when nothing is offered; breaks: a person who may not change remotes is offered Disconnect, or a repository with no remote has no way to be connected from its page", () => {
  const rows: Array<{ input: Parameters<typeof repositoryUpkeep>[0]; entries: string[] }> = [
    {
      input: {
        remote: null,
        follows: undefined,
        canDelete: { allow: true },
        destination: null,
        writes: true,
        press: null,
        actions,
      },
      entries: ["connect", "delete"],
    },
    {
      input: {
        remote: null,
        follows: "https://github.com/acme/code",
        canDelete: { allow: true },
        destination,
        writes: true,
        press: null,
        actions,
      },
      entries: ["change", "unfollow", "delete"],
    },
    {
      input: {
        remote,
        follows: undefined,
        canDelete: { allow: false, reason: "in_use:remote" },
        destination,
        writes: true,
        press: null,
        actions,
      },
      entries: ["open", "change", "disconnect"],
    },
    {
      input: {
        remote: token,
        follows: undefined,
        canDelete: undefined,
        destination: { label: "gitlab.com/acme/code", href: "https://gitlab.com/acme/code" },
        writes: true,
        press: null,
        actions,
      },
      entries: ["open", "change", "token", "disconnect"],
    },
    {
      input: {
        remote: token,
        follows: undefined,
        canDelete: { allow: true },
        destination,
        writes: true,
        press: "disconnecting",
        actions,
      },
      entries: ["open", "delete"],
    },
    {
      input: {
        remote,
        follows: undefined,
        canDelete: undefined,
        destination,
        writes: false,
        press: null,
        actions,
      },
      entries: ["open"],
    },
    {
      input: {
        remote: null,
        follows: undefined,
        canDelete: undefined,
        destination: null,
        writes: false,
        press: null,
        actions,
      },
      entries: [],
    },
    {
      input: {
        remote: null,
        follows: undefined,
        canDelete: { allow: true },
        destination: null,
        writes: true,
        press: null,
        actions: { deleteRepository: async () => {} },
      },
      entries: ["connect", "delete"],
    },
  ];
  for (const { input, entries } of rows) expect(repositoryUpkeep(input)).toEqual(entries);
});

// witness: packages/client-runtime/src/zerops/repoConnection.ts | answer.stands.word !== "connecting" → acts.length > 0
it("MN-HEALTHYUPKEEP: A connection HQ says stands well keeps Change repository, Replace token and Disconnect in its menu, and one that offers a fix as a button does not repeat it there; breaks: an Owner cannot disconnect a repository in sync, which another project's refusal tells them to do", () => {
  const offers = (word: string, ...acts: string[]) =>
    connectionOffers({
      connection: {
        stands: {
          word,
          label: word,
          line: word,
          tone: "success",
          moving: false,
          since: null,
          seen: null,
        },
        turn: "nobody",
        may: acts.map((act) => ({ act })),
        githubAppId: "1",
        installationId: null,
        account: "acme",
      } as NonNullable<RepoListEntry["connection"]>,
    })!;
  const menu = (of: typeof remote | typeof token, answer: ReturnType<typeof offers>) =>
    repositoryMenu(
      repositoryUpkeep({
        remote: of,
        follows: undefined,
        canDelete: undefined,
        destination,
        offers: answer,
        writes: true,
        press: null,
        actions,
      }),
      answer.acts,
    );
  expect(menu(remote, offers("in_step"))).toEqual(["open", "change", "disconnect"]);
  expect(menu(token, offers("token"))).toEqual(["open", "change", "token", "disconnect"]);
  expect(menu(remote, offers("replaced", "reconnect", "disconnect"))).toEqual(["open"]);
  expect(menu(remote, offers("connecting"))).toEqual(["open"]);
});

// witness: apps/web/src/components/zerops/github/repoUpkeep.logic.ts | fix === "reconnect" || remoteStop(entry)?.via === "app" → fix === "reconnect" || remoteStop(entry) !== undefined
it("MN-HOLDS-CHANGES: A repository's page says its open changes wait for GitHub only where nothing can be pushed there; breaks: a repository in sync says its changes wait for it", () => {
  const standing = (word: string, invalidSince: string | null = null) =>
    holdsChanges(undefined, {
      name: "code",
      remote: { ...remote, invalidSince },
      connection: { stands: { word }, may: [] } as unknown as NonNullable<
        RepoListEntry["connection"]
      >,
    });
  for (const word of ["in_step", "catching_up", "copying", "mate_only", "silent"])
    expect(standing(word), word).toBe(false);
  for (const word of ["suspended", "replaced", "unsealed"]) expect(standing(word), word).toBe(true);
  expect(standing("missing", "2026-12-30T00:00:00Z")).toBe(true);
  expect(holdsChanges("reconnect", { name: "code", remote: null })).toBe(true);
  expect(holdsChanges("connect", { name: "code", remote: null })).toBe(false);
  // Nothing but a release or a Git stage pushes with a token.
  const refused = { ...token, invalidSince: "2026-12-30T00:00:00Z" };
  expect(holdsChanges("replace-token", { name: "code", remote: refused })).toBe(false);
});

// witness: packages/client-runtime/src/zerops/repoState.ts | state.fix === "replace-token" && state.tone !== "quiet" → state.fix === "replace-token"
// witness: packages/client-runtime/src/zerops/repoState.ts | state.tone !== "quiet" && onGithub(state) → state.tone !== "quiet"
it("MN-EXPIRESQUIET: A repository on GitHub reads GitHub disconnected where its token was refused or expired, never while the token still works and only expires soon, and never one on another host, which says what its host did; breaks: a connection that still pushes says it is disconnected, or a repository on GitLab says GitHub is", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  const read = (more: object) =>
    repoState(
      {
        name: "code",
        main: { branch: "main", head: null, movedAt: null, movedBy: null },
        remote: { ...token, url: remote.url, ...more } as NonNullable<RepoListEntry["remote"]>,
      },
      { apps: null, orgName: undefined, now },
    );
  const says = (more: object) => githubDisconnected(read(more));
  const gitlab = { url: token.url, invalidSince: "2026-12-29T00:00:00Z" };
  expect({
    works: says({}),
    expiresSoon: says({ expiresAt: "2027-01-05T00:00:00Z" }),
    expired: says({ expiresAt: "2026-12-29T00:00:00Z" }),
    refused: says({ invalidSince: "2026-12-29T00:00:00Z" }),
    onGitLab: says(gitlab),
  }).toEqual({
    works: false,
    expiresSoon: false,
    expired: true,
    refused: true,
    onGitLab: false,
  });
  expect(read(gitlab).line).toContain("GitLab refused the token");
});

// witness: apps/web/src/components/zerops/github/repoUpkeep.logic.ts | .filter((group) => group.length > 0) → .map((group) => group)
it("MN90: A repository's menu groups what it offers as the way out to its host, the remote's verbs and Delete, in that order, and holds no group nothing is offered in; breaks: a separator stands at the menu's start or end, or Delete stands among the remote's verbs", () => {
  const rows: Array<{ entries: RepositoryUpkeepEntry[]; groups: RepositoryUpkeepEntry[][] }> = [
    {
      entries: ["open", "change", "token", "disconnect", "delete"],
      groups: [["open"], ["change", "token", "disconnect"], ["delete"]],
    },
    { entries: ["connect", "delete"], groups: [["connect"], ["delete"]] },
    { entries: ["open"], groups: [["open"]] },
    { entries: [], groups: [] },
    { entries: ["change", "unfollow"], groups: [["change", "unfollow"]] },
  ];
  for (const { entries, groups } of rows) expect(repositoryUpkeepGroups(entries)).toEqual(groups);
});

// witness: apps/web/src/components/zerops/github/repoUpkeep.logic.ts | return `${destination.label} on ${hostWords(url)} stays as it is.`; → return `${destination.label} on GitHub stays as it is.`;
it("MN139: A repository's Delete says what stays on the host of the remote HQ records for it, or of the one it follows, and nothing where its code goes nowhere; breaks: a GitLab repository's Delete says it stays on GitHub.", () => {
  const lab = { label: "gitlab.com/acme/code", href: "https://gitlab.com/acme/code" };
  const rows = [
    {
      repo: { remote: token },
      destination: lab,
      keeps: "gitlab.com/acme/code on GitLab stays as it is.",
    },
    { repo: { remote }, destination, keeps: "acme/code on GitHub stays as it is." },
    {
      repo: { remote: null, follows: "https://git.example.org/octo/lab.git" },
      destination: { label: "git.example.org/octo/lab", href: "https://git.example.org/octo/lab" },
      keeps: "git.example.org/octo/lab on git.example.org stays as it is.",
    },
    { repo: { remote: null }, destination: null, keeps: null },
  ];
  for (const { repo, destination: to, keeps } of rows)
    expect(deleteFromMateKeeps(repo, to)).toBe(keeps);
});
