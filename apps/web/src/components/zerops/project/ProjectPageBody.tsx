import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

import { mateSettingsLocation } from "~/components/settingsNext/mates/mates.logic";
import { OverviewStandInRow } from "~/components/settingsNext/overview/Overview";
import type { SettingsPlaceRow } from "~/components/settingsNext/places/places.logic";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { ComingMateFace, matesOf, type FlowMateEntry } from "../projects/flowSteps";
import { comingMateLine } from "../projects/projectsView.logic";
import type {
  ComingBirthRow,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "../projects/ZeropsProjectsFlow";
import { AddMateCard, ComingMateCard, MateCardStandIn, MateCards } from "../system/MateCard";

export function OverviewPlaces({
  groupId,
  onPutLive,
  places,
  putLivePrimary,
  read,
}: {
  readonly groupId: string;
  readonly onPutLive: (() => void) | undefined;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly putLivePrimary: boolean;
  readonly read: "reading" | "known" | "unavailable";
}) {
  return (
    <Card data-zerops-surface="overview-places" size="rows">
      {read === "reading" ? (
        <Loading label="Places" shape="rows">
          <OverviewStandInRow lead />
          <OverviewStandInRow lead />
        </Loading>
      ) : places.length === 0 ? (
        <Row
          size="sm"
          title={read === "unavailable" ? "Places are unavailable" : "No places yet"}
        />
      ) : (
        places.map((place) => (
          <OverviewPlaceRow
            key={place.id ?? place.kind}
            groupId={groupId}
            place={place}
            putLive={
              place.slot && onPutLive !== undefined ? (
                <Button
                  onClick={onPutLive}
                  size="sm"
                  variant={putLivePrimary ? "primary" : "secondary"}
                >
                  Put it live…
                </Button>
              ) : undefined
            }
          />
        ))
      )}
    </Card>
  );
}

function OverviewPlaceRow({
  groupId,
  place,
  putLive,
}: {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly putLive: ReactNode;
}) {
  const production = place.kind === "production";
  const calm = place.state === "running";
  const failed = place.state === "failing";
  const line = calm
    ? production
      ? place.brought
      : place.branch
    : place.slot
      ? undefined
      : place.text;
  const door = putLive === undefined;
  const kind = place.slot ? place.text : place.versionLabel;
  return (
    <Row
      badges={kind === undefined ? undefined : <Text variant="meta">{kind}</Text>}
      control={putLive}
      controlStays
      lead={
        <StopGlyph
          label={production ? "Live" : "Merged"}
          stop={production ? 4 : 3}
          tone={failed ? "failed" : calm ? "own" : "muted"}
        />
      }
      line={
        line === undefined ? undefined : failed || place.tone === "warning" ? (
          <span className="inline-flex max-w-full items-center gap-1.5">
            <Dot tone={failed ? "danger" : "warning"} />
            <span className="truncate">{line}</span>
          </span>
        ) : (
          line
        )
      }
      meta={
        place.since === undefined && !door ? undefined : (
          <span className="inline-flex items-center gap-2">
            {place.since}
            {door ? <ChevronRightIcon aria-hidden="true" className="size-4" /> : null}
          </span>
        )
      }
      pressable={door}
      render={
        door ? (
          <Link
            params={{ groupId }}
            search={place.id === undefined ? { tab: "places" } : { tab: "places", place: place.id }}
            to="/group/$groupId/settings"
          />
        ) : undefined
      }
      size="sm"
      title={place.title}
    />
  );
}

export function OverviewMateCards({
  children,
  count,
  onAdd,
  unavailable,
}: {
  readonly children: ReactNode;
  readonly count: number | undefined;
  readonly onAdd: (() => void) | undefined;
  readonly unavailable: boolean;
}) {
  if (unavailable) {
    return (
      <Card size="rows">
        <Row size="sm" title="Mates are unavailable" />
      </Card>
    );
  }
  return (
    <MateCards>
      {count === undefined ? <MateCardStandIn /> : children}
      {onAdd === undefined ? null : <AddMateCard alone={count === 0} onAdd={onAdd} />}
    </MateCards>
  );
}

/** Each Mate HQ names, as its card; a card still being read while the project's row is. */
export function OverviewMateRows<T>({
  entry,
  props,
  keys,
  listed,
}: {
  readonly entry: ProjectsFlowGroup<T> | undefined;
  readonly props: Pick<ZeropsProjectsFlowProps<T>, "renderMate" | "renderComingBirth">;
  readonly keys: ReadonlyArray<{ readonly key: string; readonly projectId: string | null }>;
  /** Whether the project listing has answered: a Mate it does not name yet is still read. */
  readonly listed: boolean;
}) {
  const mates = entry === undefined ? [] : matesOf(entry);
  return keys.map(({ key, projectId }) => {
    const mate = mates.find((candidate) => candidate.mate.projectId === (projectId ?? key));
    if (mate === undefined || entry === undefined)
      return listed ? null : <MateCardStandIn key={key} />;
    const press = <Link {...mateSettingsLocation(entry.group.groupId, key)} />;
    return mate.kind === "coming" ? (
      <ComingMate
        birth={props.renderComingBirth?.(mate.mate.projectId)}
        key={key}
        mate={mate}
        press={press}
      />
    ) : (
      <Fragment key={key}>
        {props.renderMate(mate.item, {
          layout: "page-card",
          parts: [],
          press,
          quiet: true,
        })}
      </Fragment>
    );
  });
}

function ComingMate<T>({
  mate,
  birth,
  press,
}: {
  readonly mate: Extract<FlowMateEntry<T>, { kind: "coming" }>;
  readonly birth: ComingBirthRow | undefined;
  readonly press: ReactElement;
}) {
  return (
    <ComingMateCard
      face={<ComingMateFace coming={mate.coming} size={64} />}
      line={birth?.line ?? comingMateLine(mate.coming)}
      name={mate.mate.name}
      press={press}
      stopped={birth?.stopped ?? false}
    />
  );
}
