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
import {
  listedStatuses,
  statusOfProject,
  type ProjectStatusValue,
} from "../families/projectStatus.ts";
import { organizationSpendingOf, type OrganizationSpending } from "./projectSpend.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { liveOrHeld } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";

/** A project stopping for its credit within this many hours is said, quietly. */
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

/**
 * Why Zerops stops, or stopped, one project, by the Zerops GUI's own rule (its project strip): the
 * hours Zerops states (`lifetimeScore`) run out either the organization's credit or the
 * project's daily cost limit, whichever binds first. The limit binds while some of today's limit
 * is left and the balance holds more than that; the credit binds where no limit is set or the
 * balance holds no more than what is left of it. A top-up helps only the first, so each is said
 * with its own words and action. The GUI also drops a limit warning when the day ends first; this
 * holds no clock, so a limit is said as what may come. A project stopped by hand is not billing's.
 */
type BareStop =
  | { readonly kind: "credit"; readonly projectId: string; readonly hoursLeft: number }
  | {
      readonly kind: "limit";
      readonly projectId: string;
      readonly hoursLeft: number;
      readonly limit: number | null;
    }
  | {
      readonly kind: "stopped";
      readonly projectId: string;
      readonly why: "credit" | "limit";
      readonly limit: number | null;
    };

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
  /**
   * The project Zerops stopped, or stops soonest, for insufficient funds, where it says one: a
   * daily cost limit is the project's, not the balance's.
   */
  readonly soonest: ProjectStop | null;
  /** An automatic top-up is set and the total is below its threshold: the refill has not come. */
  readonly refillDue: boolean;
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

/** A stop with what it says after the project's name and whether a top-up is its way out. */
export type ProjectStop = BareStop & { readonly sentence: string; readonly topUp: boolean };

interface StopInput {
  readonly projectId: string;
  readonly hoursLeft: number | null;
  readonly remainingCredit: number | null;
  readonly creditLimit: number | null;
  /** The organization's credit and promo credit; `null` unread. */
  readonly total: number | null;
  /** The project's own status says stopped. */
  readonly stopped: boolean;
}

/** One project's stop by the GUI's rule (`ProjectStop`); `null` while none is near. */
export function projectStop(input: StopInput): ProjectStop | null {
  const stop = stopKind(input);
  return stop === null ? null : { ...stop, sentence: stopSentence(stop), topUp: forCredit(stop) };
}

function stopKind(input: StopInput): BareStop | null {
  const { projectId, hoursLeft, remainingCredit: left, creditLimit: limit, total } = input;
  const byLimit = left !== null && left !== 0 && total !== null && total > left;
  const byCredit = left === null || (left !== 0 && total !== null && total <= left);
  if (input.stopped || (hoursLeft !== null && hoursLeft <= 0)) {
    if (left !== null && left <= 0) return { kind: "stopped", projectId, why: "limit", limit };
    const outOfCredit = (hoursLeft !== null && hoursLeft <= 0) || (total !== null && total <= 0);
    return byCredit && outOfCredit ? { kind: "stopped", projectId, why: "credit", limit } : null;
  }
  if (hoursLeft === null) return null;
  if (byLimit)
    return hoursLeft <= STOP_IMMINENT_HOURS ? { kind: "limit", projectId, hoursLeft, limit } : null;
  if (byCredit)
    return hoursLeft <= STOP_SOON_HOURS ? { kind: "credit", projectId, hoursLeft } : null;
  return null;
}

/** A stop's hours for ranking: a stopped project comes before any still running. */
const stopRank = (stop: ProjectStop) => (stop.kind === "stopped" ? -1 : stop.hoursLeft);

/** Whether the organization's credit is what stops it: a top-up is the way out. */
const forCredit = (stop: BareStop) =>
  stop.kind === "credit" || (stop.kind === "stopped" && stop.why === "credit");

/** The organization's credit and promo credit, `null` until billing answered it. */
function totalOf(read: ProjectionReads, orgId: string): number | null {
  const fact = balanceOf(read, orgId);
  return fact.kind === "known" ? fact.value.credit + fact.value.promoCredit : null;
}

/** One listed project's stop, from its status row and its own status. */
function stopOf(
  read: ProjectionReads,
  status: ProjectStatusValue,
  total: number | null,
): ProjectStop | null {
  const project = read.fact("project", status.projectId);
  const stopped = project.kind === "known" && project.value.status === "STOPPED";
  return projectStop({ ...status, total, stopped });
}

/** The first of some stops by `stopRank`. */
function soonestOf(stops: ReadonlyArray<ProjectStop | null>): ProjectStop | null {
  let soonest: ProjectStop | null = null;
  for (const stop of stops)
    if (stop !== null && (soonest === null || stopRank(stop) < stopRank(soonest))) soonest = stop;
  return soonest;
}

function soonestStop(read: ProjectionReads, orgId: string, total: number | null) {
  return soonestOf(
    listedStatuses(read, orgId).map((status) => {
      const stop = stopOf(read, status, total);
      return stop !== null && forCredit(stop) ? stop : null;
    }),
  );
}

/** A stop's tone: stopped, or within the GUI's eight hours (two for a limit), is out. */
function stopTone(stop: ProjectStop): BillingTone {
  if (stop.kind === "stopped") return "out";
  const imminent = stop.kind === "limit" ? 2 : STOP_IMMINENT_HOURS;
  return stop.hoursLeft <= imminent ? "out" : "low";
}

/** The organization's tone: no credit left, or a project its credit stops, by the stop's own. */
export function billingTone(input: {
  readonly total: number | null;
  readonly soonestHours: number | null;
}): BillingTone {
  if (input.total !== null && input.total <= 0) return "out";
  if (input.soonestHours !== null && input.soonestHours <= STOP_IMMINENT_HOURS) return "out";
  if (input.soonestHours !== null && input.soonestHours <= STOP_SOON_HOURS) return "low";
  return "quiet";
}

/** An automatic top-up is set and the total is below its threshold, or nothing is left at all. */
export function refillDue(total: number, refill: { readonly threshold: number } | null): boolean {
  return refill !== null && (total <= 0 || total < refill.threshold);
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
    if (fact.kind !== "known") {
      const soonest = soonestStop(read, orgId, null);
      return {
        kind: read.stream(scope).phase === "refused" ? "refused" : "reading",
        balance: null,
        live: false,
        total: null,
        cost,
        spending: organizationSpendingOf(read, orgId),
        daysLeft: null,
        soonest,
        refillDue: false,
        verification,
        lastsShort: false,
        tone: billingTone({ total: null, soonestHours: hoursOf(soonest) }),
      };
    }
    const balance = fact.value;
    const live = balanceIsLive(read, orgId);
    const total = balance.credit + balance.promoCredit;
    const soonest = soonestStop(read, orgId, total);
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
      refillDue: refillDue(total, balance.autoTopUp),
      verification,
      lastsShort: lastsShort({ daysLeft, refills: balance.autoTopUp !== null }),
      tone: billingTone({ total, soonestHours: hoursOf(soonest) }),
    };
  },
  equals: sameValue,
};

/** A credit stop's hours for the tone: a stopped project has none left. */
const hoursOf = (stop: ProjectStop | null) =>
  stop === null ? null : stop.kind === "stopped" ? 0 : stop.hoursLeft;

export interface ProjectCredit {
  /** The project Zerops stopped, or stops soonest, for its credit or its daily cost limit. */
  readonly stop: ProjectStop | null;
  readonly tone: BillingTone;
}

const NO_STOP: ProjectCredit = { stop: null, tone: "quiet" };

/**
 * Whether Zerops stopped, or will soon stop, any of some projects for their credit or daily cost
 * limit — a card's or a project page's stage, production and Mates — and which, soonest
 * (`projectStop`). Only Zerops says a project stops: unread, refused or unstated, nothing is said.
 */
export const projectsCredit: Projection<
  { readonly orgId: string; readonly projectIds: ReadonlyArray<string> },
  ProjectCredit
> = {
  name: "projectsCredit",
  keyOf: ({ orgId, projectIds }) => `${orgId}/${projectIds.join(",")}`,
  derive: (read, { orgId, projectIds }) => {
    const total = totalOf(read, orgId);
    const stop = soonestOf(
      projectIds.map((projectId) => {
        const status = statusOfProject(read, projectId);
        return status.kind === "known" ? stopOf(read, status.value, total) : null;
      }),
    );
    return stop === null ? NO_STOP : { stop, tone: stopTone(stop) };
  },
  equals: sameValue,
};

/**
 * What a project's stop says after its name, and the way out: a top-up for its credit, a higher
 * daily cost limit in Zerops for its limit.
 */
export function stopSentence(stop: BareStop): string {
  const limit = (limit: number | null) =>
    limit === null ? "its daily cost limit" : `its daily cost limit of $${limit.toFixed(2)}`;
  if (stop.kind === "credit") return `stops ${stopWords(stop.hoursLeft)}: not enough credit.`;
  if (stop.kind === "stopped" && stop.why === "credit") return "was stopped: not enough credit.";
  if (stop.kind === "stopped")
    return `reached ${limit(stop.limit)} today and was stopped. Raise the limit in Zerops.`;
  const within = stop.hoursLeft <= 2 ? "2 hours" : "8 hours";
  return `may reach ${limit(stop.limit)} within ${within}. Raise the limit in Zerops.`;
}

/** When a project stops, in words: "in under 8 hours", "in about 2 days". */
export function stopWords(hoursLeft: number): string {
  if (hoursLeft <= 2) return "in under 2 hours";
  if (hoursLeft <= STOP_IMMINENT_HOURS) return "in under 8 hours";
  if (hoursLeft < 24) return `in about ${String(Math.ceil(hoursLeft))} hours`;
  const days = Math.round(hoursLeft / 24);
  return days === 1 ? "in about a day" : `in about ${String(days)} days`;
}
