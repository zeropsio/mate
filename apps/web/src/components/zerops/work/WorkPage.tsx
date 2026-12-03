import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { PHASE_WORDS } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { Failure } from "~/components/ui/failure";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type WorkPageTarget,
  type WorkSelection,
  type WorkTab,
} from "~/rightPanelStore";
import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";

import { PreviewFrame } from "../preview/PreviewFrame";
import { previewWindowView } from "../previewWindow/previewWindow.logic";
import type { BoardChangeItem } from "../projectAutomation/taskBoard.logic";
import { boardRows } from "../projectAutomation/TaskPanel";
import type { PlaceLine } from "../projects/projectCard.logic";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { CheckedTab } from "./CheckedTab";
import { LiveTab } from "./LiveTab";
import { MergedTab } from "./MergedTab";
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
  const { phases, notStarted, board, detail, items, mateOf, hasOthers, mine, mergedOthers } =
    useWorkPhases(groupId);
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
  const phase = phases[tab];
  const readFailure = board.read.state === "failed" ? board.read.words : detail.failure?.message;
  const reading = board.read.state === "reading" || detail.changes === undefined;

  function selectTab(nextTab: WorkTab) {
    const work = workForTabPress(nextTab, phases[nextTab]);
    show(work === undefined ? { tab: nextTab } : { tab: nextTab, work });
  }

  const list = {
    rows: phase.items,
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
  if (selection !== undefined && pull !== undefined) {
    workDetail = (
      <WorkDetail
        faceOf={board.faceOf}
        groupId={groupId}
        key={JSON.stringify([
          scopedThreadKey(selection.threadRef),
          groupId,
          pull.repository,
          pull.number,
        ])}
        mateOf={mateOf}
        onBack={() => show({ tab })}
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
      {tab === "preview" ? (
        <CheckedTab
          {...list}
          changes={detail.changes}
          detail={workDetail}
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
          changes={detail.changes}
          detail={workDetail}
          key={groupId}
          notStarted={notStarted}
          reading={reading}
          readFailed={readFailure !== undefined}
          tabs={tabs}
        >
          {feedback}
        </WorkingOnTab>
      ) : tab === "stage" && workDetail === undefined ? (
        <MergedTab
          application={application}
          changes={detail.changes}
          groupId={groupId}
          key={groupId}
          mateOf={mateOf}
          mergedStep={mergedStep}
          mine={mine}
          onLive={() => show({ tab: "production" })}
          onMergedStep={(step) => show({ tab: "stage", mergedStep: step })}
          onOpenChange={(pull) => show({ tab, work: pull })}
          others={mergedOthers}
          phase={phase}
          reading={reading}
          readFailed={readFailure !== undefined}
          tabs={tabs}
        >
          {feedback}
        </MergedTab>
      ) : (
        <>
          <WorkTabs {...tabs} />
          {workDetail !== undefined ? (
            <div className="min-h-0 flex-1 overflow-y-auto">{workDetail}</div>
          ) : look?.host !== undefined ? (
            <LiveLook
              groupId={groupId}
              groupRead={groupRead}
              host={look.host}
              onBack={() => show({ tab })}
              place={production}
            />
          ) : tab === "production" ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="space-y-2 px-4 py-4">
                {feedback}
                <LiveTab
                  groupId={groupId}
                  groupRead={groupRead}
                  items={phase.items}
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
          ) : null}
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

function LiveLook({
  groupId,
  groupRead,
  host,
  onBack,
  place,
}: {
  readonly groupId: string;
  readonly groupRead: Parameters<typeof LiveTab>[0]["groupRead"];
  readonly host: string;
  readonly onBack: () => void;
  readonly place: PlaceLine | undefined;
}) {
  const source = usePreviewWindowSource();
  const view = previewWindowView(
    place?.addresses ?? [],
    host,
    groupRead === "known" ? "ready" : groupRead,
    { kind: "application" },
  );
  const [, version, since] =
    place?.addressVersion?.line ?? (view.kind === "target" ? view.target.line : []);
  return (
    <PreviewFrame
      back={{ label: PHASE_WORDS.production, go: onBack }}
      fullPage={previewWindowLocation(groupId, host, source)}
      size="panel"
      version={[version, since === undefined ? undefined : `since ${since}`]
        .filter(Boolean)
        .join(" · ")}
      view={view}
    />
  );
}
