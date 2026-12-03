import {
  PHASE_WORDS,
  WORK_EMPTY_WORDS,
  WORK_GROUP_WORDS,
  WORK_PLACE_WORDS,
  WORK_STATE_WORDS,
} from "@t3tools/client-runtime/zerops";

import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { cn } from "~/lib/utils";
import type { WorkLook, WorkReference } from "~/rightPanelStore";

import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import { placeLineAddress } from "../system/PlaceLine.logic";
import type { WorkRow } from "./work.logic";
import { WorkEmptyLine } from "./WorkEmptyLine";
import { WorkGroupSection } from "./WorkList";
import { ApplicationWorkPlace } from "./WorkPlace";
import { workPlace } from "./workPlace.logic";
import { workMoment } from "./workTime";

function CurrentRelease({
  tag,
  items,
  currentWorkKey,
  mateOf,
  onSelect,
}: {
  readonly tag: string;
  readonly items: ReadonlyArray<WorkRow>;
  readonly currentWorkKey: string | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly onSelect: ((change: WorkReference, row: WorkRow) => void) | undefined;
}) {
  return (
    <WorkGroupSection
      currentWorkKey={currentWorkKey}
      group={{ key: "live", label: WORK_GROUP_WORDS.live(tag), rows: items }}
      mateOf={mateOf}
      onOpen={(work, row) => {
        if ("repository" in work) onSelect?.(work, row);
      }}
      showAll
    />
  );
}

export function LiveTab({
  className,
  groupId,
  place,
  groupRead,
  currentWorkKey,
  mateOf,
  items,
  live,
  liveKnown,
  onLook,
  onSelect,
}: {
  readonly className?: string;
  readonly groupId: string;
  readonly place: PlaceLine | undefined;
  readonly groupRead: "reading" | "known" | "unavailable";
  readonly currentWorkKey?: string | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly items: ReadonlyArray<WorkRow>;
  readonly live: { readonly tag: string; readonly at: string | null } | null | undefined;
  readonly liveKnown: boolean;
  readonly onLook: (look: WorkLook) => void;
  readonly onSelect?: (change: WorkReference, row: WorkRow) => void;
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
  return (
    <div className={cn("space-y-2", className)}>
      {choice?.kind === "picture" ? placeBlock : null}
      {!liveKnown ? (
        <EmptyState size="line">Live work is unavailable</EmptyState>
      ) : tag === undefined || items.length === 0 ? null : (
        <CurrentRelease
          currentWorkKey={currentWorkKey}
          items={items}
          key={tag}
          mateOf={mateOf}
          onSelect={onSelect}
          tag={tag}
        />
      )}
      {choice?.kind === "quiet" ? placeBlock : null}
    </div>
  );
}
