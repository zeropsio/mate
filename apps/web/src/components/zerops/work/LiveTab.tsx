import {
  WORK_EMPTY_WORDS,
  WORK_GROUP_WORDS,
  WORK_PLACE_WORDS,
  WORK_STATE_WORDS,
} from "@t3tools/client-runtime/zerops";

import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { cn } from "~/lib/utils";
import type { WorkLook, WorkReference } from "~/rightPanelStore";
import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";

import { PreviewFrame } from "../preview/PreviewFrame";
import { lookTarget } from "../preview/preview.logic";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import { placeLineView } from "../system/PlaceLine.logic";
import type { WorkRow } from "./work.logic";
import { WorkEmptyLine } from "./WorkEmptyLine";
import { WorkGroupSection } from "./WorkList";
import { WorkPlaceLine } from "./WorkPlaceLine";
import { workMoment } from "./workTime";

function CurrentRelease({
  tag,
  items,
  mateOf,
  onSelect,
}: {
  readonly tag: string;
  readonly items: ReadonlyArray<WorkRow>;
  readonly mateOf: BoardChangeMateOf;
  readonly onSelect: ((change: WorkReference) => void) | undefined;
}) {
  return (
    <WorkGroupSection
      group={{ key: "live", label: WORK_GROUP_WORDS.live(tag), rows: items }}
      mateOf={mateOf}
      onOpen={(work) => {
        if ("repository" in work) onSelect?.(work);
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
  readonly mateOf: BoardChangeMateOf;
  readonly items: ReadonlyArray<WorkRow>;
  readonly live: { readonly tag: string; readonly at: string | null } | null | undefined;
  readonly liveKnown: boolean;
  readonly onLook: (look: WorkLook) => void;
  readonly onSelect?: (change: WorkReference) => void;
}) {
  const source = usePreviewWindowSource();
  const tag = live?.tag;
  if (live === null) return <WorkEmptyLine words={WORK_EMPTY_WORDS.production} />;
  if (place === undefined)
    return groupRead === "reading" ? (
      <Loading label={WORK_STATE_WORDS.live} shape="lines" />
    ) : (
      <EmptyState size="line">Production is unavailable</EmptyState>
    );

  const view = placeLineView(place);
  const address = view.address;
  const look = address === undefined ? undefined : lookTarget(address);
  const words =
    tag === undefined ? undefined : WORK_PLACE_WORDS.live(tag, workMoment(live?.at ?? undefined));
  return (
    <div className={cn("space-y-2", className)}>
      <WorkPlaceLine picture={look !== undefined} place={place} title={view.title} words={words} />
      {look === undefined ? null : (
        <PreviewFrame
          address={address}
          fullPage={previewWindowLocation(groupId, look.host, source, look.work)}
          onOpen={() => onLook(look)}
          size="picture"
        />
      )}
      {!liveKnown ? (
        <EmptyState size="line">Live work is unavailable</EmptyState>
      ) : tag === undefined || items.length === 0 ? null : (
        <CurrentRelease items={items} key={tag} mateOf={mateOf} onSelect={onSelect} tag={tag} />
      )}
    </div>
  );
}
