/**
 * What the menu's capsule says of the organization the menu shows, and where switching it lands.
 *
 * Nothing here invents a value: an organization still being resolved is absent rather than a
 * placeholder, because the menu paints nothing a moment later takes back.
 */
import type { BillingTone, OrganizationBilling } from "@t3tools/client-runtime/data";
import { zeropsRoleWords, type ZeropsOrganization } from "@t3tools/client-runtime/zerops";
import { formatUsd } from "@t3tools/shared/usageFormat";

import { settingsPlaceOf } from "../settings/settingsRooms";

/**
 * What the viewer is in the organization the list shows, one shape for every role: "Northwind ·
 * Owner"; the name alone while no role is known.
 */
export function sidebarAccountRoleLine(organization: ZeropsOrganization | null): string | null {
  const name = organization?.name.trim();
  if (organization === null || name === undefined || name.length === 0) return null;
  const role = zeropsRoleWords(organization);
  return role === undefined ? name : `${name} · ${role}`;
}

/**
 * Where a switch from organization `from` to `to` goes from `pathname`: a page of the organization
 * left behind — a conversation, a change, a Mate — is not in the new one's projects, so the switch
 * lands on the home, as a fresh visit would; the pages behind the capsule read the new organization
 * in place, and so does the home. Null: stay. A link opened to another organization's page still
 * says it is not in the person's projects; only the switch moves.
 */
export function organizationSwitchLanding(input: {
  readonly pathname: string;
  readonly from: string | undefined;
  readonly to: string;
}): "/" | null {
  if (input.to === input.from || input.pathname === "/" || input.pathname === "/zerops")
    return null;
  return settingsPlaceOf(input.pathname) === null ? "/" : null;
}

/** The organization's balance as the menu says it. */
export interface AccountCreditFigure {
  readonly amount: string;
  readonly tone: BillingTone;
  /** As it stands now; else as Zerops last gave it. */
  readonly live: boolean;
  /** How it stands, for a reader who does not see the colour; `null` while all is well. */
  readonly words: string | null;
}

const WHOLE_USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** An amount at a glance: whole dollars from $100, cents below. */
const compactUsd = (value: number): string =>
  Math.abs(value) >= 100 ? WHOLE_USD.format(value) : formatUsd(value);

/** The figure, once the balance is known. */
export function accountCreditFigure(billing: OrganizationBilling): AccountCreditFigure | null {
  const { live, tone, total } = billing;
  if (billing.kind !== "known" || total === null) return null;
  const standing =
    tone === "out"
      ? total < 0
        ? "credit below zero"
        : total === 0
          ? "no credit left"
          : billing.soonest?.kind === "stopped"
            ? "a project was stopped for lack of credit"
            : "a project stops soon for lack of credit"
      : tone === "low"
        ? "credit running low"
        : null;
  return {
    amount: compactUsd(total),
    tone,
    live,
    words: live ? standing : standing === null ? "not live" : `${standing}, not live`,
  };
}

/**
 * The one line the menu says of credit, only once projects stop for it within hours or have:
 * `null` while there is time, which the panel's figure and the billing page say.
 */
export function creditEndsLine(billing: OrganizationBilling): string | null {
  if (billing.kind !== "known" || billing.tone !== "out") return null;
  if (billing.total !== null && billing.total <= 0) return "No credit left";
  const { soonest } = billing;
  if (soonest === null) return null;
  if (soonest.kind === "stopped") return "A project stopped for lack of credit";
  return soonest.hoursLeft < 1
    ? "Credit ends within an hour"
    : `Credit lasts about ${String(Math.floor(soonest.hoursLeft))} h`;
}
