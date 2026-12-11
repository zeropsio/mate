import type { OrganizationBilling } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import { BillingPageView } from "~/components/settings/BillingSettings";

import { defineFlow } from "./mount";
import states from "./billing-settings.states";

type BillingProps = ComponentProps<typeof BillingPageView>;

/** 8 November to 7 December 2026, today last. */
const DAYS = [
  ...Array.from({ length: 23 }, (_, at) => `2026-11-${String(8 + at).padStart(2, "0")}`),
  ...Array.from({ length: 7 }, (_, at) => `2026-12-0${String(1 + at)}`),
];
const usd = DAYS.map((_, at) => (at === 29 ? 0.42 : 1.1 + ((at * 7) % 5) * 0.18));
const since = (at: number) => usd.slice(at).reduce((sum, day) => sum + day, 0);
/** December's 7 days are the bars' last 7. */
const thisMonth = since(-7);
/** The rates count whole days: all but today. */
const whole = since(0) - 0.42;
const week = (since(-8) - 0.42) / 7;
const spending: OrganizationBilling["spending"] = {
  kind: "read",
  days: DAYS,
  usd,
  today: 0.42,
  last7Days: since(-7),
  last30Days: since(0),
  perDay: whole / 29,
  weekPerDay: week,
  ratesThrough: DAYS[28] ?? null,
  runwayPerDay: Math.max(whole / 29, week),
  month: "2026-12-01",
  previousMonth: "2026-11-01",
  thisMonth,
  lastMonth: 41.3,
  projects: {
    "weather-production": thisMonth * 0.52,
    "weather-stage": thisMonth * 0.21,
    "weather-mate": thisMonth * 0.19,
    "weather-old": thisMonth * 0.04,
  },
  /** The organization's own charges: the rest of the month. */
  outsideProjects: thisMonth * 0.04,
  shares: { "weather-production": 52, "weather-stage": 21, "weather-mate": 19, "weather-old": 4 },
  outsideShare: 4,
  /** A project core charged this month, 2 December. */
  addons: { today: 0, last7Days: 10, last30Days: 10, thisMonth: 10, lastMonth: 0 },
  names: { "weather-old": "weather - Old stage" },
  readAt: Date.parse("2026-12-11T09:42:00Z"),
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
  readAt: Date.parse("2026-12-11T09:40:00Z"),
  total: 152.3,
  spending,
  daysLeft: 152.3 / spending.runwayPerDay,
  soonest: null,
  refillDue: false,
  verification: "verified",
  lastsShort: false,
  tone: "quiet",
};

const base = {
  organizationName: "Acme",
  addCredit: true,
  hq: "https://hq.example/billing",
  retry: () => {},
};

export default defineFlow<
  (typeof states.states)[number],
  BillingProps,
  OrganizationBilling["kind"]
>(states, {
  view: BillingPageView,
  frame: "page",
  states: {
    known: { ...base, billing: known },
    "lasts-short": {
      ...base,
      billing: {
        ...known,
        balance: { ...balance, credit: 2.4, promoCredit: 0 },
        total: 2.4,
        daysLeft: 1.6,
        soonest: {
          kind: "credit",
          projectId: "weather-production",
          hoursLeft: 30,
          sentence: "stops in about a day: not enough credit.",
          topUp: true,
        },
        lastsShort: true,
        tone: "low",
      },
    },
    "refill-due": {
      ...base,
      billing: {
        ...known,
        balance: {
          ...balance,
          credit: 0,
          promoCredit: 0,
          autoTopUp: { threshold: 10, amount: 50, monthlyLimit: 200 },
        },
        total: 0,
        daysLeft: 0,
        soonest: {
          kind: "stopped",
          projectId: "weather-production",
          why: "credit",
          limit: null,
          sentence: "was stopped: not enough credit.",
          topUp: true,
        },
        refillDue: true,
        tone: "out",
      },
    },
    "not-live": { ...base, billing: { ...known, live: false } },
    "spending-unknown": { ...base, billing: { ...known, spending: { kind: "unknown" } } },
    failed: {
      ...base,
      billing: {
        ...known,
        kind: "failed",
        balance: null,
        live: false,
        readAt: null,
        total: null,
        spending: { kind: "unknown" },
        daysLeft: null,
        verification: "unread",
      },
    },
    reading: {
      ...base,
      billing: {
        kind: "reading",
        balance: null,
        live: false,
        readAt: null,
        total: null,
        spending: { kind: "reading" },
        daysLeft: null,
        soonest: null,
        refillDue: false,
        verification: "unread",
        lastsShort: false,
        tone: "quiet",
      },
    },
    refused: {
      ...base,
      billing: {
        ...known,
        kind: "refused",
        spending: { kind: "refused" },
      },
    },
  },
});
