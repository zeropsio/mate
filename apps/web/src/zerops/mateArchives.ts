/**
 * The archives of the person's Mates, for Settings, Archive: which Mates are asked for theirs, the
 * chats they hold, and why each other Mate's chats are not here.
 */
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";
import type { EnvironmentId, LeaseKept, ScopedThreadRef, ThreadLease } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  accountReadsAtom,
  hqMateAddressAtom,
  shownHqNavigationAtom,
  shownMateVisibilityAtom,
} from "@t3tools/client-runtime/data";
import { MATE_STOP_WORDS } from "@t3tools/client-runtime/data/mateStatus";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import {
  environmentMates,
  orgMateRows,
  type MateRowFacts,
} from "@t3tools/client-runtime/data/projections/mate";
import { recordedMateFace, type ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import { mateHasNoContainer } from "@t3tools/client-runtime/zerops/candidates";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { agoWords } from "@t3tools/shared/timeWords";

import { useArchivedThreadSnapshots } from "../lib/archivedThreadsState";
import { useProjects } from "../state/entities";
import { hqMatesAtom, mateRowsAtom } from "../state/zerops";
import { useProjection } from "./accountData";
import { NO_MATE_ROWS } from "./mateRowFallback";
import { useMateRows } from "./useMateRows";
import { useNowMs } from "./useNowMs";

/** Whose a chat is: its Mate's name and face, and the project it works in where one is known. */
export interface ArchiveMate {
  readonly name: string;
  readonly face: ZeropsMateFace;
  readonly project: string | undefined;
}

export interface ArchivedChat {
  readonly thread: ScopedThreadRef;
  readonly title: string;
  readonly mate: ArchiveMate;
  /** When it was put away, in words. */
  readonly when: string | undefined;
  /** What its copy still holds, in words; absent once the copy went, or while zcp is being asked. */
  readonly left: string | undefined;
}

/** A Mate that is not up, so its archive cannot be read: nothing wakes it from here. */
export interface AwayArchive {
  readonly projectId: string;
  readonly mate: ArchiveMate;
  /** Why it is not up, in words. */
  readonly why: string;
}

/** A Mate that was asked for its archive and gave none. */
export interface UnreadArchive {
  readonly environmentId: ArchivedChat["thread"]["environmentId"];
  readonly mate: ArchiveMate;
  readonly message: string;
}

export interface MateArchives {
  /** An archive is still on its way. */
  readonly reading: boolean;
  /** How many Mates' archives are still to come, beyond the chats already here. */
  readonly pending: number;
  /** Newest put away first. */
  readonly chats: ReadonlyArray<ArchivedChat>;
  readonly unread: ReadonlyArray<UnreadArchive>;
  readonly away: ReadonlyArray<AwayArchive>;
  /** Reads one Mate's archive again. */
  readonly readAgain: (environmentId: EnvironmentId) => void;
  /** Leaves out a chat that was brought back, before its Mate's archive is read again. */
  readonly broughtBack: (thread: ScopedThreadRef) => void;
}

export const archivedChatKey = (thread: ScopedThreadRef) =>
  `${thread.environmentId}:${thread.threadId}`;

/** What the copies of an archived chat that zcp kept hold together. */
export function archivedLeftWords(leases: ReadonlyArray<ThreadLease> | undefined) {
  const kept = (leases ?? []).flatMap((lease) => lease.kept ?? []);
  const sum = (of: (left: LeaseKept) => number) => kept.reduce((all, left) => all + of(left), 0);
  return kept.length === 0
    ? undefined
    : WORK_CARD_WORDS.leftArchived(
        sum(({ files }) => files),
        sum(({ commits }) => commits),
        sum(({ sessions }) => sessions),
      );
}

const UNKNOWN_MATE_FACE = recordedMateFace(undefined);

interface ArchiveSource {
  readonly projectId: string;
  readonly environmentId: EnvironmentId | undefined;
  /** HQ says it is up, so its archive can be asked for without waking it. */
  readonly up: boolean;
}

/**
 * Every Mate the person may open, as HQ places them. Chats live on their Mate's computer alone: a
 * Mate that has none, or whose computer is being made, has nothing put away.
 */
const archiveSourcesAtom = Atom.make((get): ReadonlyArray<ArchiveSource> => {
  const account = get(accountReadsAtom);
  if (account?.orgId == null) return [];
  const rows = get(account.data.project(orgMateRows, account.orgId));
  const told = get(hqMatesAtom)?.mates;
  const bare = new Set(
    heldCandidates(get(mateRowsAtom))
      .rows.filter(mateHasNoContainer)
      .map(({ project }) => project.id),
  );
  return Object.entries(rows).flatMap(([projectId, { mate, noContainer, settingUp, stop }]) =>
    mate &&
    !noContainer &&
    settingUp !== true &&
    !bare.has(projectId) &&
    get(shownMateVisibilityAtom(projectId)) === "open"
      ? [
          {
            projectId,
            environmentId: told?.get(projectId)?.identity?.environmentId,
            // Zerops says a stop first: HQ holds it online until its link breaks.
            up: stop === undefined && get(hqMateAddressAtom(projectId)) !== null,
          },
        ]
      : [],
  );
}).pipe(Atom.withEquality(sameValue), Atom.withLabel("settings:archive-sources"));

const ONCE_IT_RUNS = "Its archived chats show here once it runs.";

/** Their own Mates first, then the ones that did something last. */
const byLikelihood = (a: MateRowFacts | undefined, b: MateRowFacts | undefined): number =>
  Number(b?.mine === true) - Number(a?.mine === true) || (b?.moment ?? 0) - (a?.moment ?? 0);

function awayWords(row: MateRowFacts): string {
  if (row.stop === undefined) return `Not answering right now. ${ONCE_IT_RUNS}`;
  return row.stop === "stopped"
    ? `${MATE_STOP_WORDS.stopped}. ${ONCE_IT_RUNS}`
    : `${MATE_STOP_WORDS[row.stop]} ${ONCE_IT_RUNS}`;
}

/** The archive of every Mate the person may open, while the calling page is open. */
export function useMateArchives(): MateArchives {
  const projects = useProjects();
  const now = useNowMs();
  const rows = useMateRows();
  const sources = useAtomValue(archiveSourcesAtom);
  const listed = useAtomValue(shownHqNavigationAtom).read === "read";
  const [brought, setBrought] = useState<ReadonlySet<string>>(new Set());
  // The order they are read in stands while the page does: what a Mate does meanwhile moves none.
  const readableKey = sources
    .flatMap(({ environmentId, up }) => (up && environmentId !== undefined ? [environmentId] : []))
    .toSorted()
    .join(",");
  const readable = useMemo(
    () =>
      sources
        .toSorted((a, b) => byLikelihood(rows[a.projectId], rows[b.projectId]))
        .flatMap(({ environmentId, up }) =>
          up && environmentId !== undefined ? [environmentId] : [],
        ),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the set of Mates, not their order
    [readableKey],
  );
  const environmentIds = useMemo(
    () => [
      ...new Set([
        ...sources.flatMap(({ environmentId }) => environmentId ?? []),
        ...projects.map((project) => project.environmentId),
      ]),
    ],
    [projects, sources],
  );
  const { snapshots, failures, isLoading, pending, readAgain } = useArchivedThreadSnapshots(
    environmentIds,
    readable,
  );
  const mates = useProjection(environmentMates, environmentIds, NO_MATE_ROWS);
  const projectOf = new Map(
    sources.map(({ environmentId, projectId }) => [environmentId, projectId]),
  );

  const mateOf = (row: MateRowFacts | undefined, workspace: string | undefined): ArchiveMate => ({
    name: row?.name ?? MATE_WORD,
    face: row?.face ?? UNKNOWN_MATE_FACE,
    project: row?.application?.name ?? workspace,
  });
  const rowOf = (environmentId: EnvironmentId): MateRowFacts | undefined =>
    rows[projectOf.get(environmentId) ?? ""] ?? mates[environmentId];

  const chats = snapshots
    .flatMap(({ environmentId, snapshot }) =>
      snapshot.threads.map((thread) => ({
        thread,
        environmentId,
        workspace: snapshot.projects.find((project) => project.id === thread.projectId)?.title,
      })),
    )
    .toSorted(
      (left, right) =>
        (right.thread.archivedAt ?? right.thread.createdAt).localeCompare(
          left.thread.archivedAt ?? left.thread.createdAt,
        ) || right.thread.id.localeCompare(left.thread.id),
    )
    .map(({ thread, environmentId, workspace }): ArchivedChat => ({
      thread: scopeThreadRef(environmentId, thread.id),
      title: thread.title,
      mate: mateOf(rowOf(environmentId), workspace),
      when: agoWords(thread.archivedAt ?? thread.createdAt, now, { style: "sentence" }),
      left: archivedLeftWords(thread.leases),
    }))
    // Back already; its Mate's archive is read again behind it.
    .filter(({ thread }) => !brought.has(archivedChatKey(thread)));

  const inMemory = new Set(snapshots.map(({ environmentId }) => environmentId));
  const away = sources
    .flatMap(({ projectId, environmentId, up }): ReadonlyArray<AwayArchive> => {
      const row = rows[projectId];
      if (up || row === undefined || row.deleting) return [];
      if (environmentId !== undefined && inMemory.has(environmentId)) return [];
      return [{ projectId, mate: mateOf(row, undefined), why: awayWords(row) }];
    })
    .toSorted((a, b) => byLikelihood(rows[a.projectId], rows[b.projectId]));

  return {
    reading: isLoading || !listed,
    pending,
    chats,
    unread: failures.map((failure) => ({
      environmentId: failure.environmentId,
      mate: mateOf(rowOf(failure.environmentId), undefined),
      message: failure.message,
    })),
    away,
    readAgain,
    broughtBack: (thread) => setBrought((before) => new Set([...before, archivedChatKey(thread)])),
  };
}
