import { lastKnownMateWords, MATE_AWAY_GRACE_MS } from "./lastKnownMate.logic";
/**
 * How the left menu reads each Mate it draws: what its row says (`useMateRowActivity` — its
 * attention as the account's store holds it, at rest while that word is not of now) and
 * whether it is still in its first minutes (`mateComing` — HQ's birth of it, then its project on
 * the way up and the platform's verdict on its creation). The menu, the folded headings and
 * the waiting faces read the same answers; the projects page reads the same words.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import type { CandidatePresence } from "@t3tools/client-runtime/zerops/projections";
import { Atom } from "effect/reactivity";
import {
  accountReadsAtom,
  mateAwaySince,
  mateLink as mateLinkProjection,
  hqMatePresenceAtom,
  hqProjectPersonAtom,
  mateAttentionAtom,
  shownAttentionProjectsAtom,
} from "@t3tools/client-runtime/data";
import { useCallback, useMemo, useState } from "react";

import { environmentsWithSnapshotAtom } from "../state/shell";
import { hqMainChatsAtom } from "../state/zerops";
import { restingActivity, type ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { mateActivityAtom } from "./mateActivityAtoms";
import type { MatesActivity } from "./useZeropsAgentActivity";
import { useRowLinks } from "./accountEnvironments";
import {
  mateBirthReadOf,
  mateArrival,
  mateComingDeadlines,
  mateComingInputOf,
  type MateComing,
} from "@t3tools/client-runtime/data";
import { useWakeAt } from "./useNowMs";
import { useProjectCreations } from "./useProjectCreations";
import { useZeropsFirstBuilds } from "./useZeropsFirstBuilds";
import { useSharedBirthState } from "./sharedBirths";

/**
 * What a Mate's row says (`useMatesActivity`), for a candidate the menu lists: by its project, else
 * by the environment its connected socket runs.
 */
export function useMateRowActivity(
  activity: MatesActivity,
): (candidate: ZeropsCandidate) => ZeropsAgentActivity | undefined {
  return useCallback(
    (candidate: ZeropsCandidate) =>
      activity.ofProject(candidate.project.id) ??
      (candidate.group === "connected" && candidate.environmentId !== undefined
        ? activity.ofEnvironment(candidate.environmentId)
        : undefined),
    [activity],
  );
}

/**
 * The main chat HQ names for each Mate, by its project — its overview's main chat in its
 * environment: what opening a Mate this page holds no socket to routes to, the route connecting it.
 */
export function useHqMainChats(): (projectId: string) => ScopedThreadRef | undefined {
  const chats = useAtomValue(hqMainChatsAtom);
  return useCallback((projectId: string) => chats[projectId]?.chat, [chats]);
}

/**
 * A Mate's one answer, at rest — what its menu row reads (`mateActivityAtom`), with nothing only
 * true now, its time that answer's own; undefined where that answer is.
 */
export function useToldActivity(projectId: string): ZeropsAgentActivity | undefined {
  const activity = useAtomValue(mateActivityAtom(projectId));
  return useMemo(
    () => (activity === undefined ? undefined : restingActivity(activity)),
    [activity],
  );
}

export function useLastKnownMateWords(
  projectId: string | null | undefined,
  name: string,
): string | undefined {
  const awaySince = useMateHqOfflineSince(projectId);
  return lastKnownMateWords(useToldActivity(projectId ?? ""), name, awaySince);
}

/**
 * Whether a Mate's row may say "Nothing asked yet" without taking it back: its attention value is
 * known — a row's words come off it (`mateActivityAtom`), so none known yet says nothing of what
 * was asked —, and HQ's overview names its chats and HQ's person facts of its project are read, or
 * its connected environment's shell arrived. Until then the row's line stays empty. The menu and
 * the projects page read this one answer.
 */
export const mateConversationsReadAtom = Atom.make((get) => {
  const read = get(environmentsWithSnapshotAtom);
  const told = new Set(get(hqMatesWithMainAtom).split("\n"));
  const attended = new Set(get(matesWithAttentionAtom).split("\n"));
  return (candidate: Pick<ZeropsCandidate, "project" | "group" | "environmentId">) =>
    attended.has(candidate.project.id) &&
    (told.has(candidate.project.id) ||
      (candidate.group === "connected" &&
        candidate.environmentId !== undefined &&
        read.has(candidate.environmentId)));
}).pipe(Atom.withLabel("mate-conversations-read"));

export function useMateConversationsRead(): (candidate: ZeropsCandidate) => boolean {
  return useAtomValue(mateConversationsReadAtom);
}

/**
 * The Mates HQ told what outranks "Nothing asked yet" besides their attention — its overview names
 * their main chat and their project's person facts are read — as one key: it changes when one
 * gains or loses that, not on every word HQ relays.
 */
const hqMatesWithMainAtom = Atom.make((get) => {
  const ids: string[] = [];
  for (const [projectId, mate] of Object.entries(get(hqMainChatsAtom))) {
    if (mate.read && get(hqProjectPersonAtom(projectId))?.everSignedIn !== undefined) {
      ids.push(projectId);
    }
  }
  return ids.join("\n");
}).pipe(Atom.withLabel("hq-mates-with-main"));

/** The Mates whose attention value is known, as one key: it changes when one gains or loses it. */
const matesWithAttentionAtom = Atom.make((get) =>
  get(shownAttentionProjectsAtom)
    .filter((projectId) => get(mateAttentionAtom(projectId)).attention !== null)
    .join("\n"),
).pipe(Atom.withLabel("mates-with-attention"));

/**
 * Whether a Mate the menu lists is still in its first minutes, as its row says it, the same on
 * every device: while HQ's birth of it is open, that birth's line and clock (`comingOfBirth`);
 * after its hello ends the birth, the Mate's own arrival — its project on the way up, its first
 * build's process, the platform's verdict on its creation (read as the projects page reads them),
 * its link.
 */
export function useMateComingOf(
  candidates: ReadonlyArray<ZeropsCandidate>,
): (candidate: ZeropsCandidate) => MateComing | undefined {
  const births = useSharedBirthState();
  const mateLink = useRowLinks(candidates);
  const verdicts = useProjectCreations(candidates);
  const firstBuilds = useZeropsFirstBuilds(candidates);
  const wokeAt = useComingClock(candidates);
  return useCallback(
    (candidate: ZeropsCandidate) => {
      const { id } = candidate.project;
      return mateArrival(
        mateComingInputOf(
          {
            birth: mateBirthReadOf(births, id),
            // A new getter at each deadline (`useComingClock`), even if nothing else changed.
            nowMs: Math.max(Date.now(), wokeAt),
            link: mateLink(candidate),
            creation: verdicts.get(id),
            processRead: firstBuilds.get(id),
          },
          candidate,
        ),
      ).coming;
    },
    [births, firstBuilds, mateLink, verdicts, wokeAt],
  );
}

/**
 * The moment a listed Mate's coming-up line may last have changed by time alone
 * (`mateComingDeadlines`): its arrival's window closing and its first build's grace running out.
 * The line's getter is a new function at each, and the menu's list reads it anew only then: a
 * deadline left out here is a line that stays.
 */
export function useComingClock(candidates: ReadonlyArray<ZeropsCandidate>): number {
  return useWakeAt(
    useMemo(() => candidates.flatMap((candidate) => mateComingDeadlines(candidate)), [candidates]),
  );
}

/** Since when this tab is without the Mate, through the target's keyed account state. */
const mateAwaySinceAtom = Atom.family((key: string) =>
  Atom.make((get): number | undefined => {
    const account = get(accountReadsAtom);
    if (account === null) return undefined;
    const link = get(account.data.project(mateLinkProjection, key));
    return link === null ? undefined : mateAwaySince(link)?.wall;
  }),
);

/** HQ transport loss is not evidence that a Mate went offline. */
export function useMateOfflineSince(
  projectId: string | null | undefined,
  key?: string,
  computer?: CandidatePresence,
): string | undefined {
  const presence = useMateHqOfflineSince(projectId, computer);
  const awaySince = useAtomValue(mateAwaySinceAtom(key ?? projectId ?? ""));
  return awaySince === undefined ? presence : new Date(awaySince).toISOString();
}

/**
 * Since when HQ's presence says a Mate is away, without this tab's own socket. A Mate that has no
 * computer is away to HQ too: while the services that say so are unread (`presence` unknown), it
 * is not said to be away.
 */
export function useMateHqOfflineSince(
  projectId: string | null | undefined,
  computer?: CandidatePresence,
): string | undefined {
  const presence = useAtomValue(hqMatePresenceAtom(projectId ?? ""));
  return presence?.online === false && computer !== "unknown" ? presence.since : undefined;
}

/**
 * Now, for how long a Mate has been away (`mateAwaySettling`): the later of the moment its grace
 * ran out while this row watched and the moment this row learned the current `offlineSince`. A row
 * that waited out a restart says it isn't answering on time, and only then; a row that learns of
 * the absence after the grace (HQ's word reaches a tab without a socket ~60 s late) says it at
 * once, never treating old news as a blink. The learned moment follows `offlineSince` back to
 * `undefined`, so a later stop is learned afresh.
 */
export function useMateAwayNow(offlineSince: string | undefined): number {
  const graceEnds =
    offlineSince === undefined ? Number.NaN : Date.parse(offlineSince) + MATE_AWAY_GRACE_MS;
  const wokeAt = useWakeAt(Number.isFinite(graceEnds) ? [graceEnds] : []);
  const [learned, setLearned] = useState(() => ({ since: offlineSince, at: Date.now() }));
  if (learned.since !== offlineSince) {
    const next = { since: offlineSince, at: Date.now() };
    setLearned(next);
    return Math.max(wokeAt, next.at);
  }
  return Math.max(wokeAt, learned.at);
}
