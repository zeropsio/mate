import type { HqScope } from "@t3tools/shared/hqStream";

export const PROTOCOL_2_CORE = {
  protocol: 2,
  build: "core-2",
  autoUpdatePolicy: 1,
  agentUsage: 2,
} as const;
const AT = "2026-11-28T10:00:00Z";
const HEAD = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
export const CHANGE_LINK = { appId: "shop", repo: "web", number: 7 };
export const DRAFT_CHANGE = {
  ...CHANGE_LINK,
  mateProjectId: "mate-1",
  authorUserId: "user-1",
  branch: "mate/mate-1/7",
  title: "Update checkout",
  body: "Keep the address between steps.",
  state: "open",
  head: HEAD,
  mergedSha: null,
  landedHead: null,
  openedAt: AT,
  mergedAt: null,
  closedAt: null,
  updatedAt: AT,
  mergeability: "clean",
  behind: false,
  comments: 0,
  revision: { head: HEAD, text: "text-3", state: "ready" },
  versions: [],
  standing: { draft: { kind: "ready" }, change: null },
  may: ["accept", "drop"],
  asks: true,
};

export const LATER_DRAFT_CHANGE = {
  ...DRAFT_CHANGE,
  standing: { draft: { kind: "describing" }, change: null },
};

export const APPLICATION_DETAIL = { kind: "app-detail", appId: "shop" } as const;
export const NAVIGATION = { kind: "navigation" } as const;
export const INCARNATION = "hq-2";
export const scopeReady = (scope: HqScope, protocol = 2) => ({
  type: "scope-ready" as const,
  scope,
  incarnation: INCARNATION,
  revision: 1,
  core: { ...PROTOCOL_2_CORE, protocol },
});
