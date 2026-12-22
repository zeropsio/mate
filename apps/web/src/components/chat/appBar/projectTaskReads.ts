/**
 * What a project's app bar lists its Mates' work from, as HQ holds them: the Board's tasks, the
 * application's open and landed Work, each open Draft's mark, and whether HQ sent changes this build could not
 * read. The bar reads them (`MateAppBar`), and so does a Mate's tasks button off its conversation
 * (`useMateOpenTaskCount`), so both count one list.
 */
import { appWorkActiveRows, appWorkIsReading, appWorkRows } from "@t3tools/client-runtime/data";
import {
  draftMarks,
  unreadChanges,
  type DraftMark,
} from "@t3tools/client-runtime/data/projections/work";
import {
  mateBar,
  type MateBarRelease,
  type MateBarRow,
} from "@t3tools/client-runtime/zerops/mateBar";
import { unreadChangesWords } from "@t3tools/client-runtime/zerops/phaseWords";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAppWork } from "~/zerops/useAppWork";
import { useAppNeedsYou } from "~/zerops/useNeedsYou";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";

import { tasksPanelView } from "./tasksPanel.logic";

/** Every change HQ sent was read, until a held detail says otherwise. */
const ALL_READ = Atom.make(0);
const NO_MARKS = Atom.make<Readonly<Record<string, DraftMark>>>({});
const NO_TASKS: never[] = [];

/** No application: no Release is drawn (`releaseCard`), and the bar counts it read. */
export const NOTHING_TO_RELEASE: MateBarRelease = {
  look: "rest",
  said: "",
  opens: { kind: "card" },
  waits: null,
};

export function useProjectTaskReads(groupId: string | null) {
  const tasksRead = useAppTaskSource("hqAppTasks", groupId).read.setting;
  // No application, nothing to read: its stops count nothing.
  const tasks = groupId === null ? NO_TASKS : tasksRead.state === "known" ? tasksRead.held : null;
  const work = useAppWork(groupId);
  // HQ's open Work of the application, once read: Drafts and Pull requests.
  const openWork = useMemo(() => {
    if (groupId === null) return NO_TASKS;
    if (appWorkIsReading(work)) return null;
    const { making, checked } = appWorkActiveRows(work);
    return [...making, ...checked];
  }, [groupId, work]);
  // And what landed: what the next release carries, and what the latest one brought live.
  const landedWork = useMemo(() => {
    if (groupId === null) return NO_TASKS;
    if (appWorkIsReading(work)) return null;
    return [
      ...appWorkRows(work, work.answer?.release.carries),
      ...appWorkRows(work, work.answer?.phases.live),
    ];
  }, [groupId, work]);
  const orgId = useAccountOrgId();
  const { asks } = useAppNeedsYou(groupId);
  // Where each open Draft's card stands: whether its row failed.
  const marks = useProjection(
    draftMarks,
    orgId === null || groupId === null ? null : { orgId, appId: groupId },
    NO_MARKS,
  );
  // HQ sent changes this build could not read: the stops' counts are not whole.
  const unread = unreadChangesWords(
    useProjection(
      unreadChanges,
      orgId === null || groupId === null ? null : { orgId, appId: groupId },
      ALL_READ,
    ),
  );
  return { tasks, openWork, landedWork, asks, marks, unread };
}

/**
 * How many open tasks a Mate's tasks button counts off its conversation: the rows its app bar
 * lists from what HQ holds (`mateBar`, `tasksPanelView`). Its crews' own runs and pieces are read
 * from its conversation's server, so only its bar there adds those. The bar holds its rows until
 * every read it joins has answered; the count reads no release, so it counts that one read.
 */
export function useMateOpenTaskCount(groupId: string, mateProjectId: string): number {
  const reads = useProjectTaskReads(groupId);
  return tasksPanelView(
    mateBar({
      mateProjectId,
      ...reads,
      builderWork: [],
      crews: [],
      live: null,
      release: NOTHING_TO_RELEASE,
    }),
  ).open;
}

const NO_OPEN_DRAFTS: ReadonlyArray<MateBarRow> = [];

/**
 * The Mate's own open Drafts (Drafts and Pull requests) as its work list holds them, each with
 * its number, title, stop and whether it waits on the reader: what the side panel's head lists.
 * `null` until every read the list joins has answered.
 */
export function useMateDraftRows(
  groupId: string | undefined,
  mateProjectId: string | undefined,
): ReadonlyArray<MateBarRow> | null {
  const { tasks, openWork, landedWork, asks, marks, unread } = useProjectTaskReads(groupId ?? null);
  return useMemo(() => {
    if (groupId === undefined || mateProjectId === undefined) return NO_OPEN_DRAFTS;
    const { inProgress, inReview } = mateBar({
      mateProjectId,
      tasks,
      openWork,
      landedWork,
      asks,
      marks,
      unread,
      builderWork: [],
      crews: [],
      live: null,
      release: NOTHING_TO_RELEASE,
    });
    if (inProgress === null || inReview === null) return null;
    return [...inProgress, ...inReview].filter(
      (row) => row.number !== undefined && row.mate === undefined,
    );
  }, [asks, groupId, landedWork, marks, mateProjectId, openWork, tasks, unread]);
}
