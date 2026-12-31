/**
 * What a calm place's row says under its name on the project page: what it runs and since when.
 * Production its version and the day it went out, or the version a roll back went back to and who
 * made it; a Stage the day what it runs was chosen. The release's own words (its sheet, its
 * changes) are Production's page's.
 */
import { LANDED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import { RELEASE_ROW_WORDS } from "../ZeropsReleaseRows";

/** What production runs, as its row says it: its tag, when, and the release a roll back went to. */
export interface LiveRelease {
  readonly tag: string;
  /** Its row's word: Live, Went live or Pushed. */
  readonly word: string;
  /** When it went out, in the page's one form (`formatReleaseMoment`). */
  readonly when: string | undefined;
  /** The release a roll back went back to. */
  readonly backTo: string | undefined;
  /** Who made it, as the reader knows them ("you" for themselves). */
  readonly by: string | undefined;
}

/** A moment inside a sentence: "today 10:19", "Dec 17". */
const inSentence = (when: string): string =>
  when.replace(/^(Today|Yesterday)/u, (day) => day.toLowerCase());

/**
 * Production's words: its version and since when, or when it went live where nothing confirms it
 * still runs; a roll back the version it went back to, and who.
 */
export function LiveSays({ live }: { readonly live: LiveRelease }) {
  const what =
    live.backTo === undefined
      ? live.tag
      : [
          RELEASE_ROW_WORDS.rolledBack,
          live.backTo,
          ...(live.by === undefined ? [] : [RELEASE_ROW_WORDS.by(live.by)]),
        ].join(" ");
  return (
    <span className="min-w-0 truncate">
      {live.when === undefined
        ? what
        : live.backTo === undefined
          ? `${what}, ${live.word === LANDED_WORDS.live ? "live since" : live.word.toLowerCase()} ${inSentence(live.when)}`
          : `${what}, ${inSentence(live.when)}`}
    </span>
  );
}

/** A Stage's words: since when it runs what it runs. */
export function StageSays({ when }: { readonly when: string | undefined }) {
  return when === undefined ? null : (
    <span className="min-w-0 truncate">{`Updated ${inSentence(when)}`}</span>
  );
}
