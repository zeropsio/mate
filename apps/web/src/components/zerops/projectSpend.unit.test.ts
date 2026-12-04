import type { ComputeSpendRead } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { spendSplit } from "./projects/projectSpend.logic";

const read = (...usd: ReadonlyArray<number>): ComputeSpendRead => ({
  kind: "read",
  days: usd.map((_, at) => `2026-11-${String(10 + at)}`),
  usd,
});

// witness: apps/web/src/components/zerops/projects/projectSpend.logic.ts | { label: "Mates", usd: Math.max(0, series.totalUsd - productionUsd - stagesUsd) }, → { label: "Mates", usd: Math.max(0, series.totalUsd - productionUsd) },
it("MN446: Where a project's 30 days of spend went is said as production's compute, the stages', and the Mates' with every model token, adding up to the figure, a part the project lacks unnamed and nothing while production's or the stages' compute is unread; breaks: the parts under the Spend chart add up to more or less than its figure, or name a stage the project does not have", () => {
  const all = { production: ["prod"], stages: ["s1", "s2"], mates: ["m1"] };
  expect({
    every: spendSplit(all, read(10, 4.1), read(3, 3.2), { totalUsd: 32.25 }),
    oneStage: spendSplit({ ...all, stages: ["s1"] }, read(10), read(2), { totalUsd: 15 }),
    noProduction: spendSplit({ ...all, production: [] }, { kind: "reading" }, read(5), {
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
    unread: spendSplit(all, { kind: "reading" }, read(1), { totalUsd: 9 }),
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
