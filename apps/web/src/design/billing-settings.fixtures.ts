import type { OrganizationBilling } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import type { BillingPageView } from "~/components/settings/BillingSettings";

import type states from "./billing-settings.states";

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
    "plant-shop": thisMonth * 0.52,
    "ferry-times": thisMonth * 0.21,
    "plant-shop-mate": thisMonth * 0.19,
    "museum-old": thisMonth * 0.04,
  },
  /** The organization's own charges: the rest of the month. */
  outsideProjects: thisMonth * 0.04,
  shares: { "plant-shop": 52, "ferry-times": 21, "plant-shop-mate": 19, "museum-old": 4 },
  outsideShare: 4,
  /** A project core charged this month, 2 December. */
  addons: { today: 0, last7Days: 10, last30Days: 10, thisMonth: 10, lastMonth: 0 },
  names: { "museum-old": "Museum guide - Old stage" },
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
  organizationName: "Northwind",
  addCredit: true,
  hq: "https://hq.example/billing",
  retry: () => {},
};

/** Fourteen projects, more than the page lists before Show all, one with a long name. */
const many = Object.fromEntries(
  [
    "Plant shop",
    "Ferry times",
    "Museum guide",
    "Clinic intake",
    "Recipe box",
    "Harbor",
    "Tea room",
    "Atlas",
    "Choir site",
    "Bike rental",
    "Northwind's winter timetable for every ferry and every harbour along the coast",
    "Bakery",
    "Library",
    "Garden",
  ].map((name, at) => [name, thisMonth / (at + 2)]),
);
const manyTotal = Object.values(many).reduce((sum, usd) => sum + usd, 0);

export const billingFixtures = {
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
        projectId: "plant-shop",
        hoursLeft: 30,
        sentence: "stops in about a day: not enough credit.",
        topUp: true,
      },
      lastsShort: true,
      tone: "low",
    },
  },
  /** Topped-up credit 32 cents below zero while promo credit remains (an organization read 2026-12-11). */
  "below-zero": {
    ...base,
    billing: {
      ...known,
      balance: { ...balance, credit: -0.32, promoCredit: 56.71 },
      total: 56.39,
      daysLeft: 56.39 / spending.runwayPerDay,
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
        projectId: "plant-shop",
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
  unverified: {
    ...base,
    billing: {
      ...known,
      balance: { ...balance, credit: 0, promoCredit: 9.2 },
      total: 9.2,
      daysLeft: 9.2 / spending.runwayPerDay,
      verification: "unverified",
    },
  },
  "auto-top-up": {
    ...base,
    billing: {
      ...known,
      balance: { ...balance, autoTopUp: { threshold: 20, amount: 50, monthlyLimit: 200 } },
    },
  },
  "no-top-up": { ...base, addCredit: false, billing: known },
  "many-projects": {
    ...base,
    billing: {
      ...known,
      spending: {
        ...spending,
        projects: many,
        shares: Object.fromEntries(
          Object.entries(many).map(([id, usd]) => [id, Math.round((usd / manyTotal) * 100)]),
        ),
        outsideProjects: 0,
        outsideShare: 0,
        names: Object.fromEntries(Object.keys(many).map((name) => [name, name])),
      },
    },
  },
  "nothing-spent": {
    ...base,
    billing: {
      ...known,
      spending: {
        ...spending,
        projects: {},
        shares: {},
        outsideProjects: 0,
        outsideShare: 0,
      },
    },
  },
} satisfies Record<(typeof states.states)[number]["id"], BillingProps>;
