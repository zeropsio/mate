/**
 * An organization on Zerops' free tier, which no top-up has unlocked: the room it has, as the
 * menu's first run shows it (`freeTier`), and whether a new project meets its limit, as a create
 * dialog says it before Create (`creditForecast`).
 *
 * Whether a new project in an organization meets Zerops' project limit, as a create dialog says it
 * before Create: only where it would not fit — the organization already holds the limit — and
 * nothing below it. Zerops lets an organization nobody verified hold `UNVERIFIED_PROJECT_LIMIT` projects
 * and refuses the next with "Verify your account by topping up credit to create more than 2
 * projects." (`clientProjectCountLimitExceededTopUp`); promo credit verifies nothing. The answer is the
 * organization's project count where its record says no top-up and no Zerops hand verified it and
 * its projects are read whole; anything unread, refused or failed answers nothing: Zerops stays the
 * authority on the press. A record read before the dialog opened answers nothing either: a top-up
 * since may have verified it, so the dialog waits for its own read's answer. An organization that
 * already holds more than the limit is one Zerops does not hold to it, whatever its record says, so
 * it is told nothing.
 *
 * Zerops exposes no limit read, so the 2 comes from its refusal's words alone.
 *
 * @module data/projections/creditForecast
 */
import { creditScope } from "../families/organizationCredit.ts";
import { projectsScope } from "../families/project.ts";
import type { Projection } from "../store.ts";

/** The projects Zerops lets an unverified organization hold: its refusal says "more than 2". */
const UNVERIFIED_PROJECT_LIMIT = 2;

/**
 * An organization on the free tier: the projects it holds (each Mate, Stage, Production one) of
 * the `limit` the free tier holds until a top-up unlocks the paid tier.
 */
export interface FreeTier {
  readonly projects: number;
  readonly limit: number;
}

/**
 * The organization's free tier, where its record says no top-up and no Zerops hand verified it and
 * its projects are read whole; `null` on the paid tier, past the limit (Zerops does not hold it
 * there), or while anything is unread: the offer to unlock it is made only on a known free tier.
 */
export const freeTier: Projection<string, FreeTier | null> = {
  name: "freeTier",
  keyOf: (orgId) => orgId,
  equals: (left, right) => left?.projects === right?.projects,
  derive: (read, orgId) => {
    const credit = read.fact("organizationCredit", orgId);
    if (credit.kind !== "known" || credit.value.verified) return null;
    const projects = read.members(projectsScope(orgId));
    return projects.coverage === "complete" && projects.ids.length <= UNVERIFIED_PROJECT_LIMIT
      ? { projects: projects.ids.length, limit: UNVERIFIED_PROJECT_LIMIT }
      : null;
  },
};

interface CreditForecastKey {
  readonly orgId: string;
  /** The credit read's generation when the dialog opened: only a read after it answers. */
  readonly openedAt: number;
}

/**
 * An organization Zerops has not verified, at its limit: the projects it holds (each Mate, Stage,
 * Production one), as many as Zerops lets it hold until a top-up verifies it.
 */
export interface CreditForecast {
  readonly projects: number;
  readonly limit: number;
}

export const creditForecast: Projection<CreditForecastKey, CreditForecast | null> = {
  name: "creditForecast",
  keyOf: ({ orgId, openedAt }) => `${String(openedAt)}:${orgId}`,
  equals: (left, right) => left?.projects === right?.projects,
  derive: (read, { orgId, openedAt }) => {
    const scope = creditScope(orgId);
    const stream = read.stream(scope);
    // Answered since the dialog opened, and no read failed since: read again on its cadence, the
    // answer this dialog had stands.
    const answered =
      stream.generation > openedAt &&
      (stream.phase === "live" || (stream.failures === 0 && stream.generation > openedAt + 1)) &&
      read.coverage(scope) === "complete";
    if (!answered) return null;
    const credit = read.fact("organizationCredit", orgId);
    if (credit.kind !== "known" || credit.value.verified) return null;
    const projects = read.members(projectsScope(orgId));
    return projects.coverage === "complete" && projects.ids.length === UNVERIFIED_PROJECT_LIMIT
      ? { projects: projects.ids.length, limit: UNVERIFIED_PROJECT_LIMIT }
      : null;
  },
};
