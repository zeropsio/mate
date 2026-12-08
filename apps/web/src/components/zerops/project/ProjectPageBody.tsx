import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

import { mateSettingsLocation } from "~/components/settingsNext/mates/mates.logic";
import { OverviewStandInRow } from "~/components/settingsNext/overview/Overview";
import {
  overviewPlaceAddresses,
  placeKey,
  type SettingsPlaceRow,
} from "~/components/settingsNext/places/places.logic";
import { usePlaceResources } from "~/components/settingsNext/places/usePlaceResources";
import { resourceLine } from "~/components/settingsNext/resources.logic";
import { MatePageLink, PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Button, InlineButton } from "~/components/ui/button";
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
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";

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
          <Fragment key={place.id ?? place.kind}>
            <OverviewPlaceRow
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
            {place.slot || place.projectId === undefined ? null : (
              <OverviewPlaceDoors groupId={groupId} place={place} projectId={place.projectId} />
            )}
          </Fragment>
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
      : place.git?.branch
    : place.slot
      ? undefined
      : place.text;
  const door = putLive === undefined;
  const key = placeKey(place);
  const kind = place.slot ? place.text : place.version;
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
            search={key === undefined ? { tab: "places" } : { tab: "places", place: key }}
            to="/group/$groupId/settings"
          />
        ) : undefined
      }
      size="sm"
      title={place.title}
    />
  );
}

/**
 * A place's addresses and quick doors under its Overview row (Settings r5 §3): each address opens
 * its site, the doors open the place's pages in Places (rule A). The place's pages are offered as
 * Places offers them: only where the reader's Zerops role reads its project.
 */
function OverviewPlaceDoors({
  groupId,
  place,
  projectId,
}: {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly projectId: string;
}) {
  const { read: opens } = useProjectCapabilities(projectId);
  const { shown, more, offerDomain } = overviewPlaceAddresses(
    place,
    usePlaceAddresses(opens ? projectId : undefined),
    opens,
  );
  const resources = usePlaceResources(opens ? projectId : undefined);
  // A Zerops place's key in the URL is its project (`placeKey`).
  const page = { groupId, place: projectId } as const;
  return (
    <div className="min-w-0 ps-8" data-overview-place-doors="">
      {shown.map(({ key, host, line, door }) =>
        door?.kind === "site" ? (
          <Row externalHref={door.url} holdLine key={key} line={line} size="sm" title={host} />
        ) : !opens ? (
          <Row holdLine key={key} line={line} size="sm" title={host} />
        ) : (
          <Row
            holdLine
            key={key}
            line={line}
            meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
            pressable
            render={<PlacePageLink {...page} domain={host} sub="addresses" />}
            size="sm"
            title={host}
          />
        ),
      )}
      {more === 0 ? null : (
        <Row
          meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
          pressable
          render={<PlacePageLink {...page} />}
          size="sm"
          title={<Text variant="meta">+{more} more</Text>}
        />
      )}
      {resources?.kind === "known" ? (
        <Text
          className="block px-3 py-1.5"
          data-overview-place-resources=""
          truncate
          render={<p />}
          variant="meta"
        >
          {resourceLine(resources.total)}
        </Text>
      ) : null}
      {/* The doors are the line's small accents, at its size: the rows above lead. */}
      {opens ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-1 px-3 py-1.5 text-line">
          <InlineButton render={<PlacePageLink {...page} sub="addresses" />}>
            Addresses
          </InlineButton>
          <Text aria-hidden="true" variant="meta">
            ·
          </Text>
          <InlineButton render={<PlacePageLink {...page} sub="vault" />}>Vault</InlineButton>
          {offerDomain ? (
            <InlineButton
              className="ms-auto"
              render={<PlacePageLink {...page} intent="add-domain" sub="addresses" />}
            >
              Put it on your domain…
            </InlineButton>
          ) : null}
        </div>
      ) : null}
    </div>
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
  doors,
}: {
  readonly entry: ProjectsFlowGroup<T> | undefined;
  readonly props: Pick<ZeropsProjectsFlowProps<T>, "renderMate" | "renderComingBirth">;
  readonly keys: ReadonlyArray<{ readonly key: string; readonly projectId: string | null }>;
  /** Whether the project listing has answered: a Mate it does not name yet is still read. */
  readonly listed: boolean;
  /**
   * A Mate card's quick doors, by its key, its Zerops project and whether its pages open to the
   * reader (their Zerops role reads its project, as on the Mate's own page).
   */
  readonly doors?: ((key: string, projectId: string, opens: boolean) => ReactNode) | undefined;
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
      <OverviewMateCard
        key={key}
        projectId={mate.mate.projectId}
        render={(opens) =>
          props.renderMate(mate.item, {
            layout: "page-card",
            parts: [],
            press,
            doors: doors?.(key, mate.mate.projectId, opens),
          })
        }
      />
    );
  });
}

/** A Mate's card on the Overview, told whether the reader's Zerops role reads its project. */
function OverviewMateCard({
  projectId,
  render,
}: {
  readonly projectId: string;
  readonly render: (opens: boolean) => ReactNode;
}) {
  return render(useProjectCapabilities(projectId).read);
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

/**
 * A Mate card's doors on the Overview (Settings r5 §3): its Draft's site, then its Vault page where
 * it opens to the reader; nothing where neither stands.
 */
export function overviewMateDoors({
  draftUrl,
  groupId,
  mate,
  vault,
}: {
  readonly draftUrl: string | undefined;
  readonly groupId: string;
  readonly mate: string;
  readonly vault: boolean;
}): ReactNode {
  if (draftUrl === undefined && !vault) return undefined;
  const draft =
    draftUrl === undefined ? null : (
      <InlineButton render={<a href={draftUrl} rel="noreferrer" target="_blank" />}>
        Open draft
        <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    );
  return (
    <>
      {draft}
      {draft !== null && vault ? (
        <Text aria-hidden="true" variant="meta">
          ·
        </Text>
      ) : null}
      {vault ? (
        <InlineButton render={<MatePageLink groupId={groupId} mate={mate} sub="vault" />}>
          Vault
        </InlineButton>
      ) : null}
    </>
  );
}
