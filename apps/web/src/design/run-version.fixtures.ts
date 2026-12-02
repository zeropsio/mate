import { runVersionLiterals as L } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import type { RunVersionDialogProps } from "~/components/zerops/RunVersionDialog";

const shared = {
  groupId: L.change.appId,
  projectId: L.change.mateProjectId,
  mateName: "Wren",
  version: L.version,
  viewerId: L.running.person,
  warnings: [] as const,
  runs: [] as const,
};

const press = {
  change: L.starting.change,
  version: L.starting.version,
  builtTree: L.starting.commit,
  person: L.starting.person,
  origin: L.starting.origin,
  before: [],
  request: "start-colours",
};
const starting = { kind: "starting", press, runId: L.starting.id, seen: true } as const;

const [dev] = L.pools;
const [footer, , layout] = dev.holders;
const full = {
  ...shared,
  viewerId: L.otherRun.person,
  runs: [L.otherRun],
  holderReads: {
    runTitles: { [L.otherRun.id]: "Layout" },
    leases: [
      {
        pool: dev.pool,
        alias: footer.alias,
        branch: footer.branch,
        repo: `https://hq.example.com/git/${L.change.appId}/${L.change.repo}`,
      },
    ],
    drafts: [
      {
        appId: L.change.appId,
        repo: L.change.repo,
        branch: footer.branch,
        title: "Footer",
        authorUserId: L.running.person,
      },
    ],
    nameOf: (id: string) => (id === L.running.person ? "Dana" : undefined),
  },
} satisfies Omit<RunVersionDialogProps, "state">;

export const runVersionFixtures = {
  "H-confirm": {
    ...shared,
    state: { kind: "confirm", check: L.check },
    warnings: [
      { kind: "today" },
      {
        kind: "service-changed",
        then: L.version.snapshot.services[0]!,
        now: L.check.snapshot.services[0]!,
      },
      { kind: "dependencies" },
    ],
  },
  "H-starting": {
    ...shared,
    state: starting,
    runs: [L.starting],
  },
  "H-requested": { ...shared, state: { kind: "starting", press } },
  "H-reserving": { ...shared, state: starting, runs: [{ ...L.starting, phase: "place" }] },
  "H-running": {
    ...shared,
    state: { kind: "running", runId: L.running.id },
    runs: [L.running],
  },
  "H-failed": {
    ...shared,
    state: { kind: "failed", reason: L.failed.reason },
    runs: [L.failed],
  },
  "H-full": {
    ...full,
    state: { kind: "full", pools: [{ ...dev, capacity: 2, holders: [footer, layout] }] },
  },
  "H-full-freed": {
    ...full,
    state: {
      kind: "full",
      placeFreed: true,
      pools: [{ ...dev, capacity: 2, free: 1, holders: [footer] }],
    },
    runs: [],
  },
} satisfies Record<string, RunVersionDialogProps>;
