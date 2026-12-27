import { expect, it } from "vite-plus/test";

import { remotePageOf, remoteSyncedAt, repoState } from "./repoState.ts";

const NOW = Date.parse("2026-12-21T12:00:00.000Z");

// witness: packages/client-runtime/src/zerops/repoState.ts | if (kind === "imported") → if (kind === "imported" && repo.remote !== null)
it("ZV-IMPORTSOURCE: A one-time import links to its source and still offers to connect", () => {
  const entry = {
    remote: null,
    follows: "https://github.com/example/source.git",
    main: { branch: "main", head: null, movedAt: null, movedBy: null },
  };
  const state = repoState(entry, { apps: null, orgName: undefined, now: NOW });
  expect(state.destination?.href).toBe("https://github.com/example/source");
  expect(state.fix).toBe("connect");
  expect(remotePageOf(entry)).toBe(state.destination?.href);
});

const stoppedRemote = {
  url: "https://github.com/krls2020/jouda.git",
  repositoryId: "1",
  keptAt: "2026-12-20T10:00:00.000Z",
  keptBy: "u-ada",
  expiresAt: null,
  invalidSince: "2026-12-20T10:00:00.000Z",
  via: "app",
  githubAppId: 5,
} as const;
const appsSeeing = (repositories: ReadonlyArray<{ readonly fullName: string }>) => ({
  apps: [{ appId: 5, name: "Zerops Mate" }],
  installations: [{ appId: 5, account: "KRLS2020", standing: "accepted", repositories }],
});
const lineOf = (apps: ReturnType<typeof appsSeeing>) =>
  repoState(
    {
      remote: stoppedRemote as never,
      main: { branch: "main", head: null, movedAt: null, movedBy: null },
    },
    { apps, orgName: "Acme", now: NOW },
  ).line;

// witness: packages/client-runtime/src/zerops/repoState.ts |           : unseen →           : false
it("ZV-APP-UNSEEN: An app remote stopped on an account where the app is installed but no longer sees the repository says the app may no longer see it, and GitHub's refusal stays the words where it still lists it; breaks: the person reads 'GitHub refused the app's access' and looks for a broken install instead of the repository dropped from its Repository access (audit 22)", () => {
  expect(lineOf(appsSeeing([{ fullName: "krls2020/other" }]))).toBe(
    "Stopped Dec 20 · Zerops Mate on krls2020 may no longer see krls2020/jouda",
  );
  expect(lineOf(appsSeeing([{ fullName: "KRLS2020/jouda" }]))).toBe(
    "Stopped Dec 20 · GitHub refused Zerops Mate's access",
  );
});

// witness: packages/client-runtime/src/zerops/repoState.ts | case "content_refused": → case "content_refused_unsaid":
it("ZV-PAUSED-CONTENT: A connected repository whose code HQ's Git refused says the code on GitHub is the cause and offers Check again; breaks: the person reads only that Mate stopped pushing and looks for a broken connection", () => {
  const paused = repoState(
    {
      remote: { ...stoppedRemote, invalidSince: null, pauseReason: "content_refused" } as never,
      main: { branch: "main", head: null, movedAt: null, movedBy: null },
    },
    { apps: appsSeeing([{ fullName: "KRLS2020/jouda" }]), orgName: "Acme", now: NOW },
  );
  expect(paused.line).toBe(
    "Paused · Mate can't take in the code on GitHub: a file there is too large or damaged",
  );
  expect(paused.fix).toBe("check");
});

// witness: packages/client-runtime/src/zerops/repoState.ts | remote != null && remote.via === "app" && remote.invalidSince === null → remote != null
it("ZV-TOKEN-NOT-SYNCED: A repository connected with a token never reads in sync, for HQ keeps only an app's in step, and one an app connected reads Pushing main until HQ recorded a copy; breaks: a token's repository reads In sync for good while nothing is pushed there", () => {
  const main = { branch: "main", head: null, movedAt: null, movedBy: null };
  const app = { ...stoppedRemote, invalidSince: null } as const;
  const token = { ...app, via: "token", githubAppId: null } as const;
  const soon = "2026-12-24T12:00:00.000Z";
  const synced = { syncedAt: "2026-12-21T11:56:00.000Z", divergedSince: null };
  const said = (remote: object, mirror: typeof synced | null) => {
    const repo = { remote: remote as never, mirror, main };
    const { line, tone, fix } = repoState(repo, { apps: null, orgName: undefined, now: NOW });
    return [line, tone, fix, remoteSyncedAt(repo)];
  };
  expect({
    token: said(token, null),
    expiring: said({ ...token, expiresAt: soon }, null),
    fresh: said(app, null),
    copied: said(app, synced),
  }).toEqual({
    token: [
      "Connected with a token · only a Git Stage or Production pushes there",
      "quiet",
      null,
      undefined,
    ],
    expiring: [
      "Connected with a token that expires Dec 24 · only a Git Stage or Production pushes there",
      "quiet",
      "replace-token",
      undefined,
    ],
    fresh: ["Pushing main…", "busy", null, null],
    copied: ["In sync with main · pushed 4 minutes ago", "ok", null, synced.syncedAt],
  });
});
