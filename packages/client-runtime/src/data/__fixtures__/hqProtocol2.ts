import type { HqScope } from "@t3tools/shared/hqStream";

export const PROTOCOL_2_CORE = {
  protocol: 2,
  build: "core-2",
  autoUpdatePolicy: 1,
  agentUsage: 2,
} as const;
const AT = "2026-11-28T10:00:00Z";
/** The Draft fixture's head in its one repository, `web`. */
export const HEAD = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
export const CHANGE_LINK = { appId: "shop", number: 7 };

/** Expected decoded Change fields from a capture that predates the removal of its null receipt. */
export function expectedChangeRecord(value: unknown): unknown {
  if (
    typeof value !== "object" ||
    value === null ||
    !("receipt" in value) ||
    value.receipt !== null
  ) {
    return value;
  }
  const { receipt: _receipt, ...change } = value;
  return change;
}
export const DRAFT_PIN = { expectedHeads: { web: HEAD }, expectedText: "text-3" };
export const VERSION_PIN = { expectedVersion: 2 };
export const MERGE_RECIPIENT = { ...VERSION_PIN, userId: "user-9" };

const changeRepo = {
  repo: "web",
  head: HEAD,
  mergedSha: null,
  landedHead: null,
  mergeability: "clean",
  behind: false,
};
const changeRecord = {
  ...CHANGE_LINK,
  repos: [changeRepo],
  mateProjectId: "mate-1",
  authorUserId: "user-1",
  title: "Update checkout",
  body: "Keep the address between steps.",
  state: "open",
  openedAt: AT,
  mergedAt: null,
  closedAt: null,
  updatedAt: AT,
  comments: 0,
  versions: [],
};

export const DRAFT_CHANGE = {
  ...changeRecord,
  branch: "mate/mate-1/7",
  revision: { heads: { web: HEAD }, text: "text-3", state: "ready" },
  standing: { draft: { kind: "ready" }, change: null },
  may: ["accept", "drop"],
  asks: true,
};

export const LATER_DRAFT_CHANGE = {
  ...DRAFT_CHANGE,
  standing: { draft: { kind: "describing" }, change: null },
};

const groupChange = {
  ...changeRecord,
  repos: [
    {
      ...changeRepo,
      repo: "group",
      mergedSha: "cccccccccccccccccccccccccccccccccccccccc",
      landedHead: HEAD,
    },
  ],
  number: 8,
  state: "merged",
  mergedAt: AT,
  standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
  may: [],
  asks: false,
};

const acceptance = { acceptanceId: "acceptance-3", buildId: "build-4" };
const stop = { buildId: "build-4", state: "stopped" };
const rebuild = { buildId: "build-5" };
const merge = {
  merge: {
    id: "merge-6",
    version: 2,
    by: "user-9",
    state: "claimed",
    repos: [{ repo: "web", via: "github", state: "claimed" }],
  },
};
const ask = { asked: { userId: "user-9", at: AT } };
const takeBack = { asked: null };

export const CHANGE_PRESSES = {
  accept: {
    method: "POST",
    path: "accept",
    pin: { ...DRAFT_PIN, wish: "change" as const },
    status: 202,
    body: acceptance,
  },
  acceptAndMerge: {
    method: "POST",
    path: "accept",
    pin: { ...DRAFT_PIN, wish: "merge" as const },
    status: 202,
    body: acceptance,
  },
  notNow: { method: "POST", path: "not-now", pin: VERSION_PIN, status: 204, body: undefined },
  tryAgain: { method: "POST", path: "try-again", pin: {}, status: 204, body: undefined },
  stop: {
    method: "POST",
    path: "stop",
    pin: { ...DRAFT_PIN, buildId: "build-4" },
    status: 200,
    body: stop,
  },
  stopRebuild: {
    method: "POST",
    path: "stop",
    pin: { ...VERSION_PIN, buildId: "build-4" },
    status: 200,
    body: stop,
  },
  rebuild: { method: "POST", path: "rebuild", pin: VERSION_PIN, status: 202, body: rebuild },
  merge: { method: "POST", path: "merge", pin: VERSION_PIN, status: 202, body: merge },
  mergeRecipe: {
    method: "POST",
    path: "merge",
    link: { ...CHANGE_LINK, number: 8 },
    pin: { expectedHead: HEAD },
    status: 200,
    body: { ...groupChange, deploys: { jobs: [], note: null } },
    result: { made: groupChange, deploys: { jobs: [], note: null } },
  },
  ask: { method: "POST", path: "merge-ask", pin: MERGE_RECIPIENT, status: 200, body: ask },
  takeBack: { method: "DELETE", path: "merge-ask", pin: VERSION_PIN, status: 200, body: takeBack },
  sendBack: {
    method: "POST",
    path: "send-back",
    pin: { note: "Keep the old prices on the menu." },
    status: 202,
    body: {},
  },
};

export const CHANGE_REFUSALS = {
  revision_moved: {
    press: "accept",
    status: 409,
    body: { code: "revision_moved", reason: "revision_moved" },
  },
  invalid: { press: "accept", status: 400, body: { code: "invalid" } },
  session_required: { press: "merge", status: 401, body: { code: "session_required" } },
  app_not_found: { press: "accept", status: 404, body: { code: "app_not_found" } },
  change_not_found: { press: "accept", status: 404, body: { code: "change_not_found" } },
  build_not_found: { press: "stop", status: 404, body: { code: "build_not_found" } },
  too_large: { press: "merge", status: 413, body: { code: "too_large", limit: 300, size: 400 } },
  not_your_change: {
    press: "takeBack",
    status: 403,
    body: { code: "forbidden", reason: "not_your_change" },
  },
  not_your_mate: {
    press: "tryAgain",
    status: 403,
    body: { code: "forbidden", reason: "not_your_mate" },
  },
  not_author_or_admin: {
    press: "stopRebuild",
    status: 403,
    body: { code: "forbidden", reason: "not_author_or_admin" },
  },
  not_app_developer: {
    press: "merge",
    status: 403,
    body: { code: "forbidden", reason: "not_app_developer" },
  },
  not_app_merger: {
    press: "merge",
    status: 403,
    body: { code: "forbidden", reason: "not_app_merger" },
  },
  not_active_member: {
    press: "merge",
    status: 403,
    body: { code: "forbidden", reason: "not_active_member" },
  },
  revision_not_ready: {
    press: "accept",
    status: 409,
    body: { code: "conflict", reason: "revision_not_ready" },
  },
  change_not_open: {
    press: "takeBack",
    status: 409,
    body: { code: "conflict", reason: "change_not_open" },
  },
  acceptance_open: {
    press: "accept",
    status: 409,
    body: { code: "conflict", reason: "acceptance_open" },
  },
  build_open: { press: "accept", status: 409, body: { code: "conflict", reason: "build_open" } },
  change_merging: {
    press: "rebuild",
    status: 409,
    body: { code: "conflict", reason: "change_merging" },
  },
  mate_gone: { press: "accept", status: 409, body: { code: "conflict", reason: "mate_gone" } },
  preview_not_showing_version: {
    press: "rebuild",
    status: 409,
    body: { code: "conflict", reason: "preview_not_showing_version" },
  },
  build_not_passed: {
    press: "merge",
    status: 409,
    body: { code: "conflict", reason: "build_not_passed" },
  },
  conflict: { press: "merge", status: 409, body: { code: "conflict", reason: "conflict" } },
  empty: { press: "merge", status: 409, body: { code: "conflict", reason: "empty" } },
  already_merged: {
    press: "merge",
    status: 409,
    body: { code: "conflict", reason: "already_merged" },
  },
  unrelated: { press: "merge", status: 409, body: { code: "conflict", reason: "unrelated" } },
  no_change: { press: "merge", status: 409, body: { code: "conflict", reason: "no_change" } },
  github_no_pull: {
    press: "merge",
    status: 409,
    body: { code: "conflict", reason: "github_no_pull" },
  },
  github_branch_not_in_step: {
    press: "merge",
    status: 409,
    body: { code: "conflict", reason: "github_branch_not_in_step" },
  },
  github_closed: {
    press: "merge",
    status: 409,
    body: { code: "conflict", reason: "github_closed" },
  },
  github_wrong_base: {
    press: "merge",
    status: 409,
    body: { code: "conflict", reason: "github_wrong_base" },
  },
  github_checks_required: {
    press: "merge",
    status: 409,
    body: { code: "conflict", reason: "github_checks_required" },
  },
  github_review_required: {
    press: "merge",
    status: 409,
    body: { code: "conflict", reason: "github_review_required" },
  },
  head_moved: {
    press: "mergeRecipe",
    status: 409,
    body: { code: "conflict", reason: "head_moved" },
  },
  main_moved: {
    press: "mergeRecipe",
    status: 409,
    body: { code: "conflict", reason: "main_moved" },
  },
  github_blocked: {
    press: "mergeRecipe",
    status: 409,
    body: { code: "conflict", reason: "github_blocked" },
  },
  github_refused: {
    press: "mergeRecipe",
    status: 409,
    body: { code: "conflict", reason: "github_refused" },
  },
  github_unreachable: {
    press: "mergeRecipe",
    status: 409,
    body: { code: "conflict", reason: "github_unreachable" },
  },
  recipe_validation_invalid: {
    press: "mergeRecipe",
    status: 409,
    body: { code: "conflict", reason: "recipe_validation_invalid" },
  },
  recipe_validation_unavailable: {
    press: "mergeRecipe",
    status: 409,
    body: { code: "conflict", reason: "recipe_validation_unavailable" },
  },
  ask_not_needed: {
    press: "ask",
    status: 409,
    body: { code: "conflict", reason: "ask_not_needed" },
  },
  recipient_cannot_merge: {
    press: "ask",
    status: 409,
    body: { code: "conflict", reason: "recipient_cannot_merge" },
  },
} as const satisfies Record<
  string,
  { press: keyof typeof CHANGE_PRESSES; status: number; body: object }
>;

export const APPLICATION_DETAIL = { kind: "app-detail", appId: "shop" } as const;
export const HQ_STANDING_UNAVAILABLE = { status: 503, body: { code: "zerops_unanswered" } };
export const NAVIGATION = { kind: "navigation" } as const;
export const scopeReady = (scope: HqScope, protocol = 2) => ({
  type: "scope-ready" as const,
  scope,
  core: { ...PROTOCOL_2_CORE, protocol },
});
