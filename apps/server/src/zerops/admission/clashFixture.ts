/** HQ's notice of a clash with `main`, and HQ's record of the change it is about, for the tests. */
import type { MateMessage } from "@t3tools/contracts";
import type { MateBranchChange } from "@t3tools/shared/hqChanges";

const head = "a".repeat(40);

export const clash = {
  id: "notice-1",
  chainId: "notice-1",
  hop: 0,
  kind: "notice",
  about: {
    appId: "app",
    repo: "web",
    number: 5,
    branch: "lending",
    head,
    conflict: { version: 1, paths: ["page.ts"] },
  },
  words: "The accepted version of #5 clashes with main.",
  sentAt: "2026-12-27T06:00:00.000Z",
} satisfies MateMessage;

/** Its Accepted version clashes, no Draft stands on it, and the merge of `main` is the Mate's. */
export const clashing: NonNullable<typeof MateBranchChange.Type.change> = {
  appId: "app",
  repos: [
    {
      repo: "web",
      head,
      mergedSha: null,
      landedHead: null,
      mergeability: "conflict",
      behind: true,
    },
  ],
  number: 5,
  mateProjectId: "mate",
  title: "Lending",
  body: "",
  state: "open",
  openedAt: "2026-12-27T05:00:00Z",
  mergedAt: null,
  closedAt: null,
  updatedAt: "2026-12-27T06:00:00Z",
  comments: 0,
  acceptedVersion: {
    number: 1,
    title: "Lending",
    acceptedAt: "2026-12-27T05:30:00Z",
    repos: [],
    text: "Lending",
    body: "",
    buildId: "b-1",
    latestBuildId: "b-1",
    snapshot: null,
  },
  standing: { draft: null, change: { kind: "conflict" } },
  may: [],
  asks: false,
  open: null,
  next: { who: "mate", move: "merge-main" },
};
