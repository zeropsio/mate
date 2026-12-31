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
 * runs and where they are, merged recipe changes only to other tiers say they change nothing it runs, the application's merge limit says who releases by name where `mergers`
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

/** HQ's from-root note, as HQ words it and as the web does: the fact is `fromRoot`, never these words. */
const FROM_ROOT_NOTES = [
  "Mate can't tell which of these Production already has · a release takes all of main",
  RELEASE_FROM_ROOT,
] as const;

/**
 * What HQ's open gate says beside its from-root note, which `fromRoot` carries as a fact: each change
 * it carries merged in only some of its repositories ("#5 merged in web, not in api"), joined by
 * " · ", in HQ's words, which no code names; `undefined` for a closed gate or one that says no more.
 */
export function openGateHalves(offer: GatedOffer): string | undefined {
  const { gate } = offer;
  if (!gate.allow) return undefined;
  const said = gate.reason?.trim() ?? "";
  const note = FROM_ROOT_NOTES.find((words) => said.startsWith(words));
  const rest = note === undefined ? said : said.slice(note.length).replace(/^\s*·\s*/u, "");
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
  // HQ names the repository and why its connection stopped; the web's words name neither.
  if (code === "git-credential") return decision.reason;
  if (Object.hasOwn(RELEASE_GATE_WORDS, code))
    return RELEASE_GATE_WORDS[code as keyof typeof RELEASE_GATE_WORDS];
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

/**
 * Before a first Production, HQ's Put live refusals on authority alone: a developer whose role
 * may not create projects, or outside the limit on who merges (`cannot_create_projects`,
 * `not_app_merger`). The first release is then whoever's its `releasers` name.
 */
const FIRST_OTHERS_REFUSALS: ReadonlySet<string> = new Set([
  "cannot_create_projects",
  "not_app_merger",
]);

/**
 * HQ's Put live refusal where code is on main but the project's setup is not (the recipe
 * repository's `main` is unborn): the first release waits for it, not for a merge of the reader's.
 */
const SETUP_NOT_MERGED = "setup_not_merged";
/** Its words where HQ sends only the code; HQ's own sentence names the Mate whose setup it waits for. */
const SETUP_WAITS = "Waits for this project's setup to be merged into main";

/**
 * Before a first Production, a Put live HQ refuses has nothing merged to take: the candidate
 * carries no change, or HQ refuses it `nothing_merged` (it answers permission first, so a reader
 * it refuses on authority reads only the count of 0). Where HQ allows it, the gate offers it.
 */
export function firstReleaseEmpty(putLive: HqDecision | undefined, count: number): boolean {
  if (putLive !== undefined && !putLive.allow && codeOf(putLive) === SETUP_NOT_MERGED) return false;
  return (
    count === 0 || (putLive !== undefined && !putLive.allow && codeOf(putLive) === "nothing_merged")
  );
}

/**
 * Why HQ's Put live waits, where it refuses the reader for neither nothing merged nor who releases:
 * the setup not merged yet, production missing from the setup, … in the words the person reads beside
 * it, without a closing stop; `null` where it allows the reader, has not said, or refuses for those two.
 */
export function firstReleaseRefusal(putLive: HqDecision | undefined): string | null {
  if (putLive === undefined || putLive.allow) return null;
  const code = codeOf(putLive);
  if (code === "nothing_merged" || FIRST_OTHERS_REFUSALS.has(code)) return null;
  const words =
    code === SETUP_NOT_MERGED
      ? putLive.reason.trim() === "" || putLive.reason === code
        ? SETUP_WAITS
        : putLive.reason
      : decisionWords(putLive, undefined);
  return words.trim().replace(/\.$/u, "");
}

/** HQ's Put live verdict refuses the reader on authority alone: the first release is someone else's. */
export function firstReleaseByOthers(putLive: HqDecision | undefined): boolean {
  return putLive !== undefined && !putLive.allow && FIRST_OTHERS_REFUSALS.has(codeOf(putLive));
}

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
