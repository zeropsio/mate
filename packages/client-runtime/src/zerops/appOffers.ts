/**
 * Whether the reader of an application may release its production: HQ's own answers, its
 * navigation `releaseOffer`. Drawn, never decided here; HQ decides the write again at the press.
 */
import { listWords } from "@t3tools/shared/listWords";
import {
  RELEASE_FROM_ROOT,
  RELEASE_OTHER_TIERS,
  releaseInFlightReason,
  type ReleaseGate,
} from "./release.ts";
import {
  knownRefusalWords,
  mergeLimitWords,
  NOT_ROLLBACKER,
  RELEASE_GATE_WORDS,
  type LimitedVerb,
} from "./hq/refusals.ts";
import type { HqDecision } from "@t3tools/shared/hqOffers";

/**
 * A closed decision's code: HQ's `code` beside the sentence it sends as `reason`; an HQ before the code
 * sends only the sentence, which is then what is read.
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
 * it. `undefined` while HQ has not said: nothing is claimed, and HQ decides at the press.
 */
export function releaserOf(
  app:
    | { readonly releaseOffer?: { readonly releaser?: HqDecision } | null | undefined }
    | undefined,
  { mergers, nameOf }: ReleaseMergers = NOBODY_NAMED,
  verb: Exclude<LimitedVerb, "merge"> = "release",
): ReleaseGate | undefined {
  const releaser = app?.releaseOffer?.releaser;
  if (releaser === undefined) return undefined;
  if (releaser.allow) return { allowed: true };
  return {
    allowed: false,
    reason: decisionWords(releaser, { mergers, nameOf }, verb),
    refusedBy: "hq",
  };
}

/** A release offer as its gate is said: the gate, and what it names besides its code. */
interface GatedOffer {
  readonly gate: HqDecision;
  readonly inFlight?: string | null | undefined;
  readonly runs?: ReadonlyArray<string> | undefined;
  readonly elsewhere?: ReadonlyArray<string> | undefined;
  readonly otherTiers?: boolean | undefined;
}

/**
 * Why HQ's release offer is closed, in words; `undefined` while it is open. HQ's gate `code` is the
 * Board's gate (`HqGateReason`) or the reader's own refusal (a release permission's reason): a release
 * under way says its tag, merged changes only in repositories Production does not run say what it
 * runs and where they are, merged recipe changes only to other tiers say the next release takes them, the application's merge limit says who releases by name where `mergers`
 * is given, every other code in the web's words, and a code the web does not word in HQ's sentence.
 */
export function releaseOfferWords(offer: GatedOffer, mergers?: ReleaseMergers): string | undefined {
  const { gate } = offer;
  if (gate.allow) return undefined;
  const code = codeOf(gate);
  if (code === "in-flight" && offer.inFlight != null) return releaseInFlightReason(offer.inFlight);
  if (code === "nothing-new" && offer.otherTiers === true) return RELEASE_OTHER_TIERS;
  if (code === "nothing-new" && offer.elsewhere !== undefined && offer.elsewhere.length > 0) {
    const elsewhere = listWords(offer.elsewhere);
    const runs = offer.runs ?? [];
    return runs.length === 0
      ? `The merged changes are in ${elsewhere}, which Production does not run.`
      : `Production runs only ${listWords(runs)} · the merged changes are in ${elsewhere}, which it does not run.`;
  }
  return decisionWords(gate, mergers);
}

/**
 * What HQ's open gate says beside its from-root note, which `fromRoot` carries as a fact: each change
 * it carries merged in only some of its repositories ("#5 merged in web, not in api"), joined by
 * " · ", in HQ's words, which no code names; `undefined` for a closed gate or one that says no more.
 */
export function openGateHalves(offer: GatedOffer): string | undefined {
  const { gate } = offer;
  if (!gate.allow) return undefined;
  const said = gate.reason?.trim() ?? "";
  const rest = said.startsWith(RELEASE_FROM_ROOT)
    ? said.slice(RELEASE_FROM_ROOT.length).replace(/^\s*·\s*/u, "")
    : said;
  return rest === "" ? undefined : rest;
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
  if (Object.hasOwn(RELEASE_GATE_WORDS, code))
    return RELEASE_GATE_WORDS[code as keyof typeof RELEASE_GATE_WORDS];
  return knownRefusalWords({ code: "forbidden", reason: code }) ?? decision.reason;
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

/**
 * Before a first Production, HQ's Put it live refusals an ask answers: a developer whose role may
 * not create projects, or outside the limit on who merges (`cannot_create_projects`,
 * `not_app_merger`). HQ then takes the same ask to release, to whoever its `releasers` name.
 */
const FIRST_ASKING_REFUSALS: ReadonlySet<string> = new Set([
  "cannot_create_projects",
  "not_app_merger",
]);

/** HQ's Put it live verdict refuses the reader on authority alone: they may ask for the first release. */
/**
 * Before a first Production, a Put it live HQ refuses has nothing merged to take: the candidate
 * carries no change, or HQ refuses it `nothing_merged` (it answers permission first, so a reader
 * it refuses on authority reads only the count of 0). Where HQ allows it, the gate offers it.
 */
export function firstReleaseEmpty(putLive: HqDecision | undefined, count: number): boolean {
  return (
    count === 0 || (putLive !== undefined && !putLive.allow && codeOf(putLive) === "nothing_merged")
  );
}

export function firstReleaseAsks(putLive: HqDecision | undefined): boolean {
  return putLive !== undefined && !putLive.allow && FIRST_ASKING_REFUSALS.has(codeOf(putLive));
}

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
  if (offer.gate.allow || !ASKING_REFUSALS.has(codeOf(offer.gate))) return NO_ASK;
  return offer.releasers?.length === 0 ? { kind: "nobody" } : { kind: "ask" };
}

/**
 * What the reader may do about a roll back HQ does not let them make
 * (`POST /api/apps/:appId/releases/:tag/rollback/ask`), whatever release it goes back to:
 *
 * - `ask`: the release permission refuses a developer (`not_releaser`, `not_app_merger`): they may
 *   ask the people who may roll back; `asked` is the ask that stands, the same to every reader,
 *   for the release it names, `null` for none.
 * - `none`: the reader may roll back, is refused for a reason no ask answers, or HQ has not said.
 *
 * HQ decides the ask again at the press, `no_releaser` among its refusals.
 */
export type RollbackAsk =
  | { readonly kind: "none" }
  | {
      readonly kind: "ask";
      readonly asked: { readonly tag: string; readonly by: string; readonly at: string } | null;
    };

export function rollbackAskOf(
  offer:
    | {
        readonly releaser?: HqDecision | undefined;
        readonly rollbackAsked?:
          | { readonly tag: string; readonly by: string; readonly at: string }
          | undefined;
      }
    | null
    | undefined,
): RollbackAsk {
  const releaser = offer?.releaser;
  if (releaser === undefined || releaser.allow || !ASKING_REFUSALS.has(codeOf(releaser)))
    return { kind: "none" };
  return { kind: "ask", asked: offer?.rollbackAsked ?? null };
}
