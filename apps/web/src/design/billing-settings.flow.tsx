import type { OrganizationBilling } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import { BillingPageView } from "~/components/settings/BillingSettings";

import { billingFixtures } from "./billing-settings.fixtures";
import states from "./billing-settings.states";
import { defineFlow } from "./mount";

type BillingProps = ComponentProps<typeof BillingPageView>;

export default defineFlow<
  (typeof states.states)[number],
  BillingProps,
  OrganizationBilling["kind"]
>(states, { view: BillingPageView, frame: "page", states: billingFixtures });
