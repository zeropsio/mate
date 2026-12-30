import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { billingFixtures } from "~/design/billing-settings.fixtures";

import { BillingPageView } from "./BillingSettings";

// witness: apps/web/src/components/settings/BillingSettings.tsx | displayValue: dollars(balance.credit, toppedUp), → displayValue: balance.credit,
it("TI-CREDITCENTS: Fractional cents are shared so the signed credit amounts add up to the displayed balance", () => {
  const fixture = billingFixtures["below-zero"];
  for (const [credit, promoCredit, total, toppedUp, promo] of [
    [1.004, 1.004, "$2.01", "$1.01", "$1.00"],
    [1.006, 1.006, "$2.01", "$1.01", "$1.00"],
    [-0.323, 56.716, "$56.39", "-$0.32", "$56.71"],
    [-0.001, 1.001, "$1.00", "-$0.00", "$1.00"],
    [1, 0.005, "$1.01", "$1.00", "$0.01"],
  ] as const) {
    const page = renderToStaticMarkup(
      createElement(BillingPageView, {
        ...fixture,
        billing: {
          ...fixture.billing,
          balance: { ...fixture.billing.balance, credit, promoCredit },
          total: credit + promoCredit,
        },
      }),
    );
    const words = page.replaceAll(/<[^>]*>/gu, "");
    expect(words).toContain(`Credit${total}`);
    expect(words).toContain(`Topped up${toppedUp}Promo${promo}`);
    expect(page).toContain(`aria-label="Credit: Topped up ${toppedUp}, Promo ${promo}"`);
  }
});

// witness: apps/web/src/components/ui/share-bar.tsx | parts.filter((part) => part.value !== 0) → parts.filter((part) => part.value > 0)
it("TI-SIGNEDCREDIT: The credit's parts are said with their signs and add up to the credit, a topped-up part below zero among them; breaks: $56.39 of credit reads as $56.71 of promo with nothing said of the 32 cents owed", () => {
  const page = renderToStaticMarkup(createElement(BillingPageView, billingFixtures["below-zero"]));
  const words = page.replaceAll(/<[^>]*>/gu, "");
  expect(words).toContain("Credit$56.39");
  expect(words).toContain("Topped up-$0.32Promo$56.71");
  expect(page).toContain('aria-label="Credit: Topped up -$0.32, Promo $56.71"');
});
