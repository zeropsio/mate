import type { AppWorkRow } from "@t3tools/client-runtime/data";
import {
  changeMerger,
  changePastActor,
  workDeliveryLine,
  workStandingActivity,
  workWords,
  type StandingReader,
  type WorkReleaseSelection,
} from "@t3tools/client-runtime/zerops";
import {
  changeReconnect,
  GITHUB_DISCONNECTED,
  notMergedReasonWords,
  standingRow,
  WAIT_FOR_GITHUB_RECONNECT,
} from "@t3tools/client-runtime/zerops/standingTable";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { workActivity, type WorkActivity } from "./ActivityLine";
import { workRowStanding } from "./work.logic";
import { workMoment } from "./workTime";

type NamedChange = (HqChange | HqNavigationChange) & {
  readonly mergedAt?: string | null | undefined;
};
type WorkStanding = {
  readonly words: string;
  readonly activity?: WorkActivity | undefined;
  readonly reconnect?: true;
};

interface WorkStandingEvidence {
  readonly row?: AppWorkRow | undefined;
  readonly reading?: boolean | undefined;
  readonly activity?: WorkActivity | undefined;
  readonly release?: WorkReleaseSelection | undefined;
}

export function workDisconnectedStanding(change: NamedChange): WorkStanding | undefined {
  if (change.standing?.change?.kind !== "blocked") return undefined;
  const reconnect = changeReconnect(change);
  return {
    words:
      reconnect === "wait"
        ? `${GITHUB_DISCONNECTED} · ${WAIT_FOR_GITHUB_RECONNECT}`
        : GITHUB_DISCONNECTED,
    ...(reconnect === "reconnect" ? { reconnect: true } : {}),
  };
}

/** A named read supplies the quieter standing for a bar or result box. */
export function workChangeStanding(
  change: NamedChange,
  reader: Pick<StandingReader, "mateName" | "userId" | "person">,
  { row: read, reading, activity: observed, release }: WorkStandingEvidence = {},
): WorkStanding {
  const disconnected = workDisconnectedStanding(change);
  if (disconnected !== undefined) return disconnected;
  const work = read ?? change.work;
  const state = work?.state;
  const standing = change.standing;
  const draft = standing?.draft;
  const accepted = change.acceptedVersion;
  const merge = standing?.change;
  const phrase = standingRow(change)?.phraseKey;
  const ask = read?.ask?.kind;
  const reason = phrase == null ? undefined : notMergedReasonWords(phrase);
  const reported = workActivity(read ?? workStandingActivity(standing));
  const activity = reported?.tone === "failed" ? reported : (observed ?? reported);
  if (activity?.tone === "failed" && reason !== undefined && read === undefined)
    return { words: activity.words, activity: { ...activity, reason } };
  if (activity !== undefined) return { words: activity.words, activity };

  if (state === "live" || state === "merged") {
    const delivery = workDeliveryLine(work, release);
    if (delivery?.words !== undefined) return { words: delivery.words };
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
  if (read?.state === "checked") return { words: workRowStanding(read).bar };
  if (draft?.kind === "ready") return { words: workWords({ state: "making", ask: "accept" }).bar };
  if (merge?.kind === "mergeable") {
    const actor = changePastActor(accepted?.acceptedBy, reader);
    const askedOf =
      change.asked === undefined
        ? undefined
        : (changePastActor(change.asked.userId, reader) ?? "a merger");
    return {
      words: workWords({
        state: "checked",
        actor,
        askedOf,
        at: askedOf === undefined ? workMoment(accepted?.acceptedAt) : undefined,
      }).bar,
    };
  }
  const phase = state ?? (draft == null ? undefined : "making");
  if (phase === undefined && reading) return { words: "Reading work status…" };
  return { words: workWords({ state: phase, ask }).bar };
}
