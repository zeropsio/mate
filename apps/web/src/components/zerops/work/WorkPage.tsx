import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { shareEqual } from "@t3tools/shared/structuralSharing";

import { Failure } from "~/components/ui/failure";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type WorkPageTarget,
  type WorkSelection,
  type WorkTab,
} from "~/rightPanelStore";
import { boardRows } from "../projectAutomation/TaskPanel";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { CheckedTab } from "./CheckedTab";
import { LiveTab } from "./LiveTab";
import { MergedTab } from "./MergedTab";
import { PlaceLook } from "./PlaceLook";
import { changeWorkKey } from "@t3tools/client-runtime/data";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { mateRunningChatsAtom } from "~/zerops/mateActivityAtoms";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import {
  workForTabPress,
  workingChatsWithoutRows,
  workView,
  type RunningWorkChat,
} from "./work.logic";
import { WorkDetail } from "./WorkDetail";
import { WorkFilter } from "./WorkFilter";
import { WorkNewTask } from "./WorkNewTask";
import { WorkingOnTab } from "./WorkingOnTab";
import { WorkTabs } from "./WorkTabs";
import { WorkTaskDetail } from "./WorkTaskDetail";

const appRunningChatsAtom = Atom.family((groupId: string) =>
  Atom.make((get): ReadonlyArray<RunningWorkChat> => {
    const app = get(menuTreeAtom).groups.find(({ id }) => id === groupId);
    return (app?.members ?? []).flatMap(({ kind, projectId }) => {
      if (kind !== "mate" || projectId === null) return [];
      return get(mateRunningChatsAtom(projectId)).flatMap((chat) =>
        chat.title === undefined ? [] : [{ ...chat, projectId, title: chat.title }],
      );
    });
  }).pipe(Atom.withEquality((a, b) => shareEqual(a, b) === a)),
);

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
  const appWork = useAppWork(groupId);
  const running = useAtomValue(appRunningChatsAtom(groupId));
  const preference = useRightPanelStore((state) => state.workByGroupId[groupId]?.mine ?? false);
  const { phases, notStarted, hasOthers, mine } = workView(appWork, preference);
  const detail = useHqAppDetail(groupId);
  const mates = useZeropsReviewMates(groupId);
  const mateOf = (id: string) => mates.get(id);
  const application = useApplicationPlaces(groupId);
  const { places, groupRead, flow } = application;
  const production = places.find(({ kind }) => kind === "production");
  const work = selection?.work;
  const taskId = work !== undefined && "taskId" in work ? work.taskId : undefined;
  const selected =
    work === undefined
      ? undefined
      : "taskId" in work
        ? [...appWork.rows.values()].find((row) => row.task === work.taskId && row.change !== null)
        : appWork.rows.get(changeWorkKey(work.repository, work.number));
  const readFailure = appWork.unavailable ? "Work is unavailable" : undefined;
  const reading = appWork.answer === undefined;

  function selectTab(nextTab: WorkTab) {
    const work = workForTabPress(nextTab, phases[nextTab]);
    show(work === undefined ? { tab: nextTab } : { tab: nextTab, work });
  }

  const list = {
    faceOf: undefined,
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
  const pull =
    work !== undefined && "taskId" in work
      ? selected?.change == null
        ? undefined
        : { repository: selected.change.repo, number: selected.change.number }
      : work;
  let workDetail;
  if (selection !== undefined && work !== undefined && pull !== undefined) {
    const { repository, number } = pull;
    workDetail = (
      <WorkDetail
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
    workDetail = (
      <TaskSelection groupId={groupId} key={taskId} show={show} tab={tab} taskId={taskId} />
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
          running={workingChatsWithoutRows(running, appWork)}
          reading={reading}
          readFailed={readFailure !== undefined}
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
          reading={reading}
          readFailed={readFailure !== undefined}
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
                  live={appWork.answer?.live}
                  liveKnown={appWork.answer?.phases.live != null}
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

function TaskSelection({
  groupId,
  show,
  tab,
  taskId,
}: {
  readonly groupId: string;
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
      tab={tab}
    />
  );
}
