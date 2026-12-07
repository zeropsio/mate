import { expect, it } from "vite-plus/test";

import { projectSpendScope, type ProjectSpendValue } from "../families/projectSpend.ts";
import { emptyAccount } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import {
  computeSpend,
  joinSpend,
  monthSpend,
  spendPartsOf,
  spendSplit,
  type ComputeSpendRead,
} from "./projectSpend.ts";

const ORG = "acme";
const spend = (value: Partial<ProjectSpendValue> = {}): AccountInput => ({
  kind: "baseline-commit",
  scope: projectSpendScope(ORG),
  generation: 0,
  via: "zerops-read",
  members: [ORG],
  rows: [
    {
      family: "projectSpend",
      id: ORG,
      value: {
        firstDay: "2026-09-19",
        lastDay: "2026-10-18",
        complete: true,
        byProject: {
          "tea-prod": { "2026-10-18": 1.5, "2026-09-19": 0.25 },
          "tea-stage": { "2026-10-18": 0.5 },
          "tea-raya": { "2026-10-10": 2 },
          watchlist: { "2026-10-18": 9 },
        },
        outsideProjects: {},
        ...value,
      },
      revision: { kind: "zerops", version: null },
    },
  ],
});
const derive = (inputs: ReadonlyArray<AccountInput>, projectIds: ReadonlyArray<string>) =>
  computeSpend.derive(
    readsOfState(inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount)),
    { orgId: ORG, projectIds },
  );

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | const projects = [...new Set(projectIds)]; → const projects = Object.keys(spend.byProject);
it("PJ21: A project's compute spend never counts another project's", () => {
  const read = derive([spend()], ["tea-prod"]);
  expect(read.kind === "read" && read.usd.at(-1)).toBe(1.5);
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | !spend.complete && projectIds.some( → !spend.complete && projectIds.every(
it("PJ22: A project that a partial billing answer leaves out has unknown spend, never zero", () => {
  expect(derive([spend({ complete: false })], ["tea-prod", "nextstore"]).kind).toBe("unknown");
});

const computeRead = (...usd: ReadonlyArray<number>): ComputeSpendRead => ({
  kind: "read",
  days: usd.map((_, at) => `2026-11-${String(10 + at)}`),
  usd,
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | { label: "Mates", usd: Math.max(0, series.totalUsd - productionUsd - stagesUsd) }, → { label: "Mates", usd: Math.max(0, series.totalUsd - productionUsd) },
it("PJ224: Where a project's 30 days of spend went is said as production's compute, the stages', and the Mates' with every model token, adding up to the figure, a part the project lacks unnamed and nothing while production's or the stages' compute is unread; breaks: the parts under the Spend chart add up to more or less than its figure, or name a stage the project does not have", () => {
  const all = { production: ["prod"], stages: ["s1", "s2"], mates: ["m1"] };
  expect({
    every: spendSplit(all, computeRead(10, 4.1), computeRead(3, 3.2), { totalUsd: 32.25 }),
    oneStage: spendSplit({ ...all, stages: ["s1"] }, computeRead(10), computeRead(2), {
      totalUsd: 15,
    }),
    noProduction: spendSplit({ ...all, production: [] }, { kind: "reading" }, computeRead(5), {
      totalUsd: 9,
    }),
    matesAlone: spendSplit(
      { production: [], stages: [], mates: ["m1"] },
      { kind: "reading" },
      {
        kind: "reading",
      },
      { totalUsd: 9 },
    ),
    unread: spendSplit(all, { kind: "reading" }, computeRead(1), { totalUsd: 9 }),
  }).toEqual({
    every: [
      { label: "Production", usd: 14.1 },
      { label: "Stages", usd: 6.2 },
      { label: "Mates", usd: 11.95 },
    ],
    oneStage: [
      { label: "Production", usd: 10 },
      { label: "Stage", usd: 2 },
      { label: "Mates", usd: 3 },
    ],
    noProduction: [
      { label: "Stages", usd: 5 },
      { label: "Mates", usd: 4 },
    ],
    matesAlone: undefined,
    unread: undefined,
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

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | reached: spentUsd >= budgetUsd, → reached: spentUsd > budgetUsd,
it("PJ226: The month's automated spend is said against its budget with the share of it spent, reached once the spend meets the budget, and alone where none is set; breaks: the Board's meter and Settings say the budget is not spent while HQ starts no task, or a set budget goes unnamed", () => {
  expect({
    under: monthSpend({ spentThisMonthUsd: 12.5, monthlyBudgetUsd: 50 }),
    met: monthSpend({ spentThisMonthUsd: 50, monthlyBudgetUsd: 50 }),
    cents: monthSpend({ spentThisMonthUsd: 1.25, monthlyBudgetUsd: 2.5 }),
    none: monthSpend({ spentThisMonthUsd: 0.4, monthlyBudgetUsd: null }),
  }).toEqual({
    under: { spent: "$12.50", budget: "$50", share: 0.25, reached: false },
    met: { spent: "$50.00", budget: "$50", share: 1, reached: true },
    cents: { spent: "$1.25", budget: "$2.50", share: 0.5, reached: false },
    none: { spent: "$0.40", budget: null, share: undefined, reached: false },
  });
});

// witness: packages/client-runtime/src/data/projections/projectSpend.ts | const spent = formatUsd(spentUsd); → const spent = `$${spentUsd.toFixed(2)}`;
it("PJ227: A project's Overview and its Board's head say one spend of one period in the same figure, under a cent and in thousands too; breaks: the Board or Settings says $0.00 or $1234.50 where the Overview says <$0.01 or $1,234.50", () => {
  for (const usd of [0.004, 9.12, 1234.5]) {
    const overview = joinSpend({ days: ["2026-12-07"], usd: [usd] }, new Map(), "2026-12-07");
    const board = monthSpend({ spentThisMonthUsd: usd, monthlyBudgetUsd: 50 });
    expect(board.spent, String(usd)).toBe(overview.total);
  }
});
