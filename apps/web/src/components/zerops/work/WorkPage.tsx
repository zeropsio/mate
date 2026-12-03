import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { Failure } from "~/components/ui/failure";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type WorkPageTarget,
  type WorkReference,
  type WorkTab,
} from "~/rightPanelStore";

import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { CheckedTab } from "./CheckedTab";
import { LiveTab } from "./LiveTab";
import { MergedTab } from "./MergedTab";
import { useWorkPhases } from "./useWorkPhases";
import { WorkDetail } from "./WorkDetail";
import { WorkFilter } from "./WorkFilter";
import { WorkingOnTab } from "./WorkingOnTab";
import { WorkTabs } from "./WorkTabs";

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
  const { tab, work } = surface?.kind === "work" ? surface : target;

  function show(nextTab: WorkTab, nextWork?: WorkReference) {
    useRightPanelStore.getState().openWork(threadRef, {
      groupId,
      tab: nextTab,
      ...(nextWork === undefined ? {} : { work: nextWork }),
    });
  }

  return (
    <WorkPageView
      groupId={groupId}
      selection={work === undefined ? undefined : { threadRef, work }}
      show={show}
      tab={tab}
    />
  );
}

export function WorkPageView({
  groupId,
  tab,
  selection,
  show,
  defaultNewTaskOpen = false,
}: {
  readonly groupId: string;
  readonly tab: WorkTab;
  readonly selection?:
    | { readonly threadRef: ScopedThreadRef; readonly work: WorkReference }
    | undefined;
  readonly show: (tab: WorkTab, work?: WorkReference) => void;
  readonly defaultNewTaskOpen?: boolean;
}) {
  const { phases, notStarted, board, detail, lanes, mateOf, hasOthers, mine, mergedOthers } =
    useWorkPhases(groupId);
  const application = useApplicationPlaces(groupId);
  const { places, groupRead, flow } = application;
  const production = places.find(({ kind }) => kind === "production");
  const phase = phases[tab];
  const readFailure = board.read.state === "failed" ? board.read.words : detail.failure?.message;
  const reading = board.read.state === "reading" || detail.changes === undefined;
  const work = selection?.work;

  function selectTab(nextTab: WorkTab) {
    const nextPhase = phases[nextTab];
    const first = nextPhase.items[0];
    show(
      nextTab,
      nextTab !== "stage" && nextPhase.count === 1 && first?.kind === "change"
        ? first.change.pull
        : undefined,
    );
  }

  const list = {
    groupId,
    rows: phase.items,
    faceOf: board.faceOf,
    mateOf,
    onOpen: (work: WorkReference) => show(tab, work),
  };
  const tabs = {
    active: tab,
    phases,
    notLiveYet: production?.nothingDeployed === true,
    onSelect: selectTab,
  };

  const selected =
    work === undefined
      ? undefined
      : [lanes.box, ...lanes.lanes]
          .flatMap(({ items }) => items)
          .find(
            (row) =>
              row.kind === "change" &&
              row.change.pull.repository === work.repository &&
              row.change.pull.number === work.number,
          );
  const feedback = (
    <>
      <WorkFilter groupId={groupId} hasOthers={hasOthers} mine={mine} />
      {readFailure === undefined ? null : <Failure cause={readFailure} role="alert" size="line" />}
    </>
  );
  const workDetail =
    selection === undefined ? undefined : (
      <WorkDetail
        faceOf={board.faceOf}
        groupId={groupId}
        key={JSON.stringify([
          scopedThreadKey(selection.threadRef),
          groupId,
          selection.work.repository,
          selection.work.number,
        ])}
        mateOf={mateOf}
        onBack={() => show(tab)}
        row={selected?.kind === "change" ? selected : undefined}
        tab={tab}
        threadRef={selection.threadRef}
        work={selection.work}
      />
    );
  return (
    <section aria-label="Work" className="flex h-full min-h-0 min-w-0 flex-col">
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
      ) : tab === "stage" && workDetail === undefined ? (
        <MergedTab
          application={application}
          changes={detail.changes}
          groupId={groupId}
          key={groupId}
          mine={mine}
          onLive={() => show("production")}
          onOpenChange={(pull) => show(tab, pull)}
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
                  onSelect={(change) => show(tab, change)}
                  place={production}
                  releases={flow?.releasesKnown === true ? flow.releases : undefined}
                />
              </div>
            </div>
          ) : null}
        </>
      )}
      <WorkingOnTab
        {...list}
        active={tab === "draft" && selection === undefined}
        defaultNewTaskOpen={defaultNewTaskOpen}
        notStarted={notStarted}
        reading={reading}
        readFailed={readFailure !== undefined}
      >
        {feedback}
      </WorkingOnTab>
    </section>
  );
}
