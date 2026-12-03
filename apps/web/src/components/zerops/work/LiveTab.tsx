import {
  PHASE_WORDS,
  WORK_EMPTY_WORDS,
  WORK_GROUP_WORDS,
  WORK_PLACE_WORDS,
  WORK_STATE_WORDS,
} from "@t3tools/client-runtime/zerops";

import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { cn } from "~/lib/utils";
import type { WorkLook, WorkSelection } from "~/rightPanelStore";

import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import { placeLineAddress } from "../system/PlaceLine.logic";
import type { WorkGroup, WorkRow } from "./work.logic";
import { WorkEmptyLine } from "./WorkEmptyLine";
import { WorkGroupHead } from "./WorkGroupHead";
import { WorkGroupSection } from "./WorkList";
import { ApplicationWorkPlace } from "./WorkPlace";
import { workPlace } from "./workPlace.logic";
import { workMoment } from "./workTime";

export function LiveTab({
  className,
  groupId,
  place,
  groupRead,
  currentWorkKey,
  mateOf,
  groups,
  live,
  onLook,
  onSelect,
}: {
  readonly className?: string;
  readonly groupId: string;
  readonly place: PlaceLine | undefined;
  readonly groupRead: "reading" | "known" | "unavailable";
  readonly currentWorkKey?: string | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly groups: ReadonlyArray<WorkGroup>;
  readonly live: { readonly tag: string; readonly at: string | null } | null | undefined;
  readonly onLook: (look: WorkLook) => void;
  readonly onSelect: (work: WorkSelection, row: WorkRow) => void;
}) {
  const tag = live?.tag;
  if (live === null) return <WorkEmptyLine words={WORK_EMPTY_WORDS.production} />;
  if (place === undefined)
    return groupRead === "reading" ? (
      <Loading label={WORK_STATE_WORDS.live} shape="lines" />
    ) : (
      <EmptyState size="line">Production is unavailable</EmptyState>
    );

  const choice = workPlace({
    kind: "live",
    live: live !== undefined,
    address: placeLineAddress(place),
  });
  const placeBlock =
    choice === null ? null : (
      <ApplicationWorkPlace
        choice={choice}
        groupId={groupId}
        line={{
          place,
          title: PHASE_WORDS.production,
          words:
            tag === undefined
              ? undefined
              : WORK_PLACE_WORDS.live(tag, workMoment(live?.at ?? undefined)),
        }}
        onLook={onLook}
      />
    );
  const [current, ...history] = groups;
  const recent = history.slice(0, 3);
  const earlier = history.slice(3);
  const list = { currentWorkKey, mateOf, onOpen: onSelect, showAll: true };
  return (
    <div className={cn("space-y-2", className)}>
      {choice?.kind === "picture" ? placeBlock : null}
      {current === undefined || current.rows.length === 0 ? null : (
        <WorkGroupSection {...list} group={current} key={current.key} />
      )}
      {recent.map((group) => (
        <WorkGroupSection {...list} group={group} key={group.key} />
      ))}
      {earlier.length === 0 ? null : (
        <Collapsible>
          <WorkGroupHead
            count={earlier.length}
            group={{ key: "earlier", label: WORK_GROUP_WORDS.earlier, fold: "closed" }}
          />
          <CollapsiblePanel>
            {earlier.map((group) => (
              <WorkGroupSection {...list} group={group} key={group.key} nested />
            ))}
          </CollapsiblePanel>
        </Collapsible>
      )}
      {choice?.kind === "quiet" ? placeBlock : null}
    </div>
  );
}
