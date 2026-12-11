import type {
  ComputeSpendRead,
  OrganizationBilling,
  PeriodCost,
} from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import { BillingPageView } from "~/components/settings/BillingSettings";

import { defineFlow } from "./mount";
import states from "./billing-settings.states";

type BillingProps = ComponentProps<typeof BillingPageView>;

const period = (perDay: number, today: number): PeriodCost => ({
  today,
  yesterday: perDay,
  last7Days: perDay * 7,
  thisMonth: perDay * 7 + today,
  lastMonth: perDay * 30,
  last30Days: perDay * 30,
  perDay,
});

/** 8 November to 7 December 2026, today last. */
const DAYS = [
  ...Array.from({ length: 23 }, (_, at) => `2026-11-${String(8 + at).padStart(2, "0")}`),
  ...Array.from({ length: 7 }, (_, at) => `2026-12-0${String(1 + at)}`),
];
const daily: ComputeSpendRead = {
  kind: "read",
  days: DAYS,
  usd: DAYS.map((_, at) => (at === 29 ? 0.42 : 1.1 + ((at * 7) % 5) * 0.18)),
};

const balance = {
  credit: 142.3,
  promoCredit: 10,
  autoTopUp: null,
  status: "ACTIVE",
};

const known: OrganizationBilling = {
  kind: "known",
  balance,
  live: true,
  total: 152.3,
  cost: {
    kind: "known",
    value: {
      organization: period(1.46, 0.42),
      projects: {
        "weather-production": period(0.82, 0.24),
        "weather-stage": period(0.31, 0.09),
        "weather-mate": period(0.33, 0.09),
      },
    },
  },
  daysLeft: 104,
  soonest: null,
  verification: "verified",
  lastsShort: false,
  tone: "quiet",
};

const base = { organizationName: "Acme", addCredit: true, hq: "https://hq.example/billing" };

export default defineFlow<
  (typeof states.states)[number],
  BillingProps,
  OrganizationBilling["kind"]
>(states, {
  view: BillingPageView,
  frame: "page",
  states: {
    known: { ...base, billing: known, daily },
    "lasts-short": {
      ...base,
      billing: {
        ...known,
        balance: { ...balance, credit: 2.4, promoCredit: 0 },
        total: 2.4,
        daysLeft: 1.6,
        soonest: { projectId: "weather-production", hoursLeft: 30 },
        lastsShort: true,
        tone: "low",
      },
      daily,
    },
    "not-live": {
      ...base,
      billing: { ...known, live: false },
      daily,
    },
    reading: {
      ...base,
      billing: {
        kind: "reading",
        balance: null,
        live: false,
        total: null,
        cost: { kind: "reading" },
        daysLeft: null,
        soonest: null,
        verification: "unread",
        lastsShort: false,
        tone: "quiet",
      },
      daily: { kind: "reading" },
    },
    refused: {
      ...base,
      billing: { ...known, kind: "refused", cost: { kind: "refused" } },
      daily: { kind: "unknown" },
    },
  },
});
