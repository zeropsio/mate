/**
 * What a first project costs the person now, under *Start a project*: one sentence on Zerops'
 * credit from what billing answered (`firstProjectCost`), one on the AI account the Mate needs.
 * An amount is only ever the one read: Zerops gives its sign-up credit once a person, and may hold
 * it back, so a new organization can stand at nothing.
 */
import type { CreditForecast, OrganizationBilling } from "@t3tools/client-runtime/data";
import { ArrowUpRightIcon } from "lucide-react";

import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { TOP_UP } from "~/zerops/hqCredit";

export type FirstProjectCost =
  /** Still being read: its line keeps its place and says nothing. */
  | { readonly kind: "reading" }
  /** Never topped up, with credit Zerops gave: it starts without paying. */
  | { readonly kind: "free"; readonly amount: number }
  /** Topped up before: what the project uses comes off this. */
  | { readonly kind: "credit"; readonly amount: number }
  /** Nothing to start on; `topUp` is the billing page, for one who may top up. */
  | { readonly kind: "none"; readonly topUp: string | null }
  /** The free tier's projects are all taken. */
  | { readonly kind: "full"; readonly limit: number; readonly topUp: string | null }
  /** Zerops does not show this person the balance, or did not answer. */
  | { readonly kind: "unknown" };

/** Which of them stands: the project limit first, then the balance as billing last answered it. */
export function firstProjectCost(input: {
  readonly limit: CreditForecast | null;
  /** `null` where this person's role reads no billing. */
  readonly billing: Pick<OrganizationBilling, "kind" | "balance" | "total" | "verification"> | null;
  /** The billing page, for one who may top up. */
  readonly topUp: string | null;
  /** The page has waited for its reads long enough: it says what it can. */
  readonly waited: boolean;
}): FirstProjectCost {
  const { billing, limit, topUp, waited } = input;
  if (limit !== null) return { kind: "full", limit: limit.limit, topUp };
  if (billing === null) return { kind: "unknown" };
  if (billing.kind === "reading" || (billing.kind === "known" && billing.verification === "unread"))
    if (!waited) return { kind: "reading" };
  if (billing.kind !== "known" || billing.total === null || billing.balance === null)
    return { kind: "unknown" };
  // An automatic top-up refills it: nothing for the person to do first.
  if (billing.total <= 0)
    return billing.balance.autoTopUp === null ? { kind: "none", topUp } : { kind: "unknown" };
  return billing.verification === "unverified"
    ? { kind: "free", amount: billing.total }
    : { kind: "credit", amount: billing.total };
}

/** Dollars, never more than is there: whole where they are whole. */
const dollars = (amount: number): string =>
  `$${(Math.floor(amount * 100 + 1e-6) / 100).toFixed(2).replace(/\.00$/u, "")}`;

function words(cost: Exclude<FirstProjectCost, { kind: "reading" }>): string {
  switch (cost.kind) {
    case "free":
      return `Start without paying: you have ${dollars(cost.amount)} at Zerops, which runs your project.`;
    case "credit":
      return `Your project runs on your Zerops credit. You have ${dollars(cost.amount)}.`;
    case "none":
      return cost.topUp === null
        ? "Your organization has no Zerops credit. Ask an owner to top up."
        : "You have no Zerops credit to run a project yet.";
    case "full":
      return cost.topUp === null
        ? `The free tier's ${String(cost.limit)} projects are used. Ask an owner to top up.`
        : `You already have the ${String(cost.limit)} projects the free tier allows.`;
    case "unknown":
      return "Your project runs on your organization's Zerops credit.";
  }
}

export function FirstProjectCostLines({
  cost,
  mateName,
}: {
  readonly cost: FirstProjectCost;
  readonly mateName: string;
}) {
  const topUp = cost.kind === "none" || cost.kind === "full" ? cost.topUp : null;
  return (
    <div className="flex flex-col gap-1" data-first-project-cost={cost.kind}>
      <Text className="text-pretty" render={<p />} variant="description">
        {cost.kind === "reading" ? <>&nbsp;</> : words(cost)}
        {topUp === null ? null : (
          <>
            {" "}
            <InlineButton render={<a href={topUp} rel="noreferrer" target="_blank" />}>
              {TOP_UP}
              <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          </>
        )}
      </Text>
      <Text className="text-pretty" render={<p />} variant="description">
        {mateName} uses your AI account: free ChatGPT or Google, or paid Claude.
      </Text>
    </div>
  );
}
