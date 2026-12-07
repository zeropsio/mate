import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

import { mateSettingsLocation } from "~/components/settingsNext/mates/mates.logic";
import { overviewPlaceLine } from "~/components/settingsNext/overview/overview.logic";
import type { SettingsPlaceRow } from "~/components/settingsNext/places/places.logic";
import { Dot } from "~/components/ui/dot";
import { InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { ComingMateFace, matesOf, type FlowMateEntry } from "../projects/flowSteps";
import { mateOpenChange } from "../projects/projectCard.logic";
import { comingMateLine } from "../projects/projectsView.logic";
import type {
  ComingBirthRow,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "../projects/ZeropsProjectsFlow";
import { AddMateCard, ComingMateCard, MateCardStandIn, MateCards } from "../system/MateCard";

export function OverviewPlaces({
  addressCounts,
  groupId,
  places,
  read,
}: {
  readonly addressCounts: ReadonlyMap<string, number>;
  readonly groupId: string;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly read: "reading" | "known" | "unavailable";
}) {
  if (read === "reading" && places.length === 0) {
    return (
      <Card data-zerops-surface="overview-places" size="rows">
        <Loading label="Places" shape="rows">
          <PlaceRowStandIn />
        </Loading>
      </Card>
    );
  }
  if (read === "unavailable" || places.length === 0) {
    return (
      <Card data-zerops-surface="overview-places" size="sm" variant="slot">
        {read === "known" ? (
          <div className="grid gap-1">
            <Text render={<p />} variant="label">
              Not live yet
            </Text>
            <Text render={<p />} variant="remark">
              A Mate puts the project live once there is code.
            </Text>
          </div>
        ) : (
          <Text render={<p />} variant="remark">
            Places are unavailable.
          </Text>
        )}
      </Card>
    );
  }
  return (
    <Card
      data-zerops-surface="overview-places"
      size="rows"
      tone={places.some((place) => place.state === "failing") ? "failed" : undefined}
    >
      {places.map((place) => (
        <OverviewPlaceRow
          addressCount={place.id === undefined ? 0 : addressCounts.get(place.id)}
          key={place.id ?? place.kind}
          groupId={groupId}
          place={place}
        />
      ))}
    </Card>
  );
}

function OverviewPlaceRow({
  addressCount,
  groupId,
  place,
}: {
  /** `undefined` while the place's addresses are read: their line is held. */
  readonly addressCount: number | undefined;
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
}) {
  const { address, addressRead, more, text, tone } = overviewPlaceLine(place, addressCount);
  return (
    <div className="min-w-0 border-border [&+&]:border-t">
      <Row
        lead={<Dot tone={tone} />}
        line={text}
        lineWraps
        meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
        pressable
        render={
          <Link
            params={{ groupId }}
            search={{
              tab: "places",
              ...(place.id === undefined ? {} : { place: place.id }),
            }}
            to="/group/$groupId/settings"
          />
        }
        size="sm"
        title={place.title}
      />
      {addressRead ? (
        <AddressLineStandIn />
      ) : address === undefined ? null : (
        <div className="-mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 px-3 pb-2.5 ps-11">
          <InlineButton
            className="min-w-0 max-w-full text-caption"
            render={<a href={address.url} rel="noreferrer" target="_blank" />}
            tone="muted"
          >
            <RealName className="break-all">{address.host}</RealName>
            <ArrowUpRightIcon aria-hidden="true" />
          </InlineButton>
          {more > 0 ? <Text variant="meta">+{more} more</Text> : null}
        </div>
      )}
    </div>
  );
}

/** A place's row while the project's places are read: its dot, name, line and address. */
function PlaceRowStandIn() {
  return (
    <div className="min-w-0">
      <Row
        lead={<Skeleton className="size-2" shape="pill" surface="card" />}
        line={
          <span className="flex h-4 items-center">
            <Skeleton className="h-2.5 w-40" surface="card" />
          </span>
        }
        size="sm"
        title={
          <span className="flex h-5 items-center">
            <Skeleton className="h-3 w-24" surface="card" />
          </span>
        }
      />
      <AddressLineStandIn />
    </div>
  );
}

/** A place's address line while it is read. */
function AddressLineStandIn() {
  return (
    <div aria-hidden="true" className="-mt-0.5 flex h-6.5 min-w-0 items-center px-3 pb-2.5 ps-11">
      <Skeleton className="h-2.5 w-36" surface="card" />
    </div>
  );
}

export function OverviewMateCards({
  addStep,
  children,
  count,
  onAdd,
  unavailable,
}: {
  readonly addStep: boolean;
  readonly children: ReactNode;
  readonly count: number | undefined;
  readonly onAdd: (() => void) | undefined;
  readonly unavailable: boolean;
}) {
  if (unavailable) {
    return (
      <Card size="sm" variant="slot">
        <Text render={<p />} variant="remark">
          Mates are unavailable.
        </Text>
      </Card>
    );
  }
  return (
    <>
      {count === 0 && onAdd === undefined ? (
        <Card size="sm" variant="slot">
          <div className="grid gap-1">
            <Text render={<p />} variant="label">
              No Mates yet
            </Text>
            {addStep ? null : (
              <Text render={<p />} variant="remark">
                A Mate writes this project’s code in its own workspace.
              </Text>
            )}
          </div>
        </Card>
      ) : null}
      <MateCards>
        {count === undefined ? <MateCardStandIn /> : children}
        {onAdd === undefined ? null : (
          <AddMateCard
            alone={false}
            line="Its own workspace and preview"
            onAdd={onAdd}
            why={null}
          />
        )}
      </MateCards>
    </>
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
          review: mateOpenChange(entry.flow, mate.mate.projectId),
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
      menu={birth?.menu}
      name={mate.mate.name}
      press={press}
      stopped={birth?.stopped ?? false}
    />
  );
}
