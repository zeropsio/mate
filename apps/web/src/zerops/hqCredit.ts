/**
 * Where an organization's billing is acted on: its page in HQ (hq.zerops.io, where Mate signs
 * in). One page holds its balance, top-ups, automatic top-up, invoices, cards and billing
 * details; no link opens a part of it.
 */
import { zeropsHqOrigin } from "./signInMode";

/** The way to a top-up, wherever it is pressed: it names where it leads, as a person knows it. */
export const TOP_UP = "Top up in Zerops";

/**
 * What a project refused until a top-up asks of this person: to top up, or to ask who may, and the
 * press that asks for the project again, where there is one.
 */
export const topUpAsk = (mayTopUp: boolean, triesAgain: boolean): string =>
  `${mayTopUp ? "Top up" : "Ask an owner to top up"}${triesAgain ? ", then press Try again." : " first."}`;

/** The organization's billing page in HQ. */
export function hqCreditUrl(organizationId: string, origin: string = zeropsHqOrigin()): string {
  return new URL(`/organizations/${encodeURIComponent(organizationId)}`, origin).toString();
}
