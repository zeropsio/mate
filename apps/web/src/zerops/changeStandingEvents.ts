import type { HqChange } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { standingRow, type StandingPhraseKey } from "@t3tools/client-runtime/zerops/standingTable";

type EndingPhrase = Extract<StandingPhraseKey, `merged-${string}` | `dropped-${string}`>;

export interface ChangeStandingEvent {
  readonly key: string;
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly at: string;
  readonly phraseKey: "accepted" | EndingPhrase;
  readonly version?: number;
}

function endingOf(phrase: StandingPhraseKey | null | undefined) {
  switch (phrase) {
    case "merged-in-mate":
    case "merged-on-github":
    case "merged-as-part-of":
      return "merged";
    case "dropped-in-mate":
    case "dropped-on-github":
      return "dropped";
    default:
      return undefined;
  }
}

function isEndingPhrase(phrase: StandingPhraseKey | null | undefined): phrase is EndingPhrase {
  return endingOf(phrase) !== undefined;
}

/** One event per published version or ending in the reader's HQ detail. */
export function changeStandingEvents(
  changes: ReadonlyArray<HqChange> | undefined,
  mateProjectId: string,
): ReadonlyArray<ChangeStandingEvent> {
  const events = new Map<string, ChangeStandingEvent>();
  for (const change of changes ?? []) {
    if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) continue;
    const { standing, acceptedVersion, repo, number } = change;
    if (standing === undefined || standingRow(change) === undefined) continue;
    const subject = { repository: repo, number };
    const key = `${change.appId}:${repo}#${number}`;
    for (const version of [
      ...(change.versions ?? []),
      ...(acceptedVersion ? [acceptedVersion] : []),
    ]) {
      const fact = `${key}:accepted:${version.number}`;
      events.set(fact, {
        ...subject,
        key: fact,
        at: version.acceptedAt,
        title: version.title,
        phraseKey: "accepted",
        version: version.number,
      });
    }
    const phraseKey = standingRow({ ...change, standing: { ...standing, draft: null } })?.phraseKey;
    if (!isEndingPhrase(phraseKey)) continue;
    const ending = endingOf(phraseKey);
    const at = ending === "merged" ? (change.mergedAt ?? change.closedAt) : change.closedAt;
    if (at === null) continue;
    const fact = `${key}:${ending}`;
    events.set(fact, { ...subject, key: fact, at, title: change.title, phraseKey });
  }
  return [...events.values()].sort(
    (a, b) => a.at.localeCompare(b.at) || (a.version ?? Infinity) - (b.version ?? Infinity),
  );
}
