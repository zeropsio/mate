import { expect, it } from "vite-plus/test";

import { liveZerops } from "../__fixtures__/account.ts";
import { recordedValue } from "../__fixtures__/recorded.ts";
import {
  projectSpendFamily,
  projectSpendScope,
  type ProjectSpendValue,
} from "../families/projectSpend.ts";
import { organizationMonthSpendScope } from "../families/organizationMonthSpend.ts";
import {
  decodeAddonSpend,
  organizationAddonSpendScope,
  type OrganizationAddonSpendValue,
} from "../families/organizationAddonSpend.ts";
import { emptyAccount, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { UsageReport } from "@t3tools/contracts";
import { formatUsd } from "@t3tools/shared/usageFormat";

import {
  automatedSpendByMate,
  computeSpend,
  joinSpend,
  monthSpend,
  organizationSpendingOf,
  placeTotals,
  spendPartsOf,
  spendProjectIdsOf,
  spendState,
} from "./projectSpend.ts";
import { placeSpend } from "./place/index.ts";

const ORG = "acme";
/** Each Zerops project's own spend read, as billing answers it for that project alone. */
const spend = (
  days: Readonly<Record<string, Readonly<Record<string, number>>>>,
  value: Partial<ProjectSpendValue> = {},
): ReadonlyArray<AccountInput> =>
  Object.entries(days).map(([id, byDay]) => ({
    kind: "baseline-commit",
    scope: projectSpendScope(ORG, id),
    generation: 0,
    via: "zerops-read",
    members: [id],
    rows: [
      {
        family: "projectSpend",
        id,
        value: {
          lastDay: "2026-10-18",
          complete: true,
          byProject: { [id]: byDay },
          outsideProjects: {},
          byService: {},
          outsideServices: 0,
          names: {},
          ...value,
        },
        revision: { kind: "zerops", version: null },
      },
    ],
  }));
const derive = (inputs: ReadonlyArray<AccountInput>, projectIds: ReadonlyArray<string>) =>
  computeSpend.derive(
    readsOfState(inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount)),
    { orgId: ORG, projectIds },
  );

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | if (reading) return { kind: "reading" }; → if (reading && spends.length === 0) return { kind: "reading" };
it("PJ244: A project's compute spend adds the days of each of its Zerops projects' own reads, and reads on while one of them is unread; breaks: project spend shows a total before every read finishes", () => {
  const read = spend({
    "tea-prod": { "2026-10-18": 1.5, "2026-09-19": 0.25 },
    "tea-stage": { "2026-10-18": 0.5 },
  });
  const whole = derive(read, ["tea-prod", "tea-stage"]);
  expect({
    whole: whole.kind === "read" ? [whole.usd[0], whole.usd.at(-1), whole.days.at(-1)] : whole,
    unread: derive(read, ["tea-prod", "tea-raya"]).kind,
  }).toEqual({ whole: [0.25, 2, "2026-10-18"], unread: "reading" });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | if (!fact.value.complete) return { kind: "unknown" }; → if (!fact.value.complete && fact.value.byProject[id] === undefined) return { kind: "unknown" };
it("PJ22: A project whose billing answer came only in part has unknown spend, never zero and never the part as its whole, whether or not the part holds its rows; breaks: project spend shows a partial bill as the total", () => {
  const tea = spend({ "tea-prod": { "2026-10-18": 1.5 } });
  expect({
    leftOut: derive(
      [...tea, ...spend({ nextstore: {} }, { complete: false, byProject: {} })],
      ["tea-prod", "nextstore"],
    ).kind,
    part: derive(
      [...tea, ...spend({ nextstore: { "2026-10-18": 0.5 } }, { complete: false })],
      ["tea-prod", "nextstore"],
    ).kind,
  }).toEqual({ leftOut: "unknown", part: "unknown" });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | const devUsd = computersUsd + state.series.tokensUsd; → const devUsd = computersUsd;
it("PJ245: Each place's 30 days, each Stage and Production its project's compute and Dev its Mates' compute with every model token, add up to the Spend panel's figure, and no place has one while the panel's figure is unknown; breaks: the bands on Places add up to more or less than the Spend panel, or show $0.00 to a viewer billing refuses", () => {
  const parts = { production: ["prod"], stages: ["s1", "s2"], mates: ["m1", "m2"] };
  const compute = derive(
    spend({
      prod: { "2026-10-18": 10, "2026-10-01": 4.1 },
      s1: { "2026-10-18": 3 },
      s2: { "2026-10-17": 3.2 },
      m1: { "2026-10-18": 1.5 },
      m2: {},
    }),
    spendProjectIdsOf(parts),
  );
  if (compute.kind !== "read") throw new Error("every project is read");
  const series = joinSpend(compute, new Map([["2026-10-18", 2.25]]), "2026-10-18");
  const places = placeTotals(parts, compute, { kind: "loaded", series });
  expect({
    places,
    total: series.amount,
    projects: compute.byProjectUsd,
    refused: placeTotals(parts, compute, { kind: "unknown" }),
  }).toEqual({
    places: {
      devCents: { total: 375, computers: 150, tokens: 225 },
      split: [
        { label: "Production", amount: "$14.10" },
        { label: "Stages", amount: "$6.20" },
        { label: "Mates", amount: "$3.75" },
      ],
    },
    total: "$24.05",
    projects: { prod: 14.1, s1: 3, s2: 3.2, m1: 1.5, m2: 0 },
    refused: undefined,
  });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | if (projects === undefined) return undefined; → if (projects === undefined) return { production: [], stages: [], mates: [] };
it("PJ225: A project's spend sums every project HQ places in it, its production, stages and Mates, and nothing while HQ has not named them; breaks: the Spend card says No spend, or part of the figure, before HQ names the project's places", () => {
  expect({
    unnamed: spendPartsOf(undefined),
    named: spendPartsOf([
      { projectId: "prod", kind: "production" },
      { projectId: "s1", kind: "stage" },
      { projectId: "m1", kind: "mate" },
      { projectId: "d1", kind: "devstage" },
    ]),
  }).toEqual({
    unnamed: undefined,
    named: { production: ["prod"], stages: ["s1"], mates: ["m1", "d1"] },
  });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts |     ...ended.filter( →     ...[].filter(
it("PJ-ENDED-SPEND: A project's spend sums what a Mate or a Stage deleted there cost, once each; breaks: deleting a Mate takes the money it spent out of the last 30 days", () => {
  expect(
    spendPartsOf(
      [
        { projectId: "prod", kind: "production" },
        { projectId: "m1", kind: "mate" },
      ],
      [
        { projectId: "m0", kind: "mate" },
        { projectId: "s0", kind: "stage" },
        { projectId: "prod", kind: "production" },
      ],
    ),
  ).toEqual({ production: ["prod"], stages: ["s0"], mates: ["m1", "m0"] });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | reached: spentUsd >= budgetUsd, → reached: spentUsd > budgetUsd,
it("PJ226: The month's automated spend is said against its budget with the share of it spent, reached once the spend meets the budget, and alone where none is set; breaks: the Board's meter and Settings say the budget is not spent while HQ starts no task, or a set budget goes unnamed", () => {
  expect({
    under: monthSpend({ spentThisMonthUsd: 12.5, monthlyBudgetUsd: 50 }),
    met: monthSpend({ spentThisMonthUsd: 50, monthlyBudgetUsd: 50 }),
    cents: monthSpend({ spentThisMonthUsd: 1.25, monthlyBudgetUsd: 2.5 }),
    none: monthSpend({ spentThisMonthUsd: 0.4, monthlyBudgetUsd: null }),
  }).toEqual({
    under: { spent: "$12.50", budget: "$50", share: 0.25, left: "$37.50", reached: false },
    met: { spent: "$50.00", budget: "$50", share: 1, left: "$0.00", reached: true },
    cents: { spent: "$1.25", budget: "$2.50", share: 0.5, left: "$1.25", reached: false },
    none: { spent: "$0.40", budget: null, share: undefined, left: null, reached: false },
  });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | const spent = formatUsd(spentUsd); → const spent = `$${spentUsd.toFixed(2)}`;
it("PJ227: A project's Overview and its Board's head say one spend of one period in the same figure, under a cent and in thousands too; breaks: the Board or Settings says $0.00 or $1234.50 where the Overview says <$0.01 or $1,234.50", () => {
  for (const usd of [0.004, 9.12, 1234.5]) {
    const overview = joinSpend({ days: ["2026-12-07"], usd: [usd] }, new Map(), "2026-12-07");
    const board = monthSpend({ spentThisMonthUsd: usd, monthlyBudgetUsd: 50 });
    expect(board.spent, String(usd)).toBe(formatUsd(overview.totalUsd));
  }
});

// A place of the recordings (one Mate's Zerops project) and the services its owner lists.
const PLACE = "place-dev";
const placeServices = liveZerops({
  running: [],
  projects: [{ id: PLACE }],
  services: ["svc-zcp", "svc-apppool", "svc-appstage", "svc-core"].map((id) => ({
    id,
    projectId: PLACE,
    name: id.slice("svc-".length),
    // Zerops lists a project's core as its system service.
    ...(id === "svc-core" ? { isSystem: true } : {}),
  })),
});
const SEARCH = "POST /transaction-debit/group-by-search 200";
const committed = (
  scope: ScopeKey,
  row: { readonly family: Row["family"]; readonly id: string; readonly value: unknown },
): AccountInput => ({
  kind: "baseline-commit",
  scope,
  generation: 0,
  via: "zerops-read",
  members: [row.id],
  rows: [{ ...row, revision: { kind: "zerops", version: null } } as Row],
});
const placeRead = (value: unknown): AccountInput =>
  committed(projectSpendScope("org", PLACE), { family: "projectSpend", id: PLACE, value });
const readsOf = (inputs: ReadonlyArray<AccountInput>) =>
  readsOfState(inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount));

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | const amount = totalUsd < 0.01 || cents === 0 ? formatUsd(usd) : formatCents(cents); → const amount = formatUsd(usd);
it("PJ-OVERVIEW-CENTS: The amounts under Spend on Overview add up to the displayed total to the cent", () => {
  const day = "2026-11-30";
  const charge = (name: `zerops/${string}`, id: string) =>
    projectSpendFamily.sampled!.decode(recordedValue(SEARCH, name))!.byProject[id]![day]!;
  const reads = spend(
    {
      prod: { [day]: charge("zerops/project-spend.one-project", "project-a") },
      stage: { [day]: charge("zerops/place-spend.by-service", PLACE) },
    },
    { lastDay: day },
  );
  const parts = { production: ["prod"], stages: ["stage"], mates: [] };
  for (const inputs of [reads, reads.toReversed()]) {
    const compute = derive(inputs, spendProjectIdsOf(parts));
    if (compute.kind !== "read") throw new Error("Both projects need a billing read");
    const series = joinSpend(compute, new Map(), day);
    const places = placeTotals(parts, compute, { kind: "loaded", series })!;
    expect([series.amount, ...places.split!.map((part) => part.amount)]).toEqual([
      "$0.64",
      "$0.03",
      "$0.61",
      "$0.00",
    ]);
  }
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | const dev = shareCents([computersUsd, state.series.tokensUsd], cents.at(-1)); → const dev = shareCents([computersUsd, state.series.tokensUsd]);
it("PJ-MATES-CENTS: Places divides the Mates amount from Overview between computers and tokens", () => {
  const day = "2026-11-30";
  const parts = { production: [], stages: ["stage"], mates: ["mate"] };
  const compute = derive(
    spend({ stage: { [day]: 0.036 }, mate: { [day]: 0.0358758541 } }, { lastDay: day }),
    spendProjectIdsOf(parts),
  );
  if (compute.kind !== "read") throw new Error("Both projects need a billing read");
  const series = joinSpend(compute, new Map(), day, new Set([day]));
  const places = placeTotals(parts, compute, { kind: "loaded", series });
  expect(places).toEqual({
    split: [
      { label: "Stages", amount: "$0.04" },
      { label: "Mates", amount: "at least $0.03" },
    ],
    devCents: { total: 3, computers: 3, tokens: 0 },
  });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | tokensAmount: sharedFigure(tokensUsd, parts[1] ?? 0, totalUsd, tokensUnpriced), → tokensAmount: formatUsd(tokensUsd),
it("PJ-CHART-CENTS: The chart announces compute and model tokens that add up to the Spend figure", () => {
  const day = "2026-11-30";
  const amounts = (usd: number, tokens: number) => {
    const series = joinSpend({ days: [day], usd: [usd] }, new Map([[day, tokens]]), day);
    return [series.amount, series.computeAmount, series.tokensAmount];
  };
  expect(amounts(0.0358758541, 0.036)).toEqual(["$0.07", "$0.03", "$0.04"]);
  expect(amounts(0.036, 0.035875854)).toEqual(["$0.07", "$0.04", "$0.03"]);
  expect(amounts(1, 0.002)).toEqual(["$1.00", "$1.00", "<$0.01"]);
  expect(amounts(0.194, 0.194)).toEqual(["$0.39", "$0.20", "$0.19"]);
  expect(amounts(0.006, 0)).toEqual(["<$0.01", "<$0.01", "$0.00"]);
  const floor = joinSpend(
    { days: [day], usd: [0.036] },
    new Map([[day, 0.0358]]),
    day,
    new Set([day]),
  );
  expect([floor.amount, floor.tokensAmount]).toEqual(["$0.07", "at least $0.03"]);
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | computeAmount: sharedFigure(row.computeUsd, computeCents.parts[at] ?? 0, totalUsd), → computeAmount: formatUsd(row.computeUsd),
it("PJ-DAILYCENTS: Daily compute and model token amounts add up to their displayed Spend totals", () => {
  const first = "2026-11-29";
  const today = "2026-11-30";
  const compute = { days: [first, today], usd: [0.256, 0.206] };
  const tokens = new Map([
    [first, 0.194],
    [today, 0.19],
  ]);
  for (const [read, amount] of [
    [null, "$0.46"],
    [tokens, "$0.85"],
  ] as const) {
    const series = joinSpend(compute, read, today);
    expect(series).toMatchObject({
      amount,
      computeAmount: "$0.46",
      days: [
        { computeAmount: "$0.26", tokensAmount: read ? "$0.20" : "$0.00" },
        { computeAmount: "$0.20", tokensAmount: read ? "$0.19" : "$0.00" },
      ],
    });
  }
});

// witness: packages/client-runtime/src/data/families/projectSpend.ts | else byService[item.stackId] = (byService[item.stackId] ?? 0) + item.sumTotalPrice; → else byService[item.stackId] = item.sumTotalPrice;
it("PJ242: A place's service costs are billing's 30 days grouped by service, named by the service owner, and add up to what billing says the place cost; breaks: a service in Places shows one day's cost, or the services of a place add up to less than its total", () => {
  const byService = projectSpendFamily.sampled!.decode(
    recordedValue(SEARCH, "zerops/place-spend.by-service"),
  );
  const reads = readsOf([...placeServices, placeRead(byService)]);
  const place = placeSpend.derive(reads, { orgId: "org", projectId: PLACE });
  const total = computeSpend.derive(reads, { orgId: "org", projectIds: [PLACE] });
  if (place.kind !== "read" || total.kind !== "read") throw new Error("both reads are held");
  expect({
    services: place.services?.map((service) => service.name),
    total: place.totalCents,
  }).toEqual({
    services: ["apppool", "appstage", "core", "zcp"],
    total: Math.round(total.usd.reduce((sum, usd) => sum + usd, 0) * 100),
  });
});

// witness: packages/client-runtime/src/data/projections/place/placeSpend.ts | core: service.isSystem === true, → core: false,
it("PJ249: A place's service costs name which one is its project's core, the system service its topology leaves out; breaks: Places never shows what a paid core costs, or shows a runtime as the core", () => {
  const byService = projectSpendFamily.sampled!.decode(
    recordedValue(SEARCH, "zerops/place-spend.by-service"),
  );
  const place = placeSpend.derive(readsOf([...placeServices, placeRead(byService)]), {
    orgId: "org",
    projectId: PLACE,
  });
  if (place.kind !== "read") throw new Error("the read is held");
  expect(place.services?.filter((service) => service.core).map((service) => service.name)).toEqual([
    "core",
  ]);
});

// witness: packages/client-runtime/src/data/projections/shares.ts | parts[at] = (parts[at] ?? 0) + 1; → parts[at] = parts[at] ?? 0;
it("PJ291: A place's services as shown add up to its total as shown: the total is rounded to the cent once and its services take their cents by largest remainder; breaks: Places says a place cost $0.39 over services that read $0.19 and $0.19", () => {
  const place = placeSpend.derive(
    readsOf([
      ...placeServices,
      placeRead({
        lastDay: "2026-12-08",
        byProject: {},
        outsideProjects: {},
        byService: { "svc-apppool": 0.194, "svc-appstage": 0.194 },
        outsideServices: 0,
        names: {},
        complete: true,
      }),
    ]),
    { orgId: "org", projectId: PLACE },
  );
  if (place.kind !== "read") throw new Error("the read is held");
  expect({
    total: place.totalCents,
    services: place.services?.map((service) => [service.name, service.cents]),
    other: place.otherCents,
  }).toEqual({
    total: 39,
    services: [
      ["apppool", 20],
      ["appstage", 19],
      ["core", 0],
      ["zcp", 0],
    ],
    other: 0,
  });
});

// witness: packages/client-runtime/src/data/families/projectSpend.ts | (listing.totalHits == null || listing.totalHits <= listing.items.length), → (listing.totalHits == null || listing.totalHits >= listing.items.length),
it("PJ243: A place whose billing read is refused, or answered only part of its rows, has unknown service costs, never zero; breaks: a viewer billing refuses, or a cut-short answer, shows a service as costing $0.00", () => {
  const recordedAnswer = recordedValue(SEARCH, "zerops/place-spend.by-service") as {
    readonly items: ReadonlyArray<unknown>;
  };
  const partial = projectSpendFamily.sampled!.decode({
    ...recordedAnswer,
    items: recordedAnswer.items.slice(0, 10),
  });
  const refused: AccountInput = {
    kind: "stream",
    key: projectSpendScope("org", PLACE),
    now: 0,
    event: {
      kind: "fault",
      jitter: 0,
      fault: { outcome: "definitive-refusal", code: "forbidden", message: "billing" },
    },
  };
  const spendOf = (inputs: ReadonlyArray<AccountInput>) =>
    placeSpend.derive(readsOf([...placeServices, ...inputs]), { orgId: "org", projectId: PLACE });
  expect({
    unread: spendOf([]).kind,
    refused: spendOf([refused]).kind,
    partial: spendOf([placeRead(partial)]).kind,
  }).toEqual({ unread: "reading", refused: "unknown", partial: "unknown" });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | tokens: dev.parts[1] ?? 0 }, → tokens: dev.total - parts.mates.reduce((sum, id) => sum + Math.round(usdOf(id) * 100), 0) },
it("PJ361: Dev's cost on Places names its Mates' computers and the model tokens in cents shared once from Dev's total: the two add up to it, neither is below nothing, and tokens nobody spent take no cent; breaks: Places says Model tokens −$0.01, or names tokens no Mate spent", () => {
  const devCents = (mates: Readonly<Record<string, number>>, tokensUsd: number) => {
    const ids = Object.keys(mates);
    const compute = derive(
      spend(Object.fromEntries(ids.map((id) => [id, { "2026-10-18": mates[id] ?? 0 }]))),
      ids,
    );
    if (compute.kind !== "read") throw new Error("every project is read");
    const series = joinSpend(compute, new Map([["2026-10-18", tokensUsd]]), "2026-10-18");
    return placeTotals({ production: [], stages: [], mates: ids }, compute, {
      kind: "loaded",
      series,
    })?.devCents;
  };
  expect({
    roundedUp: devCents({ m1: 0.006, m2: 0.006, m3: 0.006 }, 0),
    roundedDown: devCents({ m1: 0.004, m2: 0.004, m3: 0.004 }, 0),
    tokens: devCents({ m1: 1.004, m2: 1.004 }, 0.5),
  }).toEqual({
    roundedUp: { total: 2, computers: 2, tokens: 0 },
    roundedDown: { total: 1, computers: 1, tokens: 0 },
    tokens: { total: 251, computers: 201, tokens: 50 },
  });
});

/** The organization's own reads: its days grouped by project, and its months, as billing answers them. */
const organizationReads = (
  days: Readonly<Record<string, Readonly<Record<string, number>>>>,
  months: Readonly<Record<string, Readonly<Record<string, number>>>>,
  {
    lastDay = "2026-12-11",
    month = "2026-12-01",
    outsideDays = {},
    outsideMonths = {},
    addons = { charges: [], complete: true } as OrganizationAddonSpendValue,
  } = {},
): ReadonlyArray<AccountInput> => [
  {
    kind: "baseline-commit",
    scope: projectSpendScope(ORG, ORG),
    generation: 0,
    via: "zerops-read",
    members: [ORG],
    rows: [
      {
        family: "projectSpend",
        id: ORG,
        value: {
          lastDay,
          complete: true,
          byProject: days,
          outsideProjects: outsideDays,
          byService: {},
          outsideServices: 0,
          names: {},
        },
        revision: { kind: "zerops", version: null },
      },
    ],
  },
  {
    kind: "baseline-commit",
    scope: organizationMonthSpendScope(ORG),
    generation: 0,
    via: "zerops-read",
    members: [ORG],
    rows: [
      {
        family: "organizationMonthSpend",
        id: ORG,
        value: {
          month,
          complete: true,
          byProject: months,
          outsideProjects: outsideMonths,
          names: {},
        },
        revision: { kind: "zerops", version: null },
      },
    ],
  },
  {
    kind: "baseline-commit",
    scope: organizationAddonSpendScope(ORG),
    generation: 0,
    via: "zerops-read",
    members: [ORG],
    rows: [
      {
        family: "organizationAddonSpend",
        id: ORG,
        value: addons,
        revision: { kind: "zerops", version: null },
      },
    ],
  },
];
const spendingOf = (inputs: ReadonlyArray<AccountInput>) =>
  organizationSpendingOf(
    readsOfState(inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount)),
    ORG,
  );

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | last7Days: last(7), → last7Days: last(8),
it("PJ-SPENDDAYS: The Billing page's today, last 7 and 30 days and its cost a day are sums of its 30 bars, today the last of them, outside any project included; breaks: Today so far says another clock's day than the Today bar, or the dashed line and its caption say another rate than the bars", () => {
  const spending = spendingOf(
    organizationReads(
      {
        tea: { "2026-12-11": 1, "2026-12-05": 2, "2026-12-04": 4, "2026-11-12": 8 },
        raya: { "2026-11-11": 100 },
      },
      { tea: { "2026-12-01": 7 } },
      { outsideDays: { "2026-12-11": 0.5 } },
    ),
  );
  expect(
    spending.kind === "read"
      ? [spending.today, spending.last7Days, spending.last30Days, spending.usd.length]
      : spending,
  ).toEqual([1.5, 3.5, 15.5, 30]);
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | const percents = sharePercents([...ids.map((id) => projects[id] ?? 0), outsideProjects]); → const percents = ids.map((id) => Math.round(((projects[id] ?? 0) / monthOf(month)) * 100)).concat(0);
it("PJ-SHARES: This month by project names what cost outside any project as a row, and the rows' shares, shared once by largest remainder, add up to 100%; breaks: the shares add up to 95% with no row for the rest, or to 102%", () => {
  const spending = spendingOf(
    organizationReads(
      {},
      {
        tea: { "2026-12-01": 2.25 },
        raya: { "2026-12-01": 2.25 },
        kofi: { "2026-12-01": 2.25 },
        gone: { "2026-12-01": -0.5 },
      },
      { outsideMonths: { "2026-12-01": 3.25 } },
    ),
  );
  if (spending.kind !== "read") throw new Error("both reads are held");
  const shares = Object.values(spending.shares).concat(spending.outsideShare);
  expect({
    outside: spending.outsideProjects,
    shares: spending.shares,
    outsideShare: spending.outsideShare,
    sum: shares.reduce((sum, share) => sum + share, 0),
  }).toEqual({
    outside: 3.25,
    shares: { tea: 23, raya: 23, kofi: 22, gone: 0 },
    outsideShare: 32,
    sum: 100,
  });
});

/** Billing's add-on debits as `POST /transaction-debit/search` answers them (fields as read 2026-12-11). */
const addonDebit = (
  chargedDate: string,
  refund: number | null,
  cancelledDate: string | null = null,
) => ({
  metricId: "PROJECT_CORE",
  totalPrice: 10,
  chargedDate,
  cancelledDate,
  status: "CHARGED",
  refundedBy: refund === null ? null : "refund",
  refundedTransaction: refund === null ? null : { amount: refund, transactionType: "REFUND" },
});

// witness: packages/client-runtime/src/data/families/organizationAddonSpend.ts | usd: debit.totalPrice - (debit.refundedTransaction?.amount ?? 0), → usd: debit.totalPrice,
it("PJ-ADDONS: The Billing page names what project add-ons charged in each period beside its spending, each charge net of its refund and a called-off one not at all; breaks: Spending leaves out a $10 core charge, or counts $230 Zerops refunded within hours", () => {
  const addons = decodeAddonSpend(
    {
      totalHits: 4,
      items: [
        addonDebit("2026-12-11T09:00:00Z", null),
        addonDebit("2026-12-01T10:20:56Z", 9.75),
        addonDebit("2026-11-23T12:00:00Z", null),
        addonDebit("2026-11-20T12:00:00Z", null, "2026-11-20T12:05:00Z"),
      ],
    },
    "UTC",
  );
  if (addons === null) throw new Error("the answer reads");
  const spending = spendingOf(organizationReads({}, {}, { addons }));
  expect(spending.kind === "read" ? spending.addons : spending).toEqual({
    today: 10,
    last7Days: 10,
    last30Days: 30.25 - 10,
    thisMonth: 10.25,
    lastMonth: 10,
  });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | !addonCharges.value.complete || → false ||
it("PJ-ADDONSPARTIAL: Spending is unknown where billing answered only part of the add-on charges, never a figure without them; breaks: the page names add-ons a cut-short answer left out as nothing", () => {
  const partial = decodeAddonSpend(
    { totalHits: 2, items: [addonDebit("2026-12-02T12:00:00Z", null)] },
    "UTC",
  );
  if (partial === null) throw new Error("the answer reads");
  expect(spendingOf(organizationReads({}, {}, { addons: partial })).kind).toBe("unknown");
});

const rated = () =>
  spendingOf(
    organizationReads(
      { tea: { "2026-11-20": 1, "2026-12-07": 10, "2026-12-08": 10, "2026-12-11": 9 } },
      { tea: { "2026-12-01": 29 } },
    ),
  );

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | whole.slice(firstBilled, lastBilled + 1) → whole.slice(firstBilled)
it("PJ-SPENDRATES: A day's cost is counted over the whole days Zerops has billed, from the first that cost anything to the last, today left out; breaks: an organization a few weeks old or a day Zerops hasn't billed yet reads as a cheaper day", () => {
  const spending = rated();
  expect(
    spending.kind === "read"
      ? [spending.perDay, spending.weekPerDay, spending.ratesThrough]
      : spending,
  ).toEqual([21 / 19, 20 / 7, "2026-12-08"]);
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | runwayPerDay: Math.max(perDay, weekPerDay), → runwayPerDay: perDay,
it("PJ-SPENDRUNWAY: The balance lasts at the higher of the last 7 and 30 days' rates; breaks: a week's climb in spend leaves the balance lasting days it doesn't have", () => {
  const spending = rated();
  expect(spending.kind === "read" ? spending.runwayPerDay : spending).toBe(20 / 7);
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | const previousMonth = monthBefore(month); → const previousMonth = month;
it("PJ-SPENDMONTHS: This month, last month and each project's month are the month read's buckets in the viewer's zone, outside any project in the months only; breaks: December so far counts November's last day, or a project's row is another month's cost", () => {
  const spending = spendingOf(
    organizationReads(
      { tea: { "2026-12-11": 1 } },
      {
        tea: { "2026-11-01": 347.2361, "2026-12-01": 89.24 },
        raya: { "2026-11-01": 2 },
      },
      { outsideMonths: { "2026-12-01": 0.7 } },
    ),
  );
  expect(
    spending.kind === "read"
      ? {
          months: [spending.month, spending.previousMonth],
          thisMonth: spending.thisMonth,
          lastMonth: spending.lastMonth,
          projects: spending.projects,
        }
      : spending,
  ).toEqual({
    months: ["2026-12-01", "2026-11-01"],
    thisMonth: 89.94,
    lastMonth: 349.2361,
    projects: { tea: 89.24, raya: 0 },
  });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | spendMonthStart(spend.lastDay) !== month → spendMonthStart(spend.lastDay) === ""
it("PJ-SPENDCLOCKS: Days and months read on either side of a month's turn give no figure; breaks: January so far says December's cost beside January's bars", () => {
  const split = organizationReads(
    { tea: { "2027-01-01": 1 } },
    { tea: { "2026-12-01": 9 } },
    {
      lastDay: "2027-01-01",
    },
  );
  expect(spendingOf(split).kind).toBe("unknown");
});

// witness: packages/client-runtime/src/data/families/projectSpend.ts | names[item.projectId] = item.projectName; → names[item.projectId] = item.projectId;
it('PJ-SPENDNAMES: Billing\'s spend answer names each project as Zerops wrote it, so a project the person no longer sees still has its name; breaks: This month by project says "A project no longer listed" for a project billing names', () => {
  const read = projectSpendFamily.sampled!.decode(
    recordedValue(SEARCH, "zerops/place-spend.by-service"),
  );
  expect(read?.names).toEqual({ "place-dev": "place - Dev" });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | tokensRead: tokens !== null, → tokensRead: true,
it('PJ-SPENDTOKENS: A spend joined without its model tokens says they were not read, and one with them says they were, at $0.00 too; breaks: the Billing page\'s bars say "Model tokens $0.00" on days nobody read tokens for', () => {
  const compute = { days: ["2026-12-07"], usd: [1] };
  expect([
    joinSpend(compute, null, "2026-12-07").tokensRead,
    joinSpend(compute, new Map(), "2026-12-07").tokensRead,
  ]).toEqual([false, true]);
});

/** HQ's report of tokens: one line it priced, one whose model it has no price for. */
const tokenReport = (unpricedCost: string | null) =>
  ({
    nativeCosts: {},
    groups: [
      { key: "2026-12-10", period: "2026-12-10", costUsdNanos: "1000000000" },
      { key: "2026-12-11", period: "2026-12-11", costUsdNanos: unpricedCost },
    ],
  }) as unknown as UsageReport;
const twoDays = {
  kind: "read",
  days: ["2026-12-10", "2026-12-11"],
  usd: [2, 3],
  byProjectUsd: {},
} as const;

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | tokens.report.groups.filter(unpriced) → tokens.report.groups.filter(() => false)
it("PJ-UNPRICEDTOTAL: Tokens HQ has no price for make a project's 30 days a floor, said at least; breaks: their tokens count as nothing in a figure said as the whole", () => {
  const of = (cost: string | null) => {
    const state = spendState(
      twoDays,
      { kind: "read", report: tokenReport(cost), stale: false },
      "2026-12-11",
    );
    return state.kind === "loaded"
      ? [state.series.tokensUnpriced, state.series.totalUsd]
      : state.kind;
  };
  expect(of(null)).toEqual([true, 6]);
  expect(of("500000000")).toEqual([false, 6.5]);
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | tokensUnpriced: unpricedDays.has(day), → tokensUnpriced: false,
it("PJ-UNPRICEDDAY: The day whose tokens HQ has no price for is a floor, the days beside it whole; breaks: a day's tokens read $0.00 as if they cost nothing", () => {
  const state = spendState(
    twoDays,
    { kind: "read", report: tokenReport(null), stale: false },
    "2026-12-11",
  );
  expect(
    state.kind === "loaded" && state.series.days.map((row) => [row.day, row.tokensUnpriced]),
  ).toEqual([
    ["2026-12-10", false],
    ["2026-12-11", true],
  ]);
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | nothingSpent: totalUsd === 0 && tokens !== null && !tokensUnpriced, → nothingSpent: totalUsd === 0,
it("PJ-NOTHINGSPENT: A project spent nothing only where every cost was read and priced; breaks: a project whose only spend is tokens without a price says it had no spend in 30 days", () => {
  const idle = { ...twoDays, usd: [0, 0] };
  const of = (cost: string | null) => {
    const state = spendState(
      idle,
      {
        kind: "read",
        report: {
          nativeCosts: {},
          groups: [{ key: "2026-12-11", period: "2026-12-11", costUsdNanos: cost }],
        } as unknown as UsageReport,
        stale: false,
      },
      "2026-12-11",
    );
    return state.kind === "loaded" ? state.series.nothingSpent : state.kind;
  };
  expect([of("0"), of(null), of("500000000")]).toEqual([true, false, false]);
  expect(joinSpend(idle, null, "2026-12-11").nothingSpent).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | unpriced(group) ? null → false ? null
it("PJ-UNPRICEDMATE: An automated Mate whose tokens HQ cannot all price has no month figure, never the priced part as its whole; breaks: a Mate on an unpriced model reads $0.00 this month", () => {
  const spent = automatedSpendByMate({ kind: "read", report: tokenReport(null), stale: false });
  expect(spent?.get("2026-12-10")).toBe(1);
  expect(spent?.get("2026-12-11")).toBeNull();
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | ? null : Math.min(...readAts.map(Number)), → ? null : Math.max(...readAts.map(Number)),
it("PJ-READAT: The Billing page's spending is as of the oldest of its three reads, and names no time while one of them names none; breaks: the page says its spending is as of 10:42 when the month figures beside it were read at 9:40", () => {
  const answeredAt = (scope: ScopeKey, at: number): ReadonlyArray<AccountInput> =>
    [
      { kind: "demand", demanded: true },
      { kind: "attempt" },
      { kind: "handshake" },
      { kind: "baseline-committed", readAt: at },
    ].map((event) => ({ kind: "stream", key: scope, now: at, event }) as AccountInput);
  const facts = organizationReads({ tea: { "2026-12-11": 1 } }, { tea: { "2026-12-01": 7 } });
  const daysAndMonths = [
    ...facts,
    ...answeredAt(projectSpendScope(ORG, ORG), 3_000),
    ...answeredAt(organizationMonthSpendScope(ORG), 1_000),
  ];
  const readAtOf = (inputs: ReadonlyArray<AccountInput>) => {
    const spending = spendingOf(inputs);
    return spending.kind === "read" ? spending.readAt : spending.kind;
  };
  expect({
    all: readAtOf([...daysAndMonths, ...answeredAt(organizationAddonSpendScope(ORG), 2_000)]),
    addonsNamesNone: readAtOf(daysAndMonths),
  }).toEqual({ all: 1_000, addonsNamesNone: null });
});
