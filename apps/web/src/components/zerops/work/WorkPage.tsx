import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";

import { Failure } from "~/components/ui/failure";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type WorkPageTarget,
  type WorkSelection,
  type WorkTab,
} from "~/rightPanelStore";
import { buildThreadRouteParams, resolveThreadRouteRef } from "~/threadRoutes";
import { boardRows } from "../projectAutomation/TaskPanel";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { CheckedTab } from "./CheckedTab";
import { LiveTab } from "./LiveTab";
import { MergedTab } from "./MergedTab";
import { PlaceLook } from "./PlaceLook";
import { changeWorkKey, type AppWorkRow } from "@t3tools/client-runtime/data";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { conversationWork, workForTabPress, workView } from "./work.logic";
import type { WorkStageStanding } from "./workPlace.logic";
import { WorkDetail } from "./WorkDetail";
import { WorkingOnTab } from "./WorkingOnTab";
import { WorkTabs } from "./WorkTabs";
import { WorkTaskDetail } from "./WorkTaskDetail";

export function WorkPage({
  target,
  threadRef,
  mateProjectId,
  stageStanding,
}: {
  readonly target: WorkPageTarget;
  readonly mateProjectId?: string | undefined;
  readonly stageStanding?: WorkStageStanding | undefined;
  readonly threadRef: ScopedThreadRef;
}) {
  const { groupId } = target;
  const surface = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef).surfaces.find(
      (surface) => surface.id === `work:${groupId}`,
    ),
  );
  const { tab, work, look, mergedStep } = surface?.kind === "work" ? surface : target;

  return (
    <WorkPageView
      groupId={groupId}
      look={look}
      mateProjectId={mateProjectId}
      mergedStep={mergedStep}
      show={(next) => useRightPanelStore.getState().openWork(threadRef, { groupId, ...next })}
      stageStanding={stageStanding}
      tab={tab}
      threadRef={threadRef}
      work={work}
    />
  );
}

export function WorkPageView({
  groupId,
  tab,
  look,
  mergedStep,
  show,
  mateProjectId,
  stageStanding,
  threadRef,
  work,
}: {
  readonly groupId: string;
  readonly tab: WorkTab;
  readonly look?: WorkPageTarget["look"];
  readonly mergedStep?: WorkPageTarget["mergedStep"];
  readonly show: (target: Omit<WorkPageTarget, "groupId">) => void;
  readonly mateProjectId?: string | undefined;
  readonly stageStanding?: WorkStageStanding | undefined;
  readonly threadRef?: ScopedThreadRef | undefined;
  readonly work?: WorkSelection | undefined;
}) {
  const navigate = useNavigate();
  const appWork = useAppWork(groupId);
  const { phases, notStarted, otherCarries } = workView(appWork, mateProjectId);
  useHqAppDetailHold([groupId]);
  const mates = useZeropsReviewMates(groupId);
  const mateOf = (id: string) => mates.get(id);
  const application = useApplicationPlaces(groupId);
  const { places, groupRead } = application;
  const production = places.find(({ kind }) => kind === "production");
  const taskId = work !== undefined && "taskId" in work ? work.taskId : undefined;
  const selected =
    work === undefined
      ? undefined
      : "taskId" in work
        ? [...appWork.rows.values()].find((row) => row.task === work.taskId && row.change !== null)
        : appWork.rows.get(changeWorkKey(work.repository, work.number));
  const readFailure = appWork.unavailable ? "Work is unavailable" : undefined;
  const reading = appWork.answer === undefined;
  const currentWorkKey = conversationWork(appWork, mateProjectId, threadRef?.threadId)?.key;

  function selectTab(nextTab: WorkTab) {
    const work = workForTabPress(nextTab, phases[nextTab]);
    show(work === undefined ? { tab: nextTab } : { tab: nextTab, work });
  }

  function openRow(work: WorkSelection, row: AppWorkRow) {
    // The Mate's Work rows belong to the environment already open in this panel.
    const destination = resolveThreadRouteRef({
      environmentId:
        mateProjectId === undefined ? row.conversationEnvironmentId : threadRef?.environmentId,
      threadId: row.conversationId,
    });
    if (
      destination === null ||
      (destination.threadId === threadRef?.threadId &&
        destination.environmentId === threadRef.environmentId)
    ) {
      show({ tab, work });
      return;
    }
    useRightPanelStore.getState().openWork(destination, { groupId, tab, work });
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(destination) });
  }

  const list = {
    faceOf: undefined,
    mateOf,
    currentWorkKey,
    onOpen: openRow,
  };
  const tabs = {
    active: tab,
    phases,
    notLiveYet: appWork.answer?.live === null,
    reading,
    onSelect: selectTab,
  };

  const feedback =
    readFailure === undefined ? null : <Failure cause={readFailure} role="alert" size="line" />;
  const pull =
    work !== undefined && "taskId" in work
      ? selected?.change == null
        ? undefined
        : { repository: selected.change.repo, number: selected.change.number }
      : work;
  let workDetail;
  if (threadRef !== undefined && work !== undefined && pull !== undefined) {
    const { repository, number } = pull;
    workDetail = (
      <WorkDetail
        groupId={groupId}
        key={JSON.stringify([scopedThreadKey(threadRef), groupId, repository, number])}
        look={
          look?.work === undefined
            ? undefined
            : {
                back: () => show({ tab, work }),
                runRequest: look.host === undefined ? look.runRequest : undefined,
              }
        }
        mateOf={mateOf}
        onBack={() => show({ tab })}
        onLook={(runRequest) =>
          show({ tab, work, look: { work: { repository, number }, runRequest } })
        }
        row={selected}
        tab={tab}
        threadRef={threadRef}
        work={pull}
      />
    );
  } else if (taskId !== undefined) {
    workDetail = (
      <TaskSelection
        groupId={groupId}
        key={taskId}
        row={appWork.rows.get(`t:${taskId}`)}
        show={show}
        tab={tab}
        taskId={taskId}
      />
    );
  }

  return (
    <section
      aria-label="Work"
      className="mx-auto flex h-full w-full max-w-180 min-h-0 min-w-0 flex-col"
    >
      {workDetail !== undefined ? (
        <>
          <WorkTabs {...tabs} />
          {workDetail}
        </>
      ) : tab === "preview" ? (
        <CheckedTab
          {...list}
          rows={phases.preview.items}
          key={groupId}
          reading={reading}
          readFailed={readFailure !== undefined}
          tabs={tabs}
        >
          {feedback}
        </CheckedTab>
      ) : tab === "draft" ? (
        <WorkingOnTab
          {...list}
          rows={phases.draft.items}
          key={groupId}
          notStarted={notStarted}
          reading={reading}
          readFailed={readFailure !== undefined}
          tabs={tabs}
        >
          {feedback}
        </WorkingOnTab>
      ) : tab === "stage" ? (
        <MergedTab
          application={application}
          currentWorkKey={currentWorkKey}
          delivery={{
            action: appWork.releaseAction,
            liveTag: appWork.answer?.live?.tag ?? null,
            release: appWork.answer?.release,
          }}
          groupId={groupId}
          key={groupId}
          lookHost={look?.host}
          mateOf={mateOf}
          mateScoped={mateProjectId !== undefined}
          mergedStep={mergedStep}
          onLeaveLook={() => show({ tab })}
          onLive={() => show({ tab: "production" })}
          onLook={(look) => show({ tab, look })}
          onMergedStep={(step) => show({ tab: "stage", mergedStep: step })}
          onOpenChange={openRow}
          otherCarries={otherCarries}
          phase={phases.stage}
          reading={reading}
          readFailed={readFailure !== undefined}
          stageStanding={stageStanding}
          tabs={tabs}
        >
          {feedback}
        </MergedTab>
      ) : (
        <>
          <WorkTabs {...tabs} />
          {look?.host !== undefined ? (
            <PlaceLook
              groupId={groupId}
              groupRead={groupRead}
              host={look.host}
              onBack={() => show({ tab })}
              place={production}
              tab="production"
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="space-y-2 px-4 py-4">
                {feedback}
                <LiveTab
                  currentWorkKey={currentWorkKey}
                  groupId={groupId}
                  groupRead={groupRead}
                  items={phases.production.items}
                  live={appWork.answer?.live}
                  liveKnown={appWork.answer?.phases.live != null}
                  mateOf={mateOf}
                  onLook={(look) => show({ tab, look })}
                  onSelect={openRow}
                  place={production}
                />
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function TaskSelection({
  groupId,
  row,
  show,
  tab,
  taskId,
}: {
  readonly groupId: string;
  readonly row: AppWorkRow | undefined;
  readonly show: (target: Omit<WorkPageTarget, "groupId">) => void;
  readonly tab: WorkTab;
  readonly taskId: string;
}) {
  const { board } = useAppBoard(groupId);
  const rows = boardRows(board);
  return (
    <WorkTaskDetail
      board={{ ...board, onPick: (id) => show({ tab: "draft", work: { taskId: id } }) }}
      onBack={() => show({ tab })}
      row={rows.get(taskId)}
      rows={rows}
      work={row}
      tab={tab}
    />
  );
}
