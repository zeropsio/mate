/**
 * Whether the reader of an application may release its production: HQ's own answers, its
 * navigation `releaseOffer`. Drawn, never decided here; HQ decides the write again at the press.
 */
import type { ReleaseGate } from "./release.ts";
import { hqMergeOfferWords } from "./hq/refusals.ts";
import type { HqDecision } from "@t3tools/shared/hqOffers";

/** Who merges an application's changes where it limits that, and what each of them is called. */
interface ReleaseMergers {
  readonly mergers: { readonly people: ReadonlyArray<string> } | undefined;
  readonly nameOf: (userId: string) => string | undefined;
}

const NOBODY_NAMED: ReleaseMergers = { mergers: undefined, nameOf: () => undefined };

/**
 * Whether this reader may release or roll back the application's Production at all, whatever the
 * offer holds (HQ's `releaseOffer.releaser`): who may act on a release or a roll back, and a
 * refusal in HQ's words, naming who releases where the application's limit on who merges holds
 * it. `undefined` while HQ has not said: nothing is claimed, and HQ decides at the press.
 */
export function releaserOf(
  app:
    | { readonly releaseOffer?: { readonly releaser?: HqDecision } | null | undefined }
    | undefined,
  { mergers, nameOf }: ReleaseMergers = NOBODY_NAMED,
): ReleaseGate | undefined {
  const releaser = app?.releaseOffer?.releaser;
  if (releaser === undefined) return undefined;
  if (releaser.allow) return { allowed: true };
  // HQ's sentence, which a person reads; a merge limit's refusal names who releases.
  const reason =
    releaser.reason === "not_app_merger"
      ? hqMergeOfferWords({ kind: "refused", reason: releaser.reason }, mergers, nameOf, "release")
      : releaser.reason;
  return { allowed: false, reason: reason ?? releaser.reason, refusedBy: "hq" };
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
