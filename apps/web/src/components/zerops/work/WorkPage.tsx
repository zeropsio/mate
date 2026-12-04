import { useRouter } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { openChatWork, useWorkConversation } from "~/zerops/chatWorkLocation";
import { changeWorkKey, type AppWorkRow } from "@t3tools/client-runtime/data";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { useRightPanelStore, type WorkPageTarget } from "~/rightPanelStore";
import { workKey } from "~/zerops/mainViewSwitch";
import { useAppWork } from "~/zerops/useAppWork";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardRows } from "../projectAutomation/boardView";
import { MergedStep } from "./MergedStep";
import { ConversationWorkStatus, WorkStatusList, type WorkStatusMate } from "./StatusPanel";
import { nextWaitingWork } from "./work.logic";
import { WorkDetail } from "./WorkDetail";
import { WorkDetailBack, WorkDetailNext } from "./WorkDetailFrame";
import { WorkTaskDetail } from "./WorkTaskDetail";

export function WorkPage({
  target,
  threadRef,
  onClose,
  mate,
}: {
  readonly target: WorkPageTarget;
  readonly threadRef: ScopedThreadRef;
  readonly onClose?: () => void;
  readonly mate?: (WorkStatusMate & { readonly projectId?: string | undefined }) | undefined;
}) {
  const router = useRouter();
  const { groupId } = target;
  const close =
    onClose ?? (() => useRightPanelStore.getState().closeSurface(threadRef, `work:${groupId}`));
  const open = (next: WorkPageTarget) => openChatWork(router, threadRef, next);
  const list = () => open({ groupId, list: true });
  const fromList = target.fromList === true ? { fromList: true as const } : {};
  const back =
    target.fromList === true && mate !== undefined
      ? { label: `Your work with ${mate.name}`, press: list }
      : undefined;
  const current = target.work;
  const status =
    mate?.projectId === undefined
      ? undefined
      : { groupId, mateProjectId: mate.projectId, mate, threadRef };
  const next =
    current === undefined || status === undefined ? undefined : (
      <ConversationWorkStatus {...status}>
        {(view) => {
          const waiting = nextWaitingWork(view, current);
          if (waiting === undefined) return null;
          return (
            <div className="flex items-center justify-between gap-2 border-t border-rule px-4 py-1.5">
              <Text variant="meta">
                {waiting.position > 0 ? `${waiting.position} of ` : ""}
                {waiting.total} waiting for you
              </Text>
              <InlineButton onClick={() => open({ groupId, work: waiting.work, ...fromList })}>
                Next waiting <ChevronRightIcon aria-hidden="true" />
              </InlineButton>
            </div>
          );
        }}
      </ConversationWorkStatus>
    );
  return (
    <section
      aria-label="Work"
      className="mx-auto flex h-full w-full max-w-180 min-h-0 min-w-0 flex-col"
    >
      <WorkDetailBack.Provider value={back}>
        <WorkDetailNext.Provider value={next}>
          {target.list === true ? (
            status === undefined ? null : (
              <ConversationWorkStatus {...status}>
                {(view) => (
                  <WorkStatusList
                    groupId={groupId}
                    mate={status.mate}
                    onClose={close}
                    onOpen={open}
                    rows={view.rows}
                  />
                )}
              </ConversationWorkStatus>
            )
          ) : target.mergedStep === undefined ? (
            <WorkSelectionDetail
              key={scopedThreadKey(threadRef)}
              onClose={close}
              onSelect={(next) => open({ ...next, ...fromList })}
              target={target}
              threadRef={threadRef}
            />
          ) : (
            <MergedStep
              groupId={groupId}
              key={target.mergedStep}
              onBack={close}
              onLive={back?.press ?? close}
              step={target.mergedStep}
            />
          )}
        </WorkDetailNext.Provider>
      </WorkDetailBack.Provider>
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
