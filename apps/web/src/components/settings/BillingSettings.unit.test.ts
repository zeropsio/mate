import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { billingFixtures } from "~/design/billing-settings.fixtures";

import { BillingPageView } from "./BillingSettings";

// witness: apps/web/src/components/ui/share-bar.tsx | parts.filter((part) => part.value !== 0) → parts.filter((part) => part.value > 0)
it("TI-SIGNEDCREDIT: The credit's parts are said with their signs and add up to the credit, a topped-up part below zero among them; breaks: $56.39 of credit reads as $56.71 of promo with nothing said of the 32 cents owed", () => {
  const page = renderToStaticMarkup(createElement(BillingPageView, billingFixtures["below-zero"]));
  const words = page.replaceAll(/<[^>]*>/gu, "");
  expect(words).toContain("Credit$56.39");
  expect(words).toContain("Topped up-$0.32Promo$56.71");
  expect(page).toContain('aria-label="Credit: Topped up -$0.32, Promo $56.71"');
});
