import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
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

const TAB_BODY = {
  draft: WorkingOnTab,
  preview: CheckedTab,
  stage: MergedTab,
} satisfies Record<Exclude<WorkTab, "production">, typeof WorkingOnTab>;

export function WorkPage({
  groupId,
  threadRef,
}: {
  readonly groupId: string;
  readonly threadRef: ScopedThreadRef;
}) {
  const surface = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef).surfaces.find(
      (surface) => surface.id === `work:${groupId}`,
    ),
  );
  const { tab = "draft", work } = surface?.kind === "work" ? surface : {};
  const mine = useRightPanelStore((state) => state.workByGroupId[groupId]?.mine ?? false);
  const {
    phases,
    board,
    detail,
    mateOf,
    mine: showingMine,
  } = useWorkPhases(groupId, undefined, mine);
  const { places, groupRead, flow } = useApplicationPlaces(groupId);
  const production = places.find(({ kind }) => kind === "production");
  const phase = phases[tab];
  const Body = tab === "production" ? undefined : TAB_BODY[tab];
  const readFailure = board.read.state === "failed" ? board.read.words : detail.failure?.message;
  const reading = board.read.state === "reading" || detail.changes === undefined;

  function show(nextTab: WorkTab, nextWork?: WorkReference) {
    useRightPanelStore.getState().openWork(threadRef, {
      groupId,
      tab: nextTab,
      ...(nextWork === undefined ? {} : { work: nextWork }),
    });
  }

  function selectTab(nextTab: WorkTab) {
    const nextPhase = phases[nextTab];
    const first = nextPhase.items[0];
    show(
      nextTab,
      nextPhase.count === 1 && first?.kind === "change" ? first.change.pull : undefined,
    );
  }

  const selected =
    work === undefined
      ? undefined
      : Object.values(phases)
          .flatMap(({ items }) => items)
          .find(
            (row) =>
              row.kind === "change" &&
              row.change.pull.repository === work.repository &&
              row.change.pull.number === work.number,
          );
  return (
    <section aria-label="Work" className="flex h-full min-h-0 min-w-0 flex-col">
      <WorkTabs
        active={tab}
        phases={phases}
        notLiveYet={production?.nothingDeployed === true}
        onSelect={selectTab}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {work !== undefined ? (
          <WorkDetail
            mateOf={mateOf}
            onBack={() => show(tab)}
            row={selected?.kind === "change" ? selected : undefined}
            tab={tab}
            work={work}
          />
        ) : (
          <div className="space-y-2 px-4 py-4">
            <WorkFilter />
            {readFailure === undefined ? null : (
              <Failure cause={readFailure} role="alert" size="line" />
            )}
            {Body === undefined ? (
              <LiveTab
                groupId={groupId}
                groupRead={groupRead}
                items={phase.items}
                mateOf={mateOf}
                merged={flow?.merged}
                mine={showingMine}
                onSelect={(change) => show(tab, change)}
                place={production}
                releases={flow?.releasesKnown === true ? flow.releases : undefined}
              />
            ) : phase.items.length > 0 ? (
              <Body>
                <ul className="m-0 list-none p-0">
                  {phase.items.map((row) => {
                    if (row.kind === "task")
                      return (
                        <li key={row.key}>
                          <Row title={row.row.title} />
                        </li>
                      );
                    const { pull, numberLabel } = row.change;
                    return (
                      <li key={row.key}>
                        <Row
                          className="w-full text-start"
                          meta={numberLabel}
                          onClick={() => show(tab, pull)}
                          pressable
                          render={<button type="button" />}
                          title={displayChangeTitle(pull)}
                        />
                      </li>
                    );
                  })}
                </ul>
              </Body>
            ) : readFailure !== undefined ? null : reading ? (
              <Loading label="Work" shape="lines" />
            ) : (
              <Body>{null}</Body>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
