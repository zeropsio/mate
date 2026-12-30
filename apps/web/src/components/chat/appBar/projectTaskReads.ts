/**
 * What a project's app bar lists its Mates' work from, as HQ holds them: the Board's tasks, the
 * application's open and landed Work, each open Draft's mark, and whether HQ sent changes this build could not
 * read. The bar reads them (`MateAppBar`), and so does a Mate's tasks button off its conversation
 * (`useMateTaskCounts`), so both count one list.
 */
import { appWorkActiveRows, appWorkIsReading, appWorkRows } from "@t3tools/client-runtime/data";
import {
  draftMarks,
  unreadChanges,
  type DraftMark,
} from "@t3tools/client-runtime/data/projections/work";
import { mateBar, type MateBarRelease } from "@t3tools/client-runtime/zerops/mateBar";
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
 * A Mate's open work as its tasks button counts it off its conversation, its Drafts and those in
 * review apart: the rows its app bar
 * lists from what HQ holds (`mateBar`, `tasksPanelView`). Its crews' own runs and pieces are read
 * from its conversation's server, so only its bar there adds those. The bar holds its rows until
 * every read it joins has answered; the count reads no release, so it counts that one read.
 */
export function useMateTaskCounts(
  groupId: string,
  mateProjectId: string,
): Pick<ReturnType<typeof tasksPanelView>, "read" | "open" | "drafts" | "review"> {
  const reads = useProjectTaskReads(groupId);
  const { read, open, drafts, review } = tasksPanelView(
    mateBar({
      mateProjectId,
      ...reads,
      builderWork: [],
      crews: [],
      live: null,
      release: NOTHING_TO_RELEASE,
    }),
  );
  return { read, open, drafts, review };
}
