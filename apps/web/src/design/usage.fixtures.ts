import { EnvironmentId, type UsageReport } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { UsagePage } from "~/components/usage/UsagePage";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import {
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureOrg,
  zeropsProject,
} from "./project-page.fixtures";
import type states from "./usage.states";

type Props = ComponentProps<typeof UsagePage>;
type Report = Omit<UsageReport, "query">;
type Group = UsageReport["groups"][number];
type Groups = NonNullable<NonNullable<FlowEvidence["account"]>["usageGroups"]>;

const NANOS = 1_000_000_000;
/** HQ's owner of an automated Mate's usage (`USAGE_AUTOMATED_OWNER`). */
const USAGE_AUTOMATED_OWNER = "automated";
const DAY_MS = 86_400_000;

/** Statistics of `tokens`, split as a coding agent's turns split them. */
function statistics(tokens: number, records: number, unknownComponents = 0): Group["totals"] {
  const cached = Math.round(tokens * 0.62);
  const uncached = Math.round(tokens * 0.24);
  const creation = Math.round(tokens * 0.06);
  return {
    tokens: String(tokens),
    uncachedInput: String(uncached),
    cachedInput: String(cached),
    cacheCreation: String(creation),
    output: String(tokens - cached - uncached - creation),
    reasoning: "0",
    records: String(records),
    unknownComponents: String(unknownComponents),
  };
}

function group(
  key: string,
  usd: number | null,
  tokens: number,
  records: number,
  facts: Partial<Pick<Group, "period" | "provider" | "model" | "unpricedModelEntries">> = {},
): Group {
  return {
    key,
    ...facts,
    totals: statistics(tokens, records),
    costUsdNanos: usd === null ? null : String(Math.round(usd * NANOS)),
  };
}

// Nina Hart reads; Ben Okoro and Iva Marek are her colleagues; Sol works on tasks for Plant shop.
const people = [
  ["usage-nina", "Nina Hart"],
  ["usage-ben", "Ben Okoro"],
  ["usage-iva", "Iva Marek"],
] as const;

interface Mate {
  readonly id: string;
  readonly name: string;
  readonly appId: string;
  readonly owner: string;
  readonly usd: number;
  readonly tokens: number;
  readonly turns: number;
}

const MATES: ReadonlyArray<Mate> = [
  {
    id: "lark",
    name: "Lark",
    appId: "plant",
    owner: "usage-nina",
    usd: 412.3,
    tokens: 1_620_000_000,
    turns: 1210,
  },
  {
    id: "moss",
    name: "Moss",
    appId: "museum",
    owner: "usage-nina",
    usd: 85.8,
    tokens: 301_000_000,
    turns: 240,
  },
  {
    id: "odin",
    name: "Odin",
    appId: "ferry",
    owner: "usage-ben",
    usd: 231.4,
    tokens: 902_000_000,
    turns: 690,
  },
  {
    id: "pip",
    name: "Pip",
    appId: "museum",
    owner: "usage-iva",
    usd: 104.12,
    tokens: 388_000_000,
    turns: 410,
  },
  {
    id: "sol",
    name: "Sol",
    appId: "plant",
    owner: USAGE_AUTOMATED_OWNER,
    usd: 8.98,
    tokens: 31_000_000,
    turns: 34,
  },
];

const APPS = [
  projectApp("plant", "Plant shop"),
  projectApp("ferry", "Ferry times"),
  projectApp("museum", "Museum guide"),
];

/** Thirty days of two agents' work, today's the last: what the bars draw and Day lists. */
const today = Date.UTC(
  new Date().getUTCFullYear(),
  new Date().getUTCMonth(),
  new Date().getUTCDate(),
);
const SHAPE = [
  12, 18, 9, 22, 31, 8, 4, 19, 27, 36, 24, 30, 11, 6, 28, 41, 38, 26, 33, 14, 9, 30, 44, 52, 39, 47,
  18, 12, 49, 58,
];
const SHAPE_SUM = SHAPE.reduce((sum, value) => sum + value, 0);

function periods(total: number, tokens: number): ReadonlyArray<Group> {
  return SHAPE.flatMap((weight, at) => {
    const period = new Date(today - (SHAPE.length - 1 - at) * DAY_MS).toISOString();
    const usd = (total * weight) / SHAPE_SUM;
    const used = Math.round((tokens * weight) / SHAPE_SUM);
    return [
      group(`${period}/claude`, usd * 0.71, Math.round(used * 0.74), weight * 3, {
        period,
        provider: "claude",
      }),
      group(`${period}/codex`, usd * 0.29, Math.round(used * 0.26), weight, {
        period,
        provider: "codex",
      }),
    ];
  });
}

function report(
  mates: ReadonlyArray<Mate>,
  {
    unpriced = 0,
    hidden = false,
    state = "complete",
  }: {
    readonly unpriced?: number;
    readonly hidden?: boolean;
    readonly state?: Report["state"];
  } = {},
): { readonly usageReport: Report; readonly usageGroups: Groups } {
  const usd = mates.reduce((sum, mate) => sum + mate.usd, 0);
  const tokens = mates.reduce((sum, mate) => sum + mate.tokens, 0);
  const turns = mates.reduce((sum, mate) => sum + mate.turns, 0);
  const cost = (value: number) => (hidden ? null : value);
  const usageReport: Report = {
    generation: { accounting: "1", access: "0".repeat(64), pricing: "design" },
    exactSince: new Date(today - 120 * DAY_MS).toISOString(),
    basis: "recorded-provider-usage-current-owner-and-app",
    state,
    coverage: mates.map((mate) => ({
      value: {
        state: "complete",
        since: new Date(today - 120 * DAY_MS).toISOString(),
        through: new Date(today).toISOString(),
        gaps: [],
      },
      deleted: false,
      projectId: `${mate.id}-project`,
      mateId: mate.id,
      appId: mate.appId,
      ownerUserId: mate.owner,
      label: mate.name,
      placement: "current",
    })),
    coverageMore: false,
    recordedSince: new Date(today - 120 * DAY_MS).toISOString(),
    ...(hidden ? {} : { nativeCosts: {} }),
    totals: statistics(tokens, turns),
    pricing: {
      basis: "automatic-api-equivalent-estimate",
      revision: "design",
      costUsdNanos: hidden ? null : String(Math.round(usd * NANOS)),
      pricedModelEntries: String(turns - unpriced),
      unpricedModelEntries: String(unpriced),
    },
    groups: [],
    groupsMore: false,
    detail: [],
    next: null,
  };
  const partial = unpriced > 0 ? { unpricedModelEntries: String(unpriced) } : {};
  return {
    usageReport,
    usageGroups: {
      mate: mates.map((mate) => group(mate.id, cost(mate.usd), mate.tokens, mate.turns)),
      provider: [
        group("claude", cost(usd * 0.71), Math.round(tokens * 0.74), Math.round(turns * 0.75), {
          provider: "claude",
          ...partial,
        }),
        group("codex", cost(usd * 0.29), Math.round(tokens * 0.26), Math.round(turns * 0.25), {
          provider: "codex",
        }),
      ],
      model: [
        group("opus", cost(usd * 0.58), Math.round(tokens * 0.6), Math.round(turns * 0.6), {
          provider: "claude",
          model: "claude-opus-4-5",
          ...partial,
        }),
        group("sonnet", cost(usd * 0.13), Math.round(tokens * 0.14), Math.round(turns * 0.3), {
          provider: "claude",
          model: "claude-sonnet-4-5",
        }),
        group("gpt", cost(usd * 0.29), Math.round(tokens * 0.26), Math.round(turns * 0.25), {
          provider: "codex",
          model: "gpt-5.2-codex",
        }),
      ],
      day: periods(hidden ? 0 : usd, tokens).map((row) =>
        hidden ? { ...row, costUsdNanos: null } : row,
      ),
      hour: [],
    },
  };
}

/** The organization as Nina Hart reads it: its projects, its Mates and their owners. */
function evidence(
  reading: { readonly usageReport: Report; readonly usageGroups: Groups } | null,
  roleCode = "OWNER",
): FlowEvidence {
  const base = projectEvidence({
    apps: APPS,
    placements: MATES.filter((mate) => mate.owner !== USAGE_AUTOMATED_OWNER).map((mate) =>
      matePlacement(mate.appId, `${mate.id}-project`, mate.name, {
        mine: mate.owner === "usage-nina",
        entry: mate.owner === "usage-nina" ? "operates" : "read_only",
        ownerUserId: mate.owner,
      }),
    ),
    projects: MATES.map((mate) => zeropsProject(`${mate.id}-project`, mate.name, ["mate"])),
    viewerId: "usage-nina",
    roleCode,
    commits: [
      projectFixtureBaseline(`zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`, [
        {
          family: "organizationMembers",
          id: projectFixtureOrg,
          revision: { kind: "zerops", version: 1 },
          value: people.map(([userId, fullName]) => ({
            id: userId === "usage-nina" ? "studio-membership" : `cu-${userId}`,
            userId,
            status: "ACTIVE",
            roleCode: userId === "usage-nina" ? roleCode : "DEVELOPER",
            user: { id: userId, fullName },
          })),
        },
      ]),
    ],
  });
  return {
    ...base,
    account: {
      ...base.account!,
      ...(reading === null ? {} : reading),
    },
  };
}

function fixture(
  reading: { readonly usageReport: Report; readonly usageGroups: Groups } | null,
  scope: Props["scope"] = {},
  roleCode?: string,
): EvidenceFixture<Props> {
  return {
    kind: "evidence",
    props: { scope, onScopeChange: () => {} },
    route: { path: "/usage", entry: "/usage" },
    evidence: evidence(reading, roleCode),
  };
}

const long: Mate = {
  id: "long",
  name: "A Mate whose name runs past the column it is given",
  appId: "plant",
  owner: "usage-ben",
  usd: 12_840.5,
  tokens: 48_000_000_000,
  turns: 18_402,
};

export const usageFixtures = {
  cost: fixture(report(MATES)),
  partial: fixture(report(MATES, { unpriced: 104, state: "partial" })),
  "costs-hidden": fixture(report(MATES, { hidden: true })),
  one: fixture(report(MATES.slice(0, 1))),
  "mate-scope": fixture(report(MATES.slice(2, 3)), { mate: EnvironmentId.make("odin") }),
  "long-names": fixture(report([...MATES, long])),
  reading: fixture(null),
  empty: fixture({
    usageReport: { ...report([]).usageReport, recordedSince: null },
    usageGroups: {},
  }),
  unavailable: fixture(report(MATES, { state: "unsupported-exact-boundary" })),
  "old-address": fixture(report(MATES), { legacyProject: "Plant shop" }),
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<Props>>;
