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

/**
 * What the reader may do about a release HQ does not let them make (`POST /api/apps/:appId/release/ask`):
 *
 * - `asked`: an ask stands for the offered candidate, the same to every reader; nobody asks again.
 * - `ask`: the release permission refuses a developer (`not_releaser`, `not_app_merger`) while the
 *   application's release verdict is open: they may ask the people who may release.
 * - `nobody`: so refused, where the application's merge limit names nobody who may release now
 *   (`releasers` is `[]`): there is nobody to ask.
 * - `none`: the reader may release, the gate is closed for the release itself, or HQ has not said.
 *
 * HQ decides the ask again at the press.
 */
export type ReleaseAsk =
  | { readonly kind: "none" }
  | { readonly kind: "ask" }
  | { readonly kind: "nobody" }
  | { readonly kind: "asked"; readonly by: string; readonly at: string };

/** The release permission's refusals an ask answers: a developer who may not release. */
const ASKING_REFUSALS: ReadonlySet<string> = new Set(["not_releaser", "not_app_merger"]);

const NO_ASK: ReleaseAsk = { kind: "none" };

export function releaseAskOf(
  offer:
    | {
        readonly gate: HqDecision;
        readonly releasers?: ReadonlyArray<string> | undefined;
        readonly asked?: { readonly by: string; readonly at: string } | null | undefined;
      }
    | null
    | undefined,
): ReleaseAsk {
  if (offer == null) return NO_ASK;
  if (offer.asked != null) return { kind: "asked", by: offer.asked.by, at: offer.asked.at };
  if (offer.gate.allow || !ASKING_REFUSALS.has(offer.gate.reason)) return NO_ASK;
  return offer.releasers?.length === 0 ? { kind: "nobody" } : { kind: "ask" };
}
