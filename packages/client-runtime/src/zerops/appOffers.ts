/**
 * Whether the reader of an application may release its production: HQ's own answers, its
 * navigation `releaseOffer`. Drawn, never decided here; HQ decides the write again at the press.
 */
import type { HqReleaseNext } from "@t3tools/shared/hqStream";
import { RELEASE_CHECKING, type ReleaseGate } from "./release.ts";
import {
  knownRefusalWords,
  mergeLimitWords,
  NOT_ROLLBACKER,
  type LimitedVerb,
} from "./hq/refusals.ts";
import type { HqDecision } from "@t3tools/shared/hqOffers";

/**
 * A closed decision's code: HQ's `code` beside the sentence it sends as `reason`; a refusal without a code is read
 * by its sentence.
 */
function codeOf(decision: Extract<HqDecision, { readonly allow: false }>): string {
  return decision.code ?? decision.reason;
}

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
 * it. `undefined` while the application is not read: nothing is claimed, and HQ decides at the press.
 */
export function releaserOf(
  app: { readonly releaseOffer?: { readonly releaser: HqDecision } | null | undefined } | undefined,
  { mergers, nameOf }: ReleaseMergers = NOBODY_NAMED,
  verb: Exclude<LimitedVerb, "merge"> = "release",
): ReleaseGate | undefined {
  const releaser = app?.releaseOffer?.releaser;
  if (releaser === undefined) return undefined;
  if (releaser.allow) return { allowed: true };
  return {
    allowed: false,
    reason: decisionWords(releaser, { mergers, nameOf }, verb),
  };
}

export function releaseAct(
  next: HqReleaseNext | null | undefined,
  act: "review_release" | "put_live" | "ask_release" | "continue",
): ReleaseGate {
  const answer = next?.may.find((entry) => entry.act === act);
  if (answer !== undefined && answer.not === undefined && answer.line === undefined)
    return { allowed: true };
  return { allowed: false, reason: answer?.line ?? next?.line ?? RELEASE_CHECKING };
}

/** The heading while something other than its changes holds the next release. */
export const RELEASE_HELD = "Can't release yet";

/** The words of an ended or running release, which a missing key does not change. */
const KEPT_WORDS: ReadonlySet<string> = new Set(["failed", "unknown", "releasing"]);

/** `next` while HQ holds no key that deploys to Production: nobody releases it, and it says why. */
export function keylessNext(next: HqReleaseNext, decision: HqDecision): HqReleaseNext {
  if (decision.allow) return next;
  const line = decisionWords(decision, undefined);
  const may = next.may.flatMap((entry) =>
    entry.act === "ask_release"
      ? []
      : [entry.act === "review_release" ? { ...entry, not: "production_key", line } : entry],
  );
  return KEPT_WORDS.has(next.word)
    ? { ...next, line, may }
    : { ...next, word: "held", label: RELEASE_HELD, line, tone: "warning", moving: false, may };
}

/** A closed gate or releaser in words: by its code where the web words it, else HQ's sentence. */
function decisionWords(
  decision: Extract<HqDecision, { readonly allow: false }>,
  mergers: ReleaseMergers | undefined,
  verb: Exclude<LimitedVerb, "merge"> = "release",
): string {
  const code = codeOf(decision);
  if (code === "not_app_merger" && mergers !== undefined)
    return mergeLimitWords(mergers.mergers?.people ?? [], mergers.nameOf, verb);
  if (code === "not_releaser" && verb === "roll back") return NOT_ROLLBACKER;
  return knownRefusalWords({ code: "forbidden", reason: code }) ?? decision.reason;
}

/**
 * Whose a release HQ does not let the reader make is:
 *
 * - `theirs`: the release permission refuses a developer (`not_releaser`, `not_app_merger`) while
 *   the application's release verdict is open: someone else releases it, named where HQ names them.
 * - `nobody`: so refused, where the application's merge limit names nobody who may release now
 *   (`releasers` is `[]`).
 * - `none`: the reader may release, the gate is closed for the release itself, or HQ has not said.
 */
export type ReleaseOthers =
  | { readonly kind: "none" }
  | { readonly kind: "theirs" }
  | { readonly kind: "nobody" };

/** The release permission's refusals on who releases alone: a developer who may not release. */
const OTHERS_REFUSALS: ReadonlySet<string> = new Set(["not_releaser", "not_app_merger"]);

const NOT_OTHERS: ReleaseOthers = { kind: "none" };

export function releaseOthersOf(
  offer:
    | { readonly gate: HqDecision; readonly releasers?: ReadonlyArray<string> | undefined }
    | null
    | undefined,
): ReleaseOthers {
  if (offer == null) return NOT_OTHERS;
  if (offer.gate.allow || !OTHERS_REFUSALS.has(codeOf(offer.gate))) return NOT_OTHERS;
  return offer.releasers?.length === 0 ? { kind: "nobody" } : { kind: "theirs" };
}

/**
 * Whose a roll back HQ does not let the reader make is, as a release's (`releaseOthersOf`): read
 * from the release permission (`releaser`), which decides a roll back as it does a release,
 * whatever release it goes back to. Nobody is asked from here: who may is named, and where that is
 * chosen.
 */
export function rollbackOthersOf(
  offer:
    | {
        readonly releaser: HqDecision;
        readonly releasers?: ReadonlyArray<string> | undefined;
      }
    | null
    | undefined,
): ReleaseOthers {
  const releaser = offer?.releaser;
  return releaser === undefined
    ? NOT_OTHERS
    : releaseOthersOf({ gate: releaser, releasers: offer?.releasers });
}
