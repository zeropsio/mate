import type { HqGitStageAccess } from "@t3tools/contracts";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import { NOW } from "./time.fixtures";

const syncedAt = new Date(NOW - 4 * 60_000).toISOString();

export const weather: RepoListEntry = {
  name: "weather",
  mainHead: null,
  updatedAt: syncedAt,
  remote: null,
};

const remote = {
  repositoryId: "1",
  keptAt: syncedAt,
  keptBy: "studio-viewer",
  expiresAt: null,
  invalidSince: null,
  via: "token",
  githubAppId: null,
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
  remote: { ...remote, url: "https://github.com/acme/harbor-api.git", invalidSince: syncedAt },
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

export const gitStageAccess = {
  repositories: [
    { repo: synced.name, access: "listed", readers: ["ada-git", "bo-git"] },
    { repo: syncing.name, access: "public", readers: [] },
    { repo: tokenRefused.name, access: "unavailable", readers: [] },
  ],
} as const satisfies HqGitStageAccess;
