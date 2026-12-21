import { useAtomValue } from "@effect/atom-react";
import { shownMateActionTargetsAtom, type ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useCallback, useMemo, useState } from "react";

import { useUiStateStore } from "~/uiStateStore";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useBellMates } from "~/zerops/bellMates";
import { useStopConversation } from "~/zerops/conversationStop";
import { NO_MATE_ROWS, rowName } from "~/zerops/mateRowFallback";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";

import { mateOperationPresses } from "./mateMenu.logic";
import { useMateActions } from "./useMateActions";
import { noticeDoor } from "~/lib/notices";

/** A stopped operation's press on the row (`mateOperationPresses`). */
interface SidebarOperationPress {
  readonly id: string;
  readonly word: "End" | "Continue";
  readonly label: string;
  readonly onSelect: () => void;
}

export interface SidebarMateActions {
  readonly muted: boolean;
  /** Its stopped operation's End and Continue, beside its stopped line. */
  readonly operation: ReadonlyArray<SidebarOperationPress>;
  readonly toggleUnread?: (() => void) | undefined;
  readonly stop?: (() => void) | undefined;
}

const pressIds = (presses: ReadonlyArray<SidebarOperationPress>) =>
  presses.map(({ id }) => id).join(" ");

/** Memoised rows keep their callbacks while the same presses are offered. */
function createActionReader() {
  const built = new WeakMap<
    ZeropsCandidatePresentation,
    { latest: SidebarMateActions; readonly handed: SidebarMateActions }
  >();
  return (candidate: ZeropsCandidatePresentation, latest: SidebarMateActions) => {
    const held = built.get(candidate);
    if (
      held !== undefined &&
      held.handed.muted === latest.muted &&
      (held.handed.toggleUnread === undefined) === (latest.toggleUnread === undefined) &&
      (held.handed.stop === undefined) === (latest.stop === undefined) &&
      pressIds(held.handed.operation) === pressIds(latest.operation)
    ) {
      held.latest = latest;
      return held.handed;
    }
    const current: { latest: SidebarMateActions; readonly handed: SidebarMateActions } = {
      latest,
      handed: {
        muted: latest.muted,
        toggleUnread:
          latest.toggleUnread === undefined
            ? undefined
            : () => {
                current.latest.toggleUnread?.();
              },
        stop:
          latest.stop === undefined
            ? undefined
            : () => {
                current.latest.stop?.();
              },
        operation: latest.operation.map((press) => ({
          ...press,
          onSelect: () => {
            current.latest.operation.find(({ id }) => id === press.id)?.onSelect();
          },
        })),
      },
    };
    built.set(candidate, current);
    return current.handed;
  };
}

/** Each chat's last finished turn by thread key, the last map kept while it reads the same. */
function createCompletedAtReader(): (
  threads: ReadonlyArray<EnvironmentThreadShell>,
) => ReadonlyMap<string, string> {
  let last: ReadonlyMap<string, string> = new Map();
  return (threads) => {
    const byThread = new Map<string, string>();
    for (const thread of threads) {
      const at = thread.latestTurn?.completedAt;
      if (at !== null && at !== undefined) byThread.set(`${thread.environmentId}:${thread.id}`, at);
    }
    const same =
      byThread.size === last.size && [...byThread].every(([key, at]) => last.get(key) === at);
    if (!same) last = byThread;
    return last;
  };
}

/**
 * Each Mate row's quick presses (`actionsOf`), and the dialogs its operation's End opens, which the
 * sidebar mounts once.
 */
export function useSidebarMateActions(threads: ReadonlyArray<EnvironmentThreadShell>) {
  const markThreadUnread = useUiStateStore((store) => store.markThreadUnread);
  const markThreadVisited = useUiStateStore((store) => store.markThreadVisited);
  const stopConversation = useStopConversation();
  const targets = useAtomValue(shownMateActionTargetsAtom);
  const orgId = useAccountOrgId();
  const mateRows = useProjection(orgMateRows, orgId, NO_MATE_ROWS);
  const bellMates = useBellMates()[orgId ?? ""]?.mates;
  const [completedAtOf] = useState(createCompletedAtReader);
  const completedAt = useMemo(() => completedAtOf(threads), [completedAtOf, threads]);
  const [readActions] = useState(createActionReader);
  const mateActions = useMateActions();
  const { actionsFor } = mateActions;

  const actionsOf = useCallback(
    (candidate: ZeropsCandidatePresentation, activity: ZeropsAgentActivity | undefined) => {
      const target = targets[candidate.project.id];
      const environmentId = candidate.environmentId ?? target?.environmentId;
      const finished =
        activity === undefined
          ? undefined
          : (completedAt.get(activity.threadKey) ??
            (target?.threadId === activity.threadId ? target.completedAt : undefined));
      return readActions(candidate, {
        muted:
          bellMates?.some(
            ({ own, projectId, rings }) => projectId === candidate.project.id && own && !rings,
          ) === true,
        // A failed hand-over's Hand over again stays in the row's menu: the row's narrow line end
        // holds End and Continue, and the failure words it would cover.
        operation: mateOperationPresses(actionsFor(candidate).entries).flatMap(
          ({ id, word, label, onSelect }) =>
            word === "End" || word === "Continue" ? [{ id, word, label, onSelect }] : [],
        ),
        toggleUnread:
          activity === undefined || finished === undefined
            ? undefined
            : () => {
                if (activity.unread)
                  markThreadVisited(activity.threadKey, new Date().toISOString());
                else markThreadUnread(activity.threadKey, finished);
              },
        // The same stop command the composer sends: the turn and everything it started.
        stop:
          environmentId === undefined || activity?.face !== "working"
            ? undefined
            : () => {
                void stopConversation({
                  environmentId,
                  threadId: activity.threadId,
                  turnId: activity.turnId ?? null,
                  turnOver: activity.waitsOnHelpers === true,
                }).then((answer) => {
                  if (answer.kind === "refused") {
                    noticeDoor.add({
                      type: "error",
                      title: `Could not stop ${rowName(mateRows, candidate.project.id)}`,
                      description: answer.reason,
                    });
                  }
                });
              },
      });
    },
    [
      actionsFor,
      bellMates,
      completedAt,
      markThreadUnread,
      markThreadVisited,
      mateRows,
      readActions,
      stopConversation,
      targets,
    ],
  );
  return { actionsOf, dialogs: mateActions.dialogs };
}
