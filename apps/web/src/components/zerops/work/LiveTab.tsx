import { WORK_GROUP_WORDS, WORK_STATE_WORDS } from "@t3tools/client-runtime/zerops";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import type { WorkLook, WorkReference } from "~/rightPanelStore";
import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";

import { placeAddress } from "../place/place.logic";
import { PreviewFrame } from "../preview/PreviewFrame";
import { lookTarget } from "../preview/preview.logic";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import { placeLineView } from "../system/PlaceLine.logic";
import { mergedList } from "./mergedTab.logic";
import type { WorkRow } from "./work.logic";
import { WorkListHead, WorkRows } from "./WorkList";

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
  const [all, setAll] = useState(false);
  const { rows, more } = mergedList({ count: items.length, items, waits: 0 }, all);
  return (
    <div className="space-y-1">
      <WorkListHead count={items.length} title={WORK_GROUP_WORDS.live(tag)} />
      <WorkRows
        mateOf={mateOf}
        rows={rows}
        onOpen={(work) => {
          if ("repository" in work) onSelect?.(work);
        }}
      />
      {more > 0 ? (
        <Button
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
          size="sm"
          variant="ghost"
        >
          {all ? "Show fewer" : `Show all ${items.length}`}
        </Button>
      ) : null}
    </div>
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
  if (place?.nothingDeployed === true) return <EmptyState size="line">Nothing live yet</EmptyState>;
  if (place === undefined)
    return groupRead === "reading" ? (
      <Loading label={WORK_STATE_WORDS.live} shape="lines" />
    ) : (
      <EmptyState size="line">Production is unavailable</EmptyState>
    );

  const view = placeLineView(place);
  const address = view.address ?? placeAddress(place.kind, place.addresses);
  const look = address === undefined ? undefined : lookTarget(address);
  const [, , since] = place.addressVersion?.line ?? [];
  const placeWords = place.words.join(" · ") || view.addressLine.slice(1).join(" · ");
  return (
    <div className={cn("space-y-2", className)}>
      <PreviewFrame
        address={address}
        fullPage={previewWindowLocation(groupId, look?.host, source, look?.work)}
        onOpen={look === undefined ? undefined : () => onLook(look)}
        size="picture"
      />
      {address === undefined && tag === undefined ? (
        placeWords.length === 0 ? null : (
          <Text variant="remark">{placeWords}</Text>
        )
      ) : (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          <Dot tone={view.tone} />
          <Text variant="heading">{tag ?? view.title}</Text>
          {since === undefined || tag === undefined ? null : (
            <Text variant="meta">· since {since}</Text>
          )}
        </div>
      )}
      {!liveKnown ? (
        <EmptyState size="line">Live work is unavailable</EmptyState>
      ) : tag === undefined ? null : (
        <CurrentRelease items={items} key={tag} mateOf={mateOf} onSelect={onSelect} tag={tag} />
      )}
    </div>
  );
}
