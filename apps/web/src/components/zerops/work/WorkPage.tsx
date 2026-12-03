import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { Failure } from "~/components/ui/failure";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type WorkPageTarget,
  type WorkSelection,
  type WorkTab,
} from "~/rightPanelStore";
import type { BoardChangeItem } from "../projectAutomation/taskBoard.logic";
import { boardRows } from "../projectAutomation/TaskPanel";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { CheckedTab } from "./CheckedTab";
import { LiveTab } from "./LiveTab";
import { MergedTab } from "./MergedTab";
import { PlaceLook } from "./PlaceLook";
import { useWorkPhases } from "./useWorkPhases";
import { workForTabPress } from "./work.logic";
import { WorkDetail } from "./WorkDetail";
import { WorkFilter } from "./WorkFilter";
import { WorkNewTask } from "./WorkNewTask";
import { WorkingOnTab } from "./WorkingOnTab";
import { WorkTabs } from "./WorkTabs";
import { WorkTaskDetail } from "./WorkTaskDetail";

export function WorkPage({
  target,
  threadRef,
}: {
  readonly target: WorkPageTarget;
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
      mergedStep={mergedStep}
      selection={work === undefined ? undefined : { threadRef, work }}
      show={(next) => useRightPanelStore.getState().openWork(threadRef, { groupId, ...next })}
      tab={tab}
    />
  );
}

export function WorkPageView({
  groupId,
  tab,
  look,
  mergedStep,
  selection,
  show,
  defaultNewTaskOpen = false,
}: {
  readonly groupId: string;
  readonly tab: WorkTab;
  readonly look?: WorkPageTarget["look"];
  readonly mergedStep?: WorkPageTarget["mergedStep"];
  readonly selection?:
    | { readonly threadRef: ScopedThreadRef; readonly work: WorkSelection }
    | undefined;
  readonly show: (target: Omit<WorkPageTarget, "groupId">) => void;
  readonly defaultNewTaskOpen?: boolean;
}) {
  const {
    phases,
    notStarted,
    running,
    board,
    detail,
    items,
    stages,
    mateOf,
    hasOthers,
    mine,
    readingRelease,
  } = useWorkPhases(groupId);
  const application = useApplicationPlaces(groupId);
  const { places, groupRead, flow } = application;
  const production = places.find(({ kind }) => kind === "production");
  const work = selection?.work;
  const taskId = work !== undefined && "taskId" in work ? work.taskId : undefined;
  const selected =
    work === undefined
      ? undefined
      : items.find(
          (row): row is BoardChangeItem =>
            row.kind === "change" &&
            ("taskId" in work
              ? row.task?.id === work.taskId
              : row.change.pull.repository === work.repository &&
                row.change.pull.number === work.number),
        );
  const readFailure = board.read.state === "failed" ? board.read.words : detail.failure?.message;
  const reading = board.read.state === "reading" || detail.changes === undefined;

  function selectTab(nextTab: WorkTab) {
    const work = workForTabPress(nextTab, phases[nextTab]);
    show(work === undefined ? { tab: nextTab } : { tab: nextTab, work });
  }

  const list = {
    faceOf: board.faceOf,
    mateOf,
    onOpen: (work: WorkSelection) => show({ tab, work }),
  };
  const tabs = {
    active: tab,
    phases,
    notLiveYet: production?.nothingDeployed === true,
    onSelect: selectTab,
  };

  const feedback = (
    <>
      <WorkFilter groupId={groupId} hasOthers={hasOthers} mine={mine} />
      {readFailure === undefined ? null : <Failure cause={readFailure} role="alert" size="line" />}
    </>
  );
  const pull = work !== undefined && "taskId" in work ? selected?.change.pull : work;
  let workDetail;
  if (selection !== undefined && work !== undefined && pull !== undefined) {
    const { repository, number } = pull;
    workDetail = (
      <WorkDetail
        faceOf={board.faceOf}
        groupId={groupId}
        key={JSON.stringify([scopedThreadKey(selection.threadRef), groupId, repository, number])}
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
        threadRef={selection.threadRef}
        work={pull}
      />
    );
  } else if (taskId !== undefined) {
    const rows = boardRows(board);
    workDetail = (
      <WorkTaskDetail
        board={{ ...board, onPick: (id) => show({ tab: "draft", work: { taskId: id } }) }}
        key={taskId}
        onBack={() => show({ tab })}
        row={rows.get(taskId)}
        rows={rows}
        tab={tab}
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
          <div className="min-h-0 flex-1 overflow-y-auto">{workDetail}</div>
        </>
      ) : tab === "preview" ? (
        <CheckedTab
          {...list}
          rows={phases.preview.items}
          changes={detail.changes}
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
          changes={detail.changes}
          key={groupId}
          notStarted={notStarted}
          reading={reading}
          readFailed={readFailure !== undefined}
          running={running}
          tabs={tabs}
        >
          {feedback}
        </WorkingOnTab>
      ) : tab === "stage" ? (
        <MergedTab
          application={application}
          changes={detail.changes}
          groupId={groupId}
          key={groupId}
          lookHost={look?.host}
          mateOf={mateOf}
          mergedStep={mergedStep}
          onLeaveLook={() => show({ tab })}
          onLive={() => show({ tab: "production" })}
          onLook={(look) => show({ tab, look })}
          onMergedStep={(step) => show({ tab: "stage", mergedStep: step })}
          onOpenChange={(pull) => show({ tab, work: pull })}
          phase={phases.stage}
          stages={stages}
          reading={readingRelease}
          readFailed={detail.failure !== null}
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
                  groupId={groupId}
                  groupRead={groupRead}
                  items={phases.production.items}
                  mateOf={mateOf}
                  merged={flow?.merged}
                  mine={mine}
                  onLook={(look) => show({ tab, look })}
                  onSelect={(work) => show({ tab, work })}
                  place={production}
                  releases={flow?.releasesKnown === true ? flow.releases : undefined}
                />
              </div>
            </div>
          )}
        </>
      )}
      <WorkNewTask
        active={tab === "draft" && selection === undefined}
        appId={groupId}
        defaultOpen={defaultNewTaskOpen}
        key={`new-task:${groupId}`}
      />
    </section>
  );
}
