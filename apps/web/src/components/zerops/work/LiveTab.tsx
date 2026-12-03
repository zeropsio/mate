import { WORK_STATE_WORDS, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Dot } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import type { WorkLook, WorkReference } from "~/rightPanelStore";
import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";
import { useAppReleaseEnded } from "~/zerops/useZeropsChangeLandedEvents";

import { placeAddress } from "../place/place.logic";
import { PreviewFrame } from "../preview/PreviewFrame";
import { lookTarget } from "../preview/preview.logic";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import {
  historyReleases,
  type HistoryChange,
  type HistoryReleaseInput,
} from "../projects/projectHistory.logic";
import { placeLineView } from "../system/PlaceLine.logic";
import type { WorkRow } from "./work.logic";
import { WorkListHead, WorkListRow } from "./WorkList";
import { shortAge } from "./workTime";

const PREVIEW_ROWS = 5;

function changeKey(repository: string, number: number): string {
  return `${repository}:${String(number)}`;
}

function LiveChanges({
  tag,
  recorded,
  mateOf,
  mine,
  onSelect,
}: {
  readonly tag: string;
  readonly recorded: ReadonlyArray<HistoryChange>;
  readonly mateOf: BoardChangeMateOf;
  readonly mine: boolean;
  readonly onSelect: ((change: WorkReference) => void) | undefined;
}) {
  const [all, setAll] = useState(false);
  const visible = recorded
    .filter(
      ({ pull }) => !mine || (pull !== undefined && mateOf(pull.mateProjectId)?.mine === true),
    )
    .toSorted((left, right) =>
      (right.pull?.mergedAt ?? "").localeCompare(left.pull?.mergedAt ?? ""),
    );
  const heading = <WorkListHead count={visible.length} folds title={`In ${tag}`} />;
  const contents = (
    <>
      {visible.length > 0 ? (
        <ul aria-label={`Changes in ${tag}`} className="m-0 list-none p-0">
          {(all ? visible : visible.slice(0, PREVIEW_ROWS)).map((change) => {
            const key = changeKey(change.repository, change.number);
            const mate = change.pull === undefined ? undefined : mateOf(change.pull.mateProjectId);
            const name = mate?.mine === true ? `your ${mate.name}` : mate?.name;
            const mergedAt = change.pull?.mergedAt;
            const line = [name, mergedAt == null ? null : shortAge(mergedAt)]
              .filter(Boolean)
              .join(" · ");
            const select =
              onSelect !== undefined && change.pull !== undefined
                ? () => onSelect({ repository: change.repository, number: change.number })
                : undefined;
            return (
              <li key={key}>
                <WorkListRow
                  mate={
                    mate?.tint === undefined ? undefined : { shape: mate.shape, tint: mate.tint }
                  }
                  number={`#${String(change.number)}`}
                  onOpen={select}
                  title={change.title}
                  words={line}
                />
              </li>
            );
          })}
        </ul>
      ) : null}
      {visible.length > PREVIEW_ROWS ? (
        <Button
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
          size="sm"
          variant="ghost"
        >
          {all ? "Show fewer" : `Show all ${String(visible.length)}`}
        </Button>
      ) : null}
    </>
  );
  return (
    <Collapsible>
      {heading}
      <CollapsiblePanel>{contents}</CollapsiblePanel>
    </Collapsible>
  );
}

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
  return (
    <div className="space-y-1">
      <WorkListHead count={items.length} title={`In ${tag}`} />
      <ul aria-label={`Changes in ${tag}`} className="m-0 list-none p-0">
        {(all ? items : items.slice(0, PREVIEW_ROWS)).map((row) => {
          const mate = row.mateProjectId === undefined ? undefined : mateOf(row.mateProjectId);
          const change = row.change;
          return (
            <li key={row.key}>
              <WorkListRow
                mate={mate?.tint === undefined ? undefined : { shape: mate.shape, tint: mate.tint }}
                number={change === null ? undefined : `#${change.number}`}
                onOpen={
                  onSelect === undefined || change === null
                    ? undefined
                    : () => onSelect({ repository: change.repo, number: change.number })
                }
                title={row.title}
                words={row.holderName ?? ""}
              />
            </li>
          );
        })}
      </ul>
      {items.length > PREVIEW_ROWS ? (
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
  releases,
  merged,
  mateOf,
  items,
  live,
  liveKnown,
  mine = false,
  onLook,
  onSelect,
}: {
  readonly className?: string;
  readonly groupId: string;
  readonly place: PlaceLine | undefined;
  readonly groupRead: "reading" | "known" | "unavailable";
  readonly releases?: ReadonlyArray<HistoryReleaseInput> | undefined;
  readonly merged?: ReadonlyArray<FlowPullRequest> | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly items: ReadonlyArray<WorkRow>;
  readonly live: { readonly tag: string; readonly at: string | null } | null | undefined;
  readonly liveKnown: boolean;
  readonly mine?: boolean;
  readonly onLook: (look: WorkLook) => void;
  readonly onSelect?: (change: WorkReference) => void;
}) {
  const source = usePreviewWindowSource();
  const tag = live?.tag;
  const ended = useAppReleaseEnded(groupId);
  const history = useMemo(() => {
    const live = new Set(ended.filter(({ outcome }) => outcome === "live").map(({ tag }) => tag));
    const landed = (releases ?? []).filter(
      (release) => release.tag === tag || live.has(release.tag),
    );
    return historyReleases({ releases: landed, merged: merged ?? [] });
  }, [ended, merged, releases, tag]);
  const earlier = history
    .filter((release) => release.tag !== tag && release.recorded !== undefined)
    .toSorted((left, right) => right.taggedAt.localeCompare(left.taggedAt));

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
      {earlier.map((release) => (
        <LiveChanges
          key={release.tag}
          mateOf={mateOf}
          mine={mine}
          onSelect={onSelect}
          recorded={release.recorded ?? []}
          tag={release.tag}
        />
      ))}
    </div>
  );
}
