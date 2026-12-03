import type { AppWorkRow } from "@t3tools/client-runtime/data";
import {
  changeMerger,
  changePastActor,
  workStandingActivity,
  workWords,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { notMergedReasonWords, standingRow } from "@t3tools/client-runtime/zerops/standingTable";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { workActivity, type WorkActivity } from "./ActivityLine";
import { workMoment } from "./workTime";

type NamedChange = (HqChange | HqNavigationChange) & {
  readonly mergedAt?: string | null | undefined;
};
type WorkStanding = { readonly words: string; readonly activity?: WorkActivity | undefined };

interface WorkStandingEvidence {
  readonly row?: AppWorkRow | undefined;
  readonly reading?: boolean | undefined;
  readonly activity?: WorkActivity | undefined;
}

/** A named read supplies the quieter standing for a bar or result box. */
export function workChangeStanding(
  change: NamedChange,
  reader: Pick<StandingReader, "mateName" | "userId" | "person">,
  { row: read, reading, activity: observed }: WorkStandingEvidence = {},
): WorkStanding {
  const state = read?.state ?? change.work?.state;
  const standing = change.standing;
  const draft = standing?.draft;
  const accepted = change.acceptedVersion;
  const merge = standing?.change;
  const ask = read?.ask?.kind;
  const phrase = standingRow(change)?.phraseKey;
  const reason = phrase == null ? undefined : notMergedReasonWords(phrase);
  const activity =
    observed ??
    (read === undefined ? workActivity(workStandingActivity(standing)) : workActivity(read));
  if (activity?.tone === "failed" && reason !== undefined && read === undefined)
    return { words: activity.words, activity: { ...activity, reason } };
  if (activity !== undefined) return { words: activity.words, activity };

  if (state === "live" || state === "merged") {
    const actor = state === "merged" ? changeMerger(change, reader) : undefined;
    return {
      words: workWords({
        state,
        actor,
        at: workMoment(state === "live" ? read?.liveAt : (change.mergedAt ?? undefined)),
        tag: (read?.stands ?? change.work?.stands)?.liveIn,
      }).bar,
    };
  }
  if (phrase === "dropped-in-mate" || phrase === "dropped-on-github") {
    const who =
      "closedByMate" in change && change.closedByMate === true ? ` by ${reader.mateName}` : "";
    const when = "closedAt" in change ? workMoment(change.closedAt ?? undefined, " ") : undefined;
    return { words: `Dropped${who}${when ?? ""} · its code is kept` };
  }
  if (read?.ask?.kind === "merge") {
    const actor =
      accepted === undefined
        ? read.acceptedBy
        : (changePastActor(accepted.acceptedBy, reader) ?? null);
    return {
      words: workWords({
        state,
        ask,
        actor,
        at: workMoment(accepted?.acceptedAt ?? read.acceptedAt ?? read.ask.since),
      }).bar,
    };
  }
  if (draft?.kind === "ready") return { words: workWords({ state: "making", ask: "accept" }).bar };
  if (merge?.kind === "mergeable") {
    if (change.asked !== undefined) {
      const actor = changePastActor(change.asked.userId, reader) ?? "a merger";
      return { words: workWords({ state: "checked", ask: "asked-to-merge", actor }).bar };
    }
    const actor = changePastActor(accepted?.acceptedBy, reader);
    return {
      words: workWords({
        state: "checked",
        actor,
        at: workMoment(accepted?.acceptedAt),
      }).bar,
    };
  }
  const phase = state ?? (draft == null ? undefined : "making");
  if (phase === undefined && reading) return { words: "Reading work status…" };
  return { words: workWords({ state: phase, ask }).bar };
}
