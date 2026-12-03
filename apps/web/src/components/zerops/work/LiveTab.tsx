import {
  WORK_STATE_WORDS,
  type AppAddress,
  type FlowPullRequest,
} from "@t3tools/client-runtime/zerops";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { CopyButton } from "~/components/ui/copy-button";
import { Dot } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import type { WorkReference } from "~/rightPanelStore";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";

import { addressTime } from "../browserSites.logic";
import { MateFace } from "../primitives/MateFace";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import {
  historyReleases,
  releaseLine,
  type HistoryChange,
  type HistoryReleaseInput,
} from "../projects/projectHistory.logic";
import { placeLineView } from "../system/PlaceLine.logic";
import type { WorkRow } from "./work.logic";

const PREVIEW_ROWS = 5;

function changeKey(repository: string, number: number): string {
  return `${repository}:${String(number)}`;
}

function LivePreview({ address, groupId }: { address: AppAddress; groupId: string }) {
  const source = usePreviewWindowSource();
  const { host } = address;
  const frame = previewFrameNavigation(address, 0);
  return (
    <PictureFrame className="h-32" render={<div />}>
      <iframe
        className="pointer-events-none block size-full border-0"
        key={frame.key}
        sandbox={previewFrameSandbox(frame.src)}
        src={frame.src}
        tabIndex={-1}
        title={`Preview of ${host}`}
      />
      <Button
        className="absolute right-2 bottom-2"
        render={<Link {...previewWindowLocation(groupId, host, source)} />}
        size="sm"
        variant="secondary"
      >
        Open
      </Button>
    </PictureFrame>
  );
}

function LiveChanges({
  tag,
  recorded,
  mateOf,
  items,
  mine,
  onSelect,
}: {
  readonly tag: string;
  readonly recorded: ReadonlyArray<HistoryChange>;
  readonly mateOf: BoardChangeMateOf;
  readonly items: ReadonlyArray<WorkRow>;
  readonly mine: boolean;
  readonly onSelect: ((change: WorkReference) => void) | undefined;
}) {
  const [all, setAll] = useState(false);
  const work = useMemo(
    () =>
      new Set(
        items.flatMap(({ change }) =>
          change === undefined ? [] : [changeKey(change.pull.repository, change.pull.number)],
        ),
      ),
    [items],
  );
  const visible = mine
    ? recorded.filter(({ repository, number }) => work.has(changeKey(repository, number)))
    : recorded;
  return (
    <div className="space-y-1">
      <Text render={<h2 />} variant="heading">
        In {tag} <Text variant="meta">· {visible.length}</Text>
      </Text>
      {visible.length > 0 ? (
        <ul aria-label={`Changes in ${tag}`} className="m-0 list-none p-0">
          {(all ? visible : visible.slice(0, PREVIEW_ROWS)).map((change) => {
            const key = changeKey(change.repository, change.number);
            const mate = change.pull === undefined ? undefined : mateOf(change.pull.mateProjectId);
            const name = mate?.mine === true ? `your ${mate.name}` : mate?.name;
            const line = [name, addressTime(change.pull?.mergedAt, "merged ")]
              .filter(Boolean)
              .join(" · ");
            const select =
              onSelect !== undefined && work.has(key)
                ? () => onSelect({ repository: change.repository, number: change.number })
                : undefined;
            return (
              <li key={key}>
                <Row
                  lead={
                    mate?.tint === undefined ? undefined : (
                      <MateFace shape={mate.shape} size={24} state="idle" tint={mate.tint} />
                    )
                  }
                  line={line || undefined}
                  meta={`#${String(change.number)}`}
                  onClick={select}
                  pressable={select !== undefined}
                  render={select === undefined ? undefined : <Button variant="bare" />}
                  title={change.title}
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
  mine = false,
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
  readonly mine?: boolean;
  readonly onSelect?: (change: WorkReference) => void;
}) {
  const tag = place?.addressVersion?.release;
  const release = releases?.find((candidate) => candidate.tag === tag);
  const history = useMemo(() => {
    if (release === undefined) return undefined;
    return historyReleases({ releases: [release], merged: merged ?? [] })[0];
  }, [merged, release]);
  const recorded = useMemo(
    () =>
      history?.recorded?.toSorted((left, right) =>
        (right.pull?.mergedAt ?? "").localeCompare(left.pull?.mergedAt ?? ""),
      ),
    [history],
  );

  if (place?.nothingDeployed === true) return <EmptyState size="line">Nothing live yet</EmptyState>;
  if (place === undefined)
    return groupRead === "reading" ? (
      <Loading label={WORK_STATE_WORDS.live} shape="lines" />
    ) : (
      <EmptyState size="line">Production is unavailable</EmptyState>
    );

  const view = placeLineView(place);
  const { address } = view;
  const [, , since] = place.addressVersion?.line ?? [];
  const placeWords = place.words.join(" · ") || view.addressLine.slice(1).join(" · ");
  return (
    <div className={cn("space-y-2", className)}>
      {address === undefined ? null : <LivePreview address={address} groupId={groupId} />}
      {tag === undefined ? (
        placeWords.length === 0 ? null : (
          <Text variant="remark">{placeWords}</Text>
        )
      ) : (
        <div className="flex min-w-0 items-center gap-2">
          <Dot tone={view.tone} />
          <Text variant="heading">{tag}</Text>
          {since === undefined ? null : <Text variant="meta">· since {since}</Text>}
        </div>
      )}
      {address === undefined ? null : (
        <div className="flex min-w-0 items-center gap-1">
          <Text className="min-w-0 flex-1" title={address.host} truncate variant="code">
            {address.host}
          </Text>
          <CopyButton label="the address" value={address.url} />
          <Button
            aria-label={`Open ${address.host} in a new tab`}
            render={<a href={address.url} rel="noreferrer" target="_blank" />}
            size="icon-sm"
            variant="ghost-muted"
          >
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        </div>
      )}
      {tag === undefined ? null : recorded === undefined ? (
        releases === undefined ? (
          <Loading label="Release contents" shape="line" />
        ) : (
          <EmptyState size="line">
            {history === undefined ? "Release contents are unavailable" : releaseLine(history)}
          </EmptyState>
        )
      ) : (
        <LiveChanges
          items={items}
          key={tag}
          mateOf={mateOf}
          mine={mine}
          onSelect={onSelect}
          recorded={recorded}
          tag={tag}
        />
      )}
    </div>
  );
}
