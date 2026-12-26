import type { OrganizationBilling } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { firstProjectCost } from "./FirstProjectCost";

type Billing = Parameters<typeof firstProjectCost>[0]["billing"];

const known = (over: Partial<OrganizationBilling>): Billing =>
  ({
    kind: "known",
    balance: { autoTopUp: null },
    total: 15,
    verification: "unverified",
    ...over,
  }) as Billing;
const TOP_UP = "https://hq.example/organizations/o";

// witness: apps/web/src/components/zerops/FirstProjectCost.tsx | if (billing.total <= 0) → if (billing.total < 0)
it("A first project starts without paying only on credit that was read and is above zero; breaks: a person whose welcome credit Zerops held back is told it is free, or one with free credit is sent for a card", () => {
  const ask = (
    billing: Billing,
    waited = true,
    limit: { projects: number; limit: number } | null = null,
  ) => firstProjectCost({ billing, limit, topUp: TOP_UP, waited });
  expect(ask(known({}))).toEqual({ kind: "free", amount: 15 });
  expect(ask(known({ total: 0 }))).toEqual({ kind: "none", topUp: TOP_UP });
  expect(ask(known({ verification: "verified", total: 42.1 }))).toEqual({
    kind: "credit",
    amount: 42.1,
  });
  expect(ask(known({ kind: "reading" }), false)).toEqual({ kind: "reading" });
  expect(ask(known({ kind: "reading" }))).toEqual({ kind: "unknown" });
  expect(ask(null)).toEqual({ kind: "unknown" });
  expect(ask(known({}), true, { projects: 2, limit: 2 })).toEqual({
    kind: "full",
    limit: 2,
    topUp: TOP_UP,
  });
});
