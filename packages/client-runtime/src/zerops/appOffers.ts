/**
 * Whether the reader of an application is offered releasing its production: HQ's own answer, its
 * navigation `releaseOffer.gate`. Drawn, never decided here; HQ decides the write again at the
 * press. Before HQ said of it, none is offered.
 */
import type { ReleaseGate } from "./release.ts";
import { hqMergeOfferWords } from "./hq/refusals.ts";
import { hqDecisionState, type HqDecision } from "@t3tools/shared/hqOffers";

/** Who merges an application's changes where it limits that, and what each of them is called. */
interface ReleaseMergers {
  readonly mergers: { readonly people: ReadonlyArray<string> } | undefined;
  readonly nameOf: (userId: string) => string | undefined;
}

const NOBODY_NAMED: ReleaseMergers = { mergers: undefined, nameOf: () => undefined };

/**
 * Whether HQ offers releasing the application's production, its refusal — or that it has not
 * said — in words; `undefined` for an application HQ has not named. A release the application's
 * limit on who merges holds — to either kind of production — says who releases there, by name.
 */
export function releaseGateOf(
  app: { readonly releaseOffer?: { readonly gate: HqDecision } | null | undefined } | undefined,
  { mergers, nameOf }: ReleaseMergers = NOBODY_NAMED,
): ReleaseGate | undefined {
  if (app === undefined) return undefined;
  const offer = hqDecisionState(app.releaseOffer?.gate);
  return offer.kind === "allowed"
    ? { allowed: true }
    : {
        allowed: false,
        reason: hqMergeOfferWords(offer, mergers, nameOf, "release") ?? "",
        ...(offer.kind === "refused" ? { refusedBy: "hq" as const } : {}),
      };
}
