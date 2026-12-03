import { changeWorkKey, type AppWorkRow } from "@t3tools/client-runtime/data";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { useRightPanelStore, type WorkPageTarget } from "~/rightPanelStore";
import { useAppWork } from "~/zerops/useAppWork";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardRows } from "../projectAutomation/TaskPanel";
import { MergedStep } from "./MergedStep";
import { WorkDetail } from "./WorkDetail";
import { WorkTaskDetail } from "./WorkTaskDetail";

export function WorkPage({
  target,
  threadRef,
}: {
  readonly target: WorkPageTarget;
  readonly threadRef: ScopedThreadRef;
}) {
  const { groupId } = target;
  const close = () => useRightPanelStore.getState().closeSurface(threadRef, `work:${groupId}`);
  return (
    <section
      aria-label="Work"
      className="mx-auto flex h-full w-full max-w-180 min-h-0 min-w-0 flex-col"
    >
      {target.mergedStep === undefined ? (
        <WorkSelectionDetail onClose={close} target={target} threadRef={threadRef} />
      ) : (
        <MergedStep groupId={groupId} onBack={close} onLive={close} step={target.mergedStep} />
      )}
    </section>
  );
}

function WorkSelectionDetail({
  onClose,
  target,
  threadRef,
}: {
  readonly onClose: () => void;
  readonly target: Extract<WorkPageTarget, { readonly work: unknown }>;
  readonly threadRef: ScopedThreadRef;
}) {
  const { groupId, work, look } = target;
  const { answer, rows } = useAppWork(groupId);
  const mates = useZeropsReviewMates(groupId);
  const selected =
    "taskId" in work
      ? [...rows.values()].find((row) => row.task === work.taskId && row.change !== null)
      : rows.get(changeWorkKey(work.repository, work.number));
  const change = "taskId" in work ? selected?.change : undefined;
  const pull =
    "taskId" in work
      ? change == null
        ? undefined
        : { repository: change.repo, number: change.number }
      : work;
  function show(next: WorkPageTarget) {
    useRightPanelStore.getState().openWork(threadRef, next);
  }
  if (pull !== undefined) {
    return (
      <WorkDetail
        groupId={groupId}
        key={`${scopedThreadKey(threadRef)}:${changeWorkKey(pull.repository, pull.number)}`}
        look={
          look === undefined
            ? undefined
            : { back: () => show({ groupId, work }), runRequest: look.runRequest }
        }
        mateOf={(id) => mates.get(id)}
        onBack={onClose}
        onConfirmDrop={"taskId" in work ? () => show({ groupId, work: pull }) : undefined}
        onLook={(runRequest) => show({ groupId, work, look: { runRequest } })}
        release={answer?.release}
        row={selected}
        threadRef={threadRef}
        work={pull}
      />
    );
  }
  if ("taskId" in work) {
    return (
      <TaskSelection
        groupId={groupId}
        key={`${scopedThreadKey(threadRef)}:${work.taskId}`}
        onClose={onClose}
        row={rows.get(`t:${work.taskId}`)}
        select={(taskId) => show({ groupId, work: { taskId } })}
        taskId={work.taskId}
      />
    );
  }
  return null;
}

function TaskSelection({
  groupId,
  onClose,
  row,
  select,
  taskId,
}: {
  readonly groupId: string;
  readonly onClose: () => void;
  readonly row: AppWorkRow | undefined;
  readonly select: (taskId: string) => void;
  readonly taskId: string;
}) {
  const { board } = useAppBoard(groupId);
  const rows = boardRows(board);
  return (
    <WorkTaskDetail
      board={{ ...board, onPick: select }}
      onBack={onClose}
      row={rows.get(taskId)}
      rows={rows}
      work={row}
    />
  );
}
