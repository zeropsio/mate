import { gitOverview } from "./gitOverview.ts";
import { RepoListEntry } from "@t3tools/shared/hqChanges";
import * as Schema from "effect/Schema";
import { repositoryLinesOf } from "../data/projections/project/repositoryLines.ts";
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

const reading = (word: string, may: readonly object[] = []) => ({
  stands: {
    word,
    label: "Connection",
    line: "A later answer.",
    tone: "warning",
    moving: false,
    since: null,
    seen: null,
  },
  turn: "structure-writers",
  githubAppId: "31",
  installationId: "124",
  account: null,
  may,
});
const repo = (connection: unknown) =>
  Schema.decodeUnknownSync(RepoListEntry)({
    name: "web",
    role: "project",
    mainHead: null,
    updatedAt: stoppedRemote.keptAt,
    main: { branch: "main", head: null, movedAt: null, movedBy: null },
    remote: { ...stoppedRemote, url: "https://github.com/o/web.git", invalidSince: null },
    mirror: { syncedAt: stoppedRemote.keptAt, divergedSince: null },
    connection,
  });
const context = { apps: null, orgName: undefined, now: NOW, offered: true };

// witness: packages/client-runtime/src/zerops/repoConnection.ts | case "catching_up": → case "caught_up":
it("ZV-CONNECTION: Code and the repository show the same current connection even after an earlier copy", () => {
  const cases = {
    catching_up: "catching up",
    mate_only: "keeps the code",
    brought_in: "once",
    connecting: "connecting",
    app_forgotten: "removed",
    not_installed: "cannot find",
    not_accepted: "must accept",
    out_of_reach: "cannot see",
    archived: "archived o/web",
    suspended: "suspended",
    unsealed: "set up",
    replaced: "different repository",
    both_moved: "each have commits",
    held_for_release: "Production",
    main_refused: "push of main",
    refused: "request",
    content_refused: "files",
    silent: "cannot reach",
    own_trouble: "behind GitHub",
    copying: "first time",
    in_step: "in sync",
    token_refused: "saved token",
    token_expired: "expired",
    token: "Git stage",
    unknown: "still allows",
    later: "A later answer.",
  };
  for (const [word, fragment] of Object.entries(cases)) {
    const answer = reading(word);
    const entry = repo(
      word === "catching_up"
        ? {
            ...answer,
            turn: "nobody",
            stands: { ...answer.stands, tone: "info", moving: true },
          }
        : answer,
    );
    const state = repoState(entry, context);
    expect(state.line, word).toContain(fragment);
    expect(repositoryLinesOf([{ ...entry, github: null }], context).lines[0]?.text).toBe(
      state.line,
    );
  }
});

// witness: packages/client-runtime/src/zerops/repoConnection.ts | if (offer.not !== undefined) { → if (offer.not === "unread") {
it("ZV-READER: A missing answer keeps the old actions and only understood explicit offers survive a new answer", () => {
  const entry = repo(reading("not_installed"));
  const stopped = { ...entry.remote!, invalidSince: stoppedRemote.keptAt };
  const fix = (connection: unknown) =>
    repoState({ ...repo(connection), remote: stopped }, context).fix;
  expect(
    fix(
      reading("not_installed", [{ act: "install", not: "not_structure_writer", line: "Denied." }]),
    ),
  ).toBeNull();
  expect(fix(null)).toBeNull();
  expect(fix({ may: [{ act: "disconnect" }] })).toBeNull();
  expect(fix(reading("later", [{ act: "later" }]))).toBeNull();
  expect(fix(reading("later", [{ act: "check" }]))).toBeNull();
  expect(fix({ ...reading("later", [{ act: "check", basis: "7821" }]), turn: "later" })).toBe(
    "check",
  );
  expect(repoState({ remote: stopped, main: entry.main }, context).fix).toBe("reconnect");
});

// witness: packages/client-runtime/src/zerops/repoConnection.ts | "accept-installation": "Accept installation", → "accept-installation": "Resume installation",
it("ZV-REMEDY: Missing, waiting, suspended and archived connections offer their own repairs even before the app list arrives", () => {
  for (const [word, act, label] of [
    ["not_installed", "install", "Install"],
    ["not_accepted", "accept-installation", "Accept installation"],
    ["suspended", "resume-installation", "Resume installation"],
    ["archived", "unarchive", "Unarchive on GitHub"],
  ] as const) {
    const entry = repo(reading(word, [{ act }, { act: "disconnect" }]));
    const line = repositoryLinesOf([{ ...entry, github: null }], context).lines[0];
    expect(line?.fix).toEqual({ kind: act, label, offered: true });
  }
});

// witness: packages/client-runtime/src/zerops/gitOverview.ts | ...(connection === undefined ? {} : { connection }), → ...(remote === undefined ? { connection } : {}),
it("ZV-GITCONNECTION: The Git overview keeps a connection problem beside the repository that has it", () => {
  const entry = repo(reading("not_installed"));
  const [app] = gitOverview({
    apps: [{ appId: "a", name: "app", changes: [], repositories: [entry] }],
    mateName: () => undefined,
  });
  expect(app?.repositories[0]?.facts?.connection).toEqual(entry.connection);
});

// witness: packages/client-runtime/src/zerops/repoState.ts | pressedState(repo, context.press) ?? repoAnswer(repo, context) → repoAnswer(repo, context) ?? pressedState(repo, context.press)
it("ZV-PRESSED: A repository being connected or disconnected says so while the press is on its way, whatever HQ last said of its connection; breaks: Disconnect leaves the row reading In sync with no presses, as if nothing was pressed", () => {
  const pressed = (press: "connecting" | "disconnecting") =>
    repoState(repo(reading("in_step")), { apps: null, orgName: undefined, now: NOW, press });
  for (const [press, line] of [
    ["connecting", "Connecting…"],
    ["disconnecting", "Disconnecting…"],
  ] as const) {
    const state = pressed(press);
    expect(state).toMatchObject({ line, tone: "busy", fix: null });
    expect(state.connection).toBeUndefined();
    expect(state.destination?.href).toContain("github.com");
  }
});
