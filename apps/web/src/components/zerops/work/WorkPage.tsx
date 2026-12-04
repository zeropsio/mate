import { useRouter } from "@tanstack/react-router";
import { openChatWork, useWorkConversation } from "~/zerops/chatWorkLocation";
import { changeWorkKey, type AppWorkRow } from "@t3tools/client-runtime/data";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { useRightPanelStore, type WorkPageTarget } from "~/rightPanelStore";
import { workKey } from "~/zerops/mainViewSwitch";
import { useAppWork } from "~/zerops/useAppWork";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardRows } from "../projectAutomation/boardView";
import { MergedStep } from "./MergedStep";
import { WorkDetail } from "./WorkDetail";
import { WorkTaskDetail } from "./WorkTaskDetail";

export function WorkPage({
  target,
  threadRef,
  onClose,
}: {
  readonly target: WorkPageTarget;
  readonly threadRef: ScopedThreadRef;
  readonly onClose?: () => void;
}) {
  const router = useRouter();
  const { groupId } = target;
  const close =
    onClose ?? (() => useRightPanelStore.getState().closeSurface(threadRef, `work:${groupId}`));
  return (
    <section
      aria-label="Work"
      className="mx-auto flex h-full w-full max-w-180 min-h-0 min-w-0 flex-col"
    >
      {target.mergedStep === undefined ? (
        <WorkSelectionDetail
          key={scopedThreadKey(threadRef)}
          onClose={close}
          onSelect={(next) => openChatWork(router, threadRef, next)}
          target={target}
          threadRef={threadRef}
        />
      ) : (
        <MergedStep
          groupId={groupId}
          key={target.mergedStep}
          onBack={close}
          onLive={close}
          step={target.mergedStep}
        />
      )}
    </section>
  );
}

type WorkTarget = Extract<WorkPageTarget, { readonly work: unknown }>;

export function WorkSelectionDetail({
  onClose,
  onSelect,
  target,
  threadRef,
}: {
  readonly onClose: () => void;
  readonly onSelect: (target: WorkTarget) => void;
  readonly target: WorkTarget;
  readonly threadRef?: ScopedThreadRef | undefined;
}) {
  const { groupId, work, look } = target;
  const { answer, rows, releaseAction, mayRelease } = useAppWork(groupId);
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
  if (pull !== undefined) {
    return (
      <WorkDetail
        answer={answer}
        releaseAction={releaseAction}
        mayRelease={mayRelease}
        fromBoard={threadRef === undefined}
        groupId={groupId}
        key={changeWorkKey(pull.repository, pull.number)}
        look={
          look === undefined
            ? undefined
            : { back: () => onSelect({ groupId, work }), runRequest: look.runRequest }
        }
        mateOf={(id) => mates.get(id)}
        onBack={onClose}
        onConfirmDrop={"taskId" in work ? () => onSelect({ groupId, work: pull }) : undefined}
        onOpenBase={(repository, number) => onSelect({ groupId, work: { repository, number } })}
        onLook={(runRequest) => onSelect({ groupId, work, look: { runRequest } })}
        row={selected}
        selection={work}
        threadRef={threadRef}
        work={pull}
      />
    );
  }
  if ("taskId" in work) {
    return (
      <TaskSelection
        fromBoard={threadRef === undefined}
        groupId={groupId}
        key={work.taskId}
        onClose={onClose}
        row={rows.get(`t:${work.taskId}`)}
        select={(taskId) => onSelect({ groupId, work: { taskId } })}
        taskId={work.taskId}
      />
    );
  }
  return null;
}

function TaskSelection({
  fromBoard,
  groupId,
  onClose,
  row,
  select,
  taskId,
}: {
  readonly fromBoard: boolean;
  readonly groupId: string;
  readonly onClose: () => void;
  readonly row: AppWorkRow | undefined;
  readonly select: (taskId: string) => void;
  readonly taskId: string;
}) {
  const { board } = useAppBoard(groupId);
  const rows = boardRows(board);
  const task = rows.get(taskId);
  const openInChat = useWorkConversation(fromBoard ? (task?.route ?? null) : null, {
    work: workKey({ taskId }),
    workApp: groupId,
  });
  return (
    <WorkTaskDetail
      board={{ ...board, onPick: select }}
      onBack={onClose}
      openInChat={openInChat}
      row={task}
      rows={rows}
      work={row}
    />
  );
}
