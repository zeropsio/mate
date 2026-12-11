import { expect, it } from "vite-plus/test";

import {
  CODE_IN_POOL_LINE,
  type GitCheckoutState,
  gitBlock,
  gitCheckoutHostnames,
  gitEmptyLine,
  mateChangeIn,
} from "./gitTab.ts";
import type { FlowPullRequest } from "./projectFlow.ts";

const change = (
  overrides: Partial<FlowPullRequest> & { readonly number: number },
): FlowPullRequest => ({
  repos: [{ repo: "webdev" }],
  title: `Change ${overrides.number}`,
  kind: "code",
  mateProjectId: "mate-1",
  url: undefined,
  merged: false,
  mergedAt: undefined,
  baseBranch: "main",
  line: "",
  updatedAt: undefined,
  ...overrides,
});

// witness: packages/client-runtime/src/zerops/gitTab.ts | return change.repos.find((entry) => leaseOfRepository(lease.repo, entry.url)); → return change.repos[0];
it("ZV137: A lease-bound thread reads that lease's repository and, on its branch, only that repository's change, never another application's change on the same branch name", () => {
  const lease = {
    alias: "webpool-1",
    pool: "webpool",
    branch: "feat/invoices",
    repo: "https://hq.example.test/git/org-1/app-1/webdev",
  };
  const pullRequests = [
    change({
      number: 4,
      branch: "feat/invoices",
      repos: [{ repo: "webdev", url: "https://hq.example.test/git/app-1/webdev" }],
    }),
    change({
      number: 9,
      branch: "feat/invoices",
      repos: [{ repo: "webdev", url: "https://hq.example.test/git/app-2/webdev" }],
    }),
    change({
      number: 11,
      branch: "feat/other",
      repos: [{ repo: "webdev", url: "https://hq.example.test/git/app-1/webdev" }],
    }),
  ];
  expect(mateChangeIn({ pullRequests, merged: [] }, "mate-1", "webpool-1", [lease])?.number).toBe(
    4,
  );
});

// witness: packages/client-runtime/src/zerops/gitTab.ts | if (!checkout.hasUpstream || checkout.aheadCount > 0) return "unpushed"; → if (!checkout.hasUpstream) return "unpushed";
it("ZV138: The Git tab offers Push for an unpushed branch or commits ahead, Update from main only once nothing is left to push, and nothing for a pushed branch without a change or with a merged change", () => {
  const checkout = (
    aheadCount: number,
    behindCount: number,
    hasUpstream: boolean,
  ): GitCheckoutState => ({
    read: true,
    repository: "webdev",
    isRepo: true,
    hasRemote: true,
    headRef: "feat/x",
    aheadCount,
    behindCount,
    hasUpstream,
    changed: [],
  });
  const offered = (state: GitCheckoutState, current: FlowPullRequest | undefined) =>
    gitBlock({
      checkout: state,
      changes: { read: true, change: current },
      declarations: [],
      evidence: { remoteReachable: true },
    }).action?.kind;
  const merged = change({ number: 3, merged: true, mergedAt: "2026-11-01T08:00:00Z" });

  expect([
    offered(checkout(0, 0, false), undefined),
    offered(checkout(2, 3, true), undefined),
    offered(checkout(0, 3, true), undefined),
    offered(checkout(0, 0, true), undefined),
    offered(checkout(0, 3, true), merged),
  ]).toEqual(["push", "push", "update-from-main", undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/gitTab.ts |     pools: poolHostnames(services), →     pools: [],
it("ZV-POOLSTAGE: A part whose code lives in a dev pool lists its stage as no checkout even while no envelope of the Mate is read, its pool paired by its stem whether or not the tier on main still names the dev service it retired, and the tab says the code is in the pool; breaks: an asleep or signed-out Mate's Code panel says Nothing committed yet under each stage while its chat says its branches are pushed", () => {
  const services = [
    { hostname: "webpool", type: "swarm@1", group: "infrastructure" },
    { hostname: "webstage", type: "alpine/nodejs@24", group: "runtimes" },
    { hostname: "zcp", type: "zcp@1", group: "infrastructure" },
  ] as const;
  // The tier on main from before the part moved to its pool: its dev service is gone.
  const retired = [
    "services:",
    "  - hostname: webdev",
    "    type: nodejs@24",
    "    buildFromGit: https://example.com/web",
    "  - hostname: webstage",
    "    type: nodejs@24",
    "    buildFromGit: https://example.com/web",
  ].join("\n");
  expect([
    gitCheckoutHostnames(services),
    gitCheckoutHostnames(services, retired),
    gitEmptyLine(services, undefined),
  ]).toEqual([[], [], CODE_IN_POOL_LINE]);
});
