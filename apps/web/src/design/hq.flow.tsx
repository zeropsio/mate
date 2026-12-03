import { HqSettings } from "~/components/settings/HqSettings";

import states from "./hq.states";
import { defineFlow, type EvidenceFixture, type FlowEvidence } from "./mount";
import { settingsViewer } from "./settings.fixtures";

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = Baseline["rows"][number];

const orgId = settingsViewer.activeOrganization.id;
const policyScope = `hq:${orgId}:auto-update-policy` as const;
const revision = { kind: "hq", incarnation: "fixture", revision: 1 } as const;

function baseline(scope: Baseline["scope"], row: Row, generation = 0): Baseline {
  return {
    kind: "baseline-commit",
    scope,
    generation,
    via: "hq-stream",
    rows: [row],
    members: [row.id],
  };
}

const reads: ReadonlyArray<Commit> = [
  baseline(`hq:${orgId}:hq-organization`, {
    family: "hqOrganization",
    id: orgId,
    value: { build: "20261202T101500Z.123456abcdef" },
    revision,
  }),
  baseline(`hq:${orgId}:hq-status`, {
    family: "hqStatus",
    id: orgId,
    value: { parts: { db: "up", quarantined: [] } },
    revision,
  }),
  { kind: "stream", key: policyScope, now: 0, event: { kind: "demand", demanded: true } },
  { kind: "stream", key: policyScope, now: 0, event: { kind: "attempt" } },
  { kind: "stream", key: policyScope, now: 0, event: { kind: "handshake" } },
  baseline(
    policyScope,
    {
      family: "hqAutoUpdatePolicy",
      id: orgId,
      value: { orgId, enabled: true, revision: 1 },
      revision,
    },
    1,
  ),
  { kind: "stream", key: policyScope, now: 0, event: { kind: "baseline-committed" } },
];

function hq(evidence: FlowEvidence): EvidenceFixture<Record<string, never>> {
  return { kind: "evidence", props: {}, evidence };
}

export default defineFlow<(typeof states.states)[number], Record<string, never>>(states, {
  view: HqSettings,
  frame: "page",
  states: {
    default: hq({
      viewer: settingsViewer,
      account: { orgId, commits: [], arriving: reads },
    }),
    "read-only": hq({
      viewer: {
        ...settingsViewer,
        activeOrganization: { ...settingsViewer.activeOrganization, roleCode: "BASIC_USER" },
      },
      account: { orgId, commits: reads },
    }),
    waiting: hq({ viewer: settingsViewer, account: { orgId, commits: [] } }),
    "no-organization": hq({ viewer: { ...settingsViewer, activeOrganization: null } }),
  },
});
