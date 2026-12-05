import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { PlaceDoors } from "~/components/zerops/place/PlaceDoors";

import type { SettingsPlaceRow } from "./places.logic";

type PlacesRead = "reading" | "known" | "unavailable";

export function PlacesView({
  groupId,
  read,
  places,
  place,
  domain,
  drafts,
  automatic,
  repositories,
  stageSetup,
  actions,
  information: Information,
}: {
  readonly groupId: string;
  readonly read: PlacesRead;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly place?: string | undefined;
  readonly domain?: string | undefined;
  readonly drafts?: ReactNode;
  readonly automatic?: ReactNode;
  readonly repositories?: ReadonlyArray<string> | undefined;
  readonly stageSetup?: { readonly line: string; readonly action?: ReactNode } | undefined;
  readonly actions?: (place: SettingsPlaceRow) => ReactNode;
  readonly information: ComponentType<{
    readonly groupId: string;
    readonly place: SettingsPlaceRow;
    readonly detail?: boolean;
    readonly domain?: string | undefined;
  }>;
}) {
  const selected = place === undefined ? undefined : places.find(({ id }) => id === place);
  if (place !== undefined) {
    return (
      <div className="grid min-w-0 gap-4" data-settings-place={place}>
        <div>
          <Button
            render={
              <Link
                params={{ groupId }}
                search={{ setup: "places" }}
                to="/group/$groupId/settings"
              />
            }
            size="sm"
            variant="sidebar"
          >
            <ChevronLeftIcon aria-hidden="true" />
            Places
          </Button>
        </div>
        {selected === undefined ? (
          read === "reading" ? (
            <Loading label="Reading place" shape="rows" />
          ) : (
            <Failure cause="This place is unavailable" size="line" />
          )
        ) : (
          <Section
            action={<SitesDoor groupId={groupId} place={selected} />}
            line={<Standing groupId={groupId} place={selected} />}
            title={<PlaceTitle place={selected} />}
          >
            <Information domain={domain} groupId={groupId} place={selected} detail />
            {actions?.(selected)}
          </Section>
        )}
      </div>
    );
  }
  return (
    <Section
      data-settings-places=""
      line="Where changes run, from Drafts to Production."
      title="Places"
    >
      {read === "unavailable" ? (
        <Failure cause="Couldn't read this project's places" size="line" />
      ) : (
        <ol className="m-0 grid min-w-0 list-none gap-3 border-s border-rule ps-3">
          <li>
            <Card size="rows" variant="slot">
              <Row
                line="Each Draft runs at the address on its card."
                lineWraps
                size="sm"
                title="Drafts"
              />
              {drafts}
            </Card>
          </li>
          {repositories === undefined || repositories.length === 0 ? null : (
            <li>
              <Card size="rows" variant="flat">
                <Row
                  line={repositories.join(", ")}
                  lineWraps
                  size="sm"
                  title={<RealName>main</RealName>}
                />
                {automatic}
              </Card>
            </li>
          )}
          {stageSetup === undefined ? null : (
            <li>
              <Card size="rows" variant="flat">
                <Row
                  control={stageSetup.action}
                  line={stageSetup.line}
                  lineWraps
                  size="sm"
                  title="Stage"
                />
              </Card>
            </li>
          )}
          {[
            ...places.filter(({ kind }) => kind === "stage"),
            ...places.filter(({ kind }) => kind === "production"),
          ].map((row) => (
            <li key={row.id ?? `${row.kind}/${row.title}`}>
              <PlaceCard groupId={groupId} place={row}>
                <Information groupId={groupId} place={row} />
                {actions?.(row)}
              </PlaceCard>
            </li>
          ))}
          {read === "reading" ? (
            <li>
              <Loading label="Reading places" shape="rows" />
            </li>
          ) : null}
        </ol>
      )}
    </Section>
  );
}

function PlaceTitle({ place }: { readonly place: SettingsPlaceRow }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      {place.title}
      {place.platform === undefined ? null : <Badge>{place.platform}</Badge>}
    </span>
  );
}

function Standing({
  groupId,
  place,
}: {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
}) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Dot tone={place.tone} />
      <span>{place.text}</span>
      {place.reason === undefined ? null : <span>{place.reason}</span>}
      {place.check === undefined ? null : (
        <InlineButton
          render={<a href={place.check.url} rel="noreferrer" target="_blank" />}
          tone="plain"
        >
          {place.check.label}
          <ArrowUpRightIcon aria-hidden="true" />
        </InlineButton>
      )}
      {place.tone === "danger" ? (
        <InlineButton
          render={<Link params={{ groupId }} to="/group/$groupId/board" />}
          tone="plain"
        >
          See it on the Board
        </InlineButton>
      ) : null}
    </span>
  );
}

function SitesDoor({
  groupId,
  place,
}: {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
}) {
  return place.projectId === undefined || place.addresses.length === 0 ? null : (
    <PlaceDoors
      look="page"
      name={place.title}
      sites={{ groupId, kind: place.kind, projectId: place.projectId }}
    />
  );
}

function PlaceCard({
  groupId,
  place,
  children,
}: {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly children: ReactNode;
}) {
  return (
    <Card data-settings-place-row={place.kind} size="rows" variant="flat">
      <Row
        controlStays
        control={
          place.id === undefined ? null : (
            <Button
              aria-label={`Open ${place.title}`}
              render={
                <Link
                  params={{ groupId }}
                  search={{ setup: "places", place: place.id }}
                  to="/group/$groupId/settings"
                />
              }
              size="icon-sm"
              variant="ghost"
            >
              <ChevronRightIcon aria-hidden="true" />
            </Button>
          )
        }
        line={<Standing groupId={groupId} place={place} />}
        lineWraps
        size="sm"
        title={<PlaceTitle place={place} />}
      />
      {children}
    </Card>
  );
}
