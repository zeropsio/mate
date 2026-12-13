import { ZeropsUserId } from "@t3tools/contracts";
import type { HqRun, RepoListEntry } from "@t3tools/shared/hqChanges";

import type { EvidenceFixture, FlowEvidence } from "./mount";

/** Lark, the Mate of a made-up plant shop, whose own links are its main's previews. */
export const MATE_LINKS = { groupId: "shop", mateProjectId: "p-lark", name: "Lark" } as const;

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = Baseline["rows"][number];

const orgId = "mate-links-fixture";
const at = "2026-12-13T09:00:00Z";
const hqRevision = { kind: "hq", incarnation: "mate-links-fixture", revision: 1 } as const;
const MAIN = "a".repeat(40);
const OLDER = "b".repeat(40);

const baseline = (scope: Baseline["scope"], rows: ReadonlyArray<Row>): Baseline => ({
  kind: "baseline-commit",
  scope,
  generation: 0,
  via: "hq-stream",
  members: rows.map(({ id }) => id),
  rows,
});

const repo = (name: string): RepoListEntry => ({
  role: "project",
  name,
  mainHead: MAIN,
  updatedAt: at,
  usedBytes: 1_000_000,
});

const main = (repo: string, part: string, state: HqRun["state"], commit = MAIN): HqRun => ({
  slot: "main",
  repo,
  part,
  host: part,
  commit,
  address: `https://${part}-1df2-3000.prg1.zerops.app`,
  state,
});

/** A Draft's dev copy: work in progress, which its task's card opens, never the Mate's links. */
const devCopy: HqRun = {
  slot: "dev",
  repo: "app",
  part: "appstage",
  host: "appdev",
  change: 12,
  commit: null,
  address: "https://appdev-1df2-3000.prg1.zerops.app",
  state: "running",
};

const evidence = (runs: ReadonlyArray<HqRun>): FlowEvidence => ({
  viewer: {
    user: { id: ZeropsUserId.make("mate-links-viewer"), email: "viewer@example.test" },
    activeOrganization: {
      id: orgId,
      name: "Acme",
      membershipId: "mate-links-member",
      roleCode: "OWNER",
      canCreateProjects: true,
    },
  },
  account: {
    orgId,
    commits: [
      baseline(`hq:${orgId}:hq-mate-parts`, [
        {
          family: "mateParts",
          id: MATE_LINKS.mateProjectId,
          revision: hqRevision,
          value: { everSignedIn: {}, runs: { at, runs: [devCopy, ...runs] } },
        },
      ]),
      baseline(`hq:${orgId}:hq-app-detail:${MATE_LINKS.groupId}`, [
        {
          family: "hqAppDetail",
          id: `${MATE_LINKS.groupId}/repos`,
          revision: hqRevision,
          value: { kind: "repos", value: [repo("app"), repo("api")] },
        },
      ]),
    ],
  },
});

const fixture = (runs: ReadonlyArray<HqRun>): EvidenceFixture<Record<string, never>> => ({
  kind: "evidence",
  props: {},
  evidence: evidence(runs),
});

export const mateLinksFixtures = {
  "main-running": fixture([main("app", "appstage", "running")]),
  // Main moved on: the preview still serves the older main while it builds the new one.
  "main-building": fixture([main("app", "appstage", "running", OLDER)]),
  "main-failed": fixture([main("app", "appstage", "failed")]),
  "two-parts": fixture([
    main("app", "appstage", "running"),
    main("api", "apistage", "building", OLDER),
  ]),
  "no-main": fixture([]),
};
