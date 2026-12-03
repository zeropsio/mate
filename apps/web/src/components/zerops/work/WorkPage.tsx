import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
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
  const filterMine = useRightPanelStore((state) => state.workByGroupId[groupId]?.mine ?? false);

  function show(nextTab: WorkTab, nextWork?: WorkReference) {
    useRightPanelStore.getState().openWork(threadRef, {
      groupId,
      tab: nextTab,
      ...(nextWork === undefined ? {} : { work: nextWork }),
    });
  }

  return (
    <WorkPageView
      filterMine={filterMine}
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
  filterMine,
  show,
}: {
  readonly groupId: string;
  readonly tab: WorkTab;
  readonly selection?:
    | { readonly threadRef: ScopedThreadRef; readonly work: WorkReference }
    | undefined;
  readonly filterMine: boolean;
  readonly show: (tab: WorkTab, work?: WorkReference) => void;
}) {
  const { phases, notStarted, board, detail, lanes, mateOf, mine, mergedOthers } = useWorkPhases(
    groupId,
    undefined,
    filterMine,
  );
  const application = useApplicationPlaces(groupId);
  const { places, groupRead, flow } = application;
  const production = places.find(({ kind }) => kind === "production");
  const phase = phases[tab];
  const readFailure = board.read.state === "failed" ? board.read.words : detail.failure?.message;
  const reading = board.read.state === "reading" || detail.changes === undefined;
  const work = selection?.work;
  const hasRows = phase.items.length > 0 || (tab === "draft" && notStarted.length > 0);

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

  function renderList() {
    if (!hasRows) {
      if (readFailure !== undefined) return null;
      if (reading) return <Loading label="Work" shape="lines" />;
    }

    const list = {
      groupId,
      rows: phase.items,
      waits: phase.waits,
      faceOf: board.faceOf,
      mateOf,
      onOpen: (work: WorkReference) => show(tab, work),
    };
    return tab === "draft" ? (
      <WorkingOnTab {...list} notStarted={notStarted} />
    ) : (
      <CheckedTab {...list} />
    );
  }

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
      <WorkFilter />
      {readFailure === undefined ? null : <Failure cause={readFailure} role="alert" size="line" />}
    </>
  );
  return (
    <section aria-label="Work" className="flex h-full min-h-0 min-w-0 flex-col">
      <WorkTabs
        active={tab}
        phases={phases}
        notLiveYet={production?.nothingDeployed === true}
        onSelect={selectTab}
      />
      {selection === undefined && tab === "stage" ? (
        <MergedTab
          application={application}
          changes={detail.changes}
          groupId={groupId}
          key={groupId}
          mine={mine}
          onOpenChange={(pull) => show(tab, pull)}
          others={mergedOthers}
          phase={phase}
          reading={reading}
          readFailed={readFailure !== undefined}
        >
          {feedback}
        </MergedTab>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {selection !== undefined ? (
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
          ) : (
            <div className="space-y-2 px-4 py-4">
              {feedback}
              {tab === "production" ? (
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
              ) : (
                renderList()
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
