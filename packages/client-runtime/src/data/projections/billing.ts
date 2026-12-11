/**
 * An organization's money as Mate shows it, every action on it staying in Zerops: its balance as
 * Zerops' billing answers it and whether that answer stands, how long it lasts at the last 30
 * days' rate, the project Zerops will stop soonest for insufficient funds, the one tone the menu's figure and a project's line share, and what it spent (`organizationSpendingOf`).
 * Zerops is the authority on when a project stops (`projectStatus` hours); the days are only the
 * balance over its rate, shown where no automatic top-up refills it.
 *
 * @module data/projections/billing
 */
import { clientStatusScope } from "../families/clientStatus.ts";
import {
  balanceOf,
  balanceScope,
  type OrganizationBalanceValue,
} from "../families/organizationBalance.ts";
import { organizationCostScope, type OrganizationCostValue } from "../families/organizationCost.ts";
import { listedStatuses, statusOfProject } from "../families/projectStatus.ts";
import { organizationSpendingOf, type OrganizationSpending } from "./projectSpend.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { liveOrHeld } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";

/** A project stopping within this many hours is said, quietly. */
const STOP_SOON_HOURS = 72;
/** Within this many it is said as a problem: the Zerops GUI's own warning. */
const STOP_IMMINENT_HOURS = 8;
/** A balance lasting fewer days than this, with nothing to refill it, is running low. */
const LOW_DAYS = 3;

export type BillingTone = "quiet" | "low" | "out";

export type CostRead =
  | { readonly kind: "known"; readonly value: OrganizationCostValue }
  | { readonly kind: "reading" }
  | { readonly kind: "refused" };

export interface OrganizationBilling {
  /** `known`: Zerops shows this account the balance; `refused`: it does not; else still reading. */
  readonly kind: "known" | "reading" | "refused";
  readonly balance: OrganizationBalanceValue | null;
  /**
   * The balance held is the balance as it stands (`balanceIsLive`); else it is the one billing
   * last answered, and a change since would go unread until Zerops' signal is back.
   */
  readonly live: boolean;
  /** Credit and promo credit together: what Zerops spends from. */
  readonly total: number | null;
  /** The cost read: known, still reading, or refused to this account. */
  readonly cost: CostRead;
  /** What it spent by day and by month, on the viewer's one clock. */
  readonly spending: OrganizationSpending;
  /** How many days the total lasts at the last 30 days' rate; `null` with nothing to divide. */
  readonly daysLeft: number | null;
  /** The project Zerops will stop soonest for insufficient funds, where it says one. */
  readonly soonest: { readonly projectId: string; readonly hoursLeft: number } | null;
  /**
   * Whether a top-up (or Zerops itself) verified the organization, once its record is read:
   * an unverified one is offered the first top-up that verifies it.
   */
  readonly verification: "verified" | "unverified" | "unread";
  /** The balance lasts under three days and nothing refills it: the billing page says so. */
  readonly lastsShort: boolean;
  /**
   * The menu's and a project's tone: from the balance and Zerops's own hours alone, never from
   * the cost read a billing page asked for — the same balance reads the same everywhere.
   */
  readonly tone: BillingTone;
}

/**
 * Whether the balance held is the balance as it stands: billing answered it since Zerops' signal of
 * its change (`clientStatus`) was last registered, and that signal is registered still, a socket's
 * blink and the read a signal asks included. Otherwise a change since the last answer goes unread.
 */
export function balanceIsLive(read: ProjectionReads, orgId: string): boolean {
  const signal = scopeFreshness(read, clientStatusScope(orgId));
  return signal.live && signal.complete && liveOrHeld(read.stream(balanceScope(orgId)));
}

/** Whether the balance is live: current without a read of its own (`balanceIsLive`). */
export const balanceLive: Projection<string, boolean> = {
  name: "balanceLive",
  keyOf: (orgId) => orgId,
  derive: balanceIsLive,
  equals: (left, right) => left === right,
};

/** Whether the organization's record says a top-up (or Zerops) verified it; unread until read. */
function verificationOf(read: ProjectionReads, orgId: string): OrganizationBilling["verification"] {
  const record = read.fact("organizationCredit", orgId);
  if (record.kind !== "known") return "unread";
  return record.value.verified ? "verified" : "unverified";
}

function costRead(read: ProjectionReads, orgId: string): CostRead {
  const fact = read.fact("organizationCost", orgId);
  if (fact.kind === "known") return { kind: "known", value: fact.value };
  return read.stream(organizationCostScope(orgId)).phase === "refused"
    ? { kind: "refused" }
    : { kind: "reading" };
}

function soonestStop(read: ProjectionReads, orgId: string) {
  let soonest: { readonly projectId: string; readonly hoursLeft: number } | null = null;
  for (const status of listedStatuses(read, orgId)) {
    if (status.hoursLeft === null) continue;
    if (soonest === null || status.hoursLeft < soonest.hoursLeft) {
      soonest = { projectId: status.projectId, hoursLeft: status.hoursLeft };
    }
  }
  return soonest;
}

export function billingTone(input: {
  readonly total: number | null;
  readonly soonestHours: number | null;
}): BillingTone {
  if (input.total !== null && input.total < 0) return "out";
  if (input.soonestHours !== null && input.soonestHours <= STOP_IMMINENT_HOURS) return "out";
  if (input.soonestHours !== null && input.soonestHours <= STOP_SOON_HOURS) return "low";
  return "quiet";
}

/** A balance lasting under three days with nothing to refill it. */
export function lastsShort(input: {
  readonly daysLeft: number | null;
  readonly refills: boolean;
}): boolean {
  return !input.refills && input.daysLeft !== null && input.daysLeft < LOW_DAYS;
}

export const organizationBilling: Projection<string, OrganizationBilling> = {
  name: "organizationBilling",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const scope = balanceScope(orgId);
    const fact = balanceOf(read, orgId);
    const cost = costRead(read, orgId);
    const verification = verificationOf(read, orgId);
    const soonest = soonestStop(read, orgId);
    if (fact.kind !== "known") {
      return {
        kind: read.stream(scope).phase === "refused" ? "refused" : "reading",
        balance: null,
        live: false,
        total: null,
        cost,
        spending: organizationSpendingOf(read, orgId),
        daysLeft: null,
        soonest,
        verification,
        lastsShort: false,
        tone: billingTone({ total: null, soonestHours: soonest?.hoursLeft ?? null }),
      };
    }
    const balance = fact.value;
    const live = balanceIsLive(read, orgId);
    const total = balance.credit + balance.promoCredit;
    const spending = organizationSpendingOf(read, orgId);
    const perDay = spending.kind === "read" ? spending.runwayPerDay : 0;
    const daysLeft = perDay > 0 ? Math.max(0, total) / perDay : null;
    return {
      kind: "known",
      balance,
      live,
      total,
      cost,
      spending,
      daysLeft,
      soonest,
      verification,
      lastsShort: lastsShort({ daysLeft, refills: balance.autoTopUp !== null }),
      tone: billingTone({ total, soonestHours: soonest?.hoursLeft ?? null }),
    };
  },
  equals: sameValue,
};

export interface ProjectCredit {
  /** The project Zerops will stop soonest for insufficient funds, where it says one soon. */
  readonly projectId: string | null;
  readonly hoursLeft: number | null;
  readonly tone: BillingTone;
}

const NO_STOP: ProjectCredit = { projectId: null, hoursLeft: null, tone: "quiet" };

/**
 * Whether Zerops will stop any of some projects soon for insufficient funds — a card's or a
 * project page's stage, production and Mates — and which, soonest. Only Zerops says a project
 * stops: unread, refused or unstated, nothing is said.
 */
export const projectsCredit: Projection<
  { readonly orgId: string; readonly projectIds: ReadonlyArray<string> },
  ProjectCredit
> = {
  name: "projectsCredit",
  keyOf: ({ orgId, projectIds }) => `${orgId}/${projectIds.join(",")}`,
  derive: (read, { projectIds }) => {
    let soonest: ProjectCredit = NO_STOP;
    for (const projectId of projectIds) {
      const status = statusOfProject(read, projectId);
      if (status.kind !== "known") continue;
      const hours = status.value.hoursLeft;
      if (hours === null || hours > STOP_SOON_HOURS) continue;
      if (soonest.hoursLeft === null || hours < soonest.hoursLeft) {
        soonest = {
          projectId,
          hoursLeft: hours,
          tone: hours <= STOP_IMMINENT_HOURS ? "out" : "low",
        };
      }
    }
    return soonest;
  },
  equals: sameValue,
};

/** When a project stops, in words: "in under 8 hours", "in about 2 days". */
export function stopWords(hoursLeft: number): string {
  if (hoursLeft <= 2) return "in under 2 hours";
  if (hoursLeft <= STOP_IMMINENT_HOURS) return "in under 8 hours";
  if (hoursLeft < 24) return `in about ${String(Math.ceil(hoursLeft))} hours`;
  const days = Math.round(hoursLeft / 24);
  return days === 1 ? "in about a day" : `in about ${String(days)} days`;
}
