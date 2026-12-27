import type { HqGitStageAccess } from "@t3tools/contracts";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import { NOW } from "./time.fixtures";

const syncedAt = new Date(NOW - 4 * 60_000).toISOString();

export const weather: RepoListEntry = {
  role: "project",
  name: "weather",
  mainHead: null,
  updatedAt: syncedAt,
  remote: null,
  main: { branch: "main", head: null, movedAt: null, movedBy: null },
};

const remote = {
  repositoryId: "1",
  keptAt: syncedAt,
  keptBy: "studio-viewer",
  expiresAt: null,
  invalidSince: null,
  via: "app",
  githubAppId: 7,
} as const;

export const synced = {
  ...weather,
  name: "harbor-web",
  remote: { ...remote, url: "https://github.com/acme/harbor-web.git" },
  mirror: { syncedAt, divergedSince: null },
} satisfies RepoListEntry;

export const tokenRefused = {
  ...synced,
  name: "harbor-api",
  remote: {
    ...remote,
    url: "https://github.com/acme/harbor-api.git",
    via: "token",
    githubAppId: null,
    invalidSince: syncedAt,
  },
} satisfies RepoListEntry;

/** Connected with a token: only a Git Stage or Production pushes there, so HQ keeps no copy in step. */
export const tokenConnected = {
  ...weather,
  name: "harbor-tools",
  remote: {
    ...remote,
    url: "https://github.com/acme/harbor-tools.git",
    via: "token",
    githubAppId: null,
  },
} satisfies RepoListEntry;

export const syncing = {
  ...synced,
  name: "harbor-docs",
  remote: { ...remote, url: "https://github.com/acme/harbor-docs.git" },
  mirror: { syncedAt: null, divergedSince: null },
} satisfies RepoListEntry;

export const diverged = {
  ...synced,
  mirror: { syncedAt, divergedSince: syncedAt },
} satisfies RepoListEntry;

/**
 * Repositories as HQ lists them with their storage: production's 1.68 GiB repository, a new
 * application's empty one (billed the smallest quota) and one at 4.71 GiB of its 5 GiB cap.
 */
export const sized = {
  ...synced,
  usedBytes: 1_802_295_047,
  capGiB: 5,
  billedGiB: 2,
  priceUsdPer30Days: 0.04,
} satisfies RepoListEntry;

export const emptyRepository = {
  ...weather,
  name: "harbor-infra",
  usedBytes: 0,
  capGiB: 5,
  billedGiB: 1,
  priceUsdPer30Days: 0.02,
} satisfies RepoListEntry;

export const nearlyFull = {
  ...weather,
  name: "harbor-media",
  usedBytes: 5_057_323_827,
  capGiB: 5,
  billedGiB: 5,
  priceUsdPer30Days: 0.1,
} satisfies RepoListEntry;

export const gitStageAccess = {
  repositories: [
    { repo: synced.name, access: "listed", readers: ["ada-git", "bo-git"] },
    { repo: syncing.name, access: "public", readers: [] },
    { repo: tokenRefused.name, access: "unavailable", readers: [] },
  ],
} as const satisfies HqGitStageAccess;

const lostRemote = { ...remote, invalidSince: syncedAt } as const;

export const archived = {
  ...synced,
  name: "harbor-legacy",
  remote: {
    ...lostRemote,
    url: "https://github.com/acme/harbor-legacy.git",
    githubState: "archived",
  },
} satisfies RepoListEntry;

export const gone = {
  ...synced,
  name: "harbor-old",
  remote: { ...lostRemote, url: "https://github.com/acme/harbor-old.git", githubState: "gone" },
} satisfies RepoListEntry;

export const productionBranch = {
  ...synced,
  name: "harbor-shop",
  remote: {
    ...remote,
    url: "https://github.com/acme/harbor-shop.git",
    githubState: "present",
    pauseReason: "production_branch",
  },
} satisfies RepoListEntry;

export const mainRefused = {
  ...synced,
  name: "harbor-site",
  remote: {
    ...remote,
    url: "https://github.com/acme/harbor-site.git",
    githubState: "present",
    pauseReason: "main_refused",
  },
} satisfies RepoListEntry;
