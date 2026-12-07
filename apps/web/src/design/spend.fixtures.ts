import type { ProjectSpendRowView } from "~/components/zerops/projects/ProjectSpend";

import type states from "./spend.states";

type SpendProps = Parameters<typeof ProjectSpendRowView>[0];

const appId = "wizzard";

const unbilledDaysBeforeToday = [
  { day: "2026-09-19", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-20", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-21", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-22", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-23", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-24", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-25", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-26", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-27", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-28", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-29", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-09-30", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-01", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-02", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-03", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-04", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-05", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-06", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-07", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-08", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-09", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-10", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-11", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-12", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-13", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-14", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-15", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-16", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
  { day: "2026-10-17", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
];

export const spendFixtures = {
  default: {
    appId,
    state: {
      kind: "loaded",
      series: {
        days: [
          { day: "2026-09-19", computeUsd: 0.55, tokensUsd: 1.2, totalUsd: 1.75 },
          { day: "2026-09-20", computeUsd: 0.61, tokensUsd: 2.08, totalUsd: 2.69 },
          { day: "2026-09-21", computeUsd: 0.67, tokensUsd: 1.42, totalUsd: 2.09 },
          { day: "2026-09-22", computeUsd: 0.58, tokensUsd: 2.3, totalUsd: 2.88 },
          { day: "2026-09-23", computeUsd: 0.64, tokensUsd: 1.64, totalUsd: 2.28 },
          { day: "2026-09-24", computeUsd: 0.55, tokensUsd: 0.3, totalUsd: 0.85 },
          { day: "2026-09-25", computeUsd: 0.61, tokensUsd: 0.3, totalUsd: 0.91 },
          { day: "2026-09-26", computeUsd: 0.67, tokensUsd: 1.2, totalUsd: 1.87 },
          { day: "2026-09-27", computeUsd: 0.58, tokensUsd: 2.08, totalUsd: 2.66 },
          { day: "2026-09-28", computeUsd: 0.64, tokensUsd: 1.42, totalUsd: 2.06 },
          { day: "2026-09-29", computeUsd: 0.55, tokensUsd: 2.3, totalUsd: 2.85 },
          { day: "2026-09-30", computeUsd: 0.61, tokensUsd: 1.64, totalUsd: 2.25 },
          { day: "2026-10-01", computeUsd: 0.67, tokensUsd: 0.3, totalUsd: 0.97 },
          { day: "2026-10-02", computeUsd: 0.58, tokensUsd: 0.3, totalUsd: 0.88 },
          { day: "2026-10-03", computeUsd: 0.64, tokensUsd: 1.2, totalUsd: 1.84 },
          { day: "2026-10-04", computeUsd: 0.55, tokensUsd: 2.08, totalUsd: 2.63 },
          { day: "2026-10-05", computeUsd: 0.61, tokensUsd: 1.42, totalUsd: 2.03 },
          { day: "2026-10-06", computeUsd: 0.67, tokensUsd: 2.3, totalUsd: 2.97 },
          { day: "2026-10-07", computeUsd: 0.58, tokensUsd: 1.64, totalUsd: 2.22 },
          { day: "2026-10-08", computeUsd: 0.64, tokensUsd: 0.3, totalUsd: 0.94 },
          { day: "2026-10-09", computeUsd: 0.55, tokensUsd: 0.3, totalUsd: 0.85 },
          { day: "2026-10-10", computeUsd: 0.61, tokensUsd: 1.2, totalUsd: 1.81 },
          { day: "2026-10-11", computeUsd: 0.67, tokensUsd: 2.08, totalUsd: 2.75 },
          { day: "2026-10-12", computeUsd: 0.58, tokensUsd: 1.42, totalUsd: 2 },
          { day: "2026-10-13", computeUsd: 0.64, tokensUsd: 2.3, totalUsd: 2.94 },
          { day: "2026-10-14", computeUsd: 0.55, tokensUsd: 1.64, totalUsd: 2.19 },
          { day: "2026-10-15", computeUsd: 0.61, tokensUsd: 0.3, totalUsd: 0.91 },
          { day: "2026-10-16", computeUsd: 0.67, tokensUsd: 0.3, totalUsd: 0.97 },
          { day: "2026-10-17", computeUsd: 0.58, tokensUsd: 1.2, totalUsd: 1.78 },
          { day: "2026-10-18", computeUsd: 0.21, tokensUsd: 0.63, totalUsd: 0.84 },
        ],
        computeUsd: 17.87,
        tokensUsd: 38.79,
        totalUsd: 56.66,
        total: "$56.66",
        averageUsd: 1.8886666666666667,
        maxUsd: 2.97,
        todayIndex: 29,
      },
    },
  },
  loading: { appId, state: { kind: "loading" } },
  "loaded-today": {
    appId,
    state: {
      kind: "loaded",
      series: {
        days: [
          ...unbilledDaysBeforeToday,
          { day: "2026-10-18", computeUsd: 0.21, tokensUsd: 0.63, totalUsd: 0.84 },
        ],
        computeUsd: 0.21,
        tokensUsd: 0.63,
        totalUsd: 0.84,
        total: "$0.84",
        averageUsd: 0.028,
        maxUsd: 0.84,
        todayIndex: 29,
      },
    },
  },
  "loaded-zero": {
    appId,
    state: {
      kind: "loaded",
      series: {
        days: [
          ...unbilledDaysBeforeToday,
          { day: "2026-10-18", computeUsd: 0, tokensUsd: 0, totalUsd: 0 },
        ],
        computeUsd: 0,
        tokensUsd: 0,
        totalUsd: 0,
        total: "$0.00",
        averageUsd: 0,
        maxUsd: 0,
        todayIndex: 29,
      },
    },
  },
  unknown: { appId, state: { kind: "unknown" } },
} satisfies Record<(typeof states.states)[number]["id"], SpendProps>;
