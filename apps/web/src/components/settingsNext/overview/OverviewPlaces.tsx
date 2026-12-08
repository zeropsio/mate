import { Link } from "@tanstack/react-router";
import { PHASE_WORDS, PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import {
  placeFirstAddresses,
  type SettingsPlaceRow,
} from "~/components/settingsNext/places/places.logic";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";

import { OverviewStandInRow } from "./Overview";

const CHEVRON = <ChevronRightIcon aria-hidden="true" className="size-4" />;

/**
 * Where the project runs, one line a place: Dev, then each place in the project's one order
 * (`projectPlaces`), as Places draws its bands. A line opens its place in Places; Production's
 * one working address opens its site under it. What a place costs is Places'.
 */
export function OverviewPlaces({
  dev,
  groupId,
  onPutLive,
  places,
  putLivePrimary,
  read,
}: {
  /** What runs in Dev (`overviewDevLine`); none while the Mates are read. */
  readonly dev: string | undefined;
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
          <OverviewStandInRow lead />
        </Loading>
      ) : read === "unavailable" && places.length === 0 ? (
        // An unreadable project says so alone: nothing of it, Dev included, is known.
        <Row size="sm" title="Places are unavailable" />
      ) : (
        <>
          <Row
            data-overview-place="dev"
            lead={<StopGlyph label={PHASE_WORDS.draft} stop={1} tone="own" />}
            line={dev}
            meta={CHEVRON}
            pressable
            render={
              <Link params={{ groupId }} search={{ tab: "places" }} to="/group/$groupId/settings" />
            }
            size="sm"
            title={PLACE_WORDS.dev}
          />
          {places.map((row) => (
            <Fragment key={row.id ?? row.kind}>
              <OverviewPlaceRow
                groupId={groupId}
                place={row}
                putLive={
                  row.slot && onPutLive !== undefined ? (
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
              {row.kind === "production" && !row.slot ? <ProductionAddress place={row} /> : null}
            </Fragment>
          ))}
        </>
      )}
    </Card>
  );
}

/** A place's line: its phase mark, its version and date, and its standing unless it runs calm. */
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
  // A calm Stage names the branch it delivers to; a calm Production its address, under it.
  const calmLine = production ? undefined : place.git?.branch;
  const line = calm ? calmLine : place.slot ? undefined : place.text;
  const door = putLive === undefined;
  const key = place.key;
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
            {door ? CHEVRON : null}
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
 * Production's one working address (`placeFirstAddresses`), opening its site; nothing while none
 * works. Its project's own addresses are read where the reader's Zerops role reads the project,
 * else the place's doors stand for them.
 */
function ProductionAddress({ place }: { readonly place: SettingsPlaceRow }) {
  const { read: opens } = useProjectCapabilities(place.projectId);
  const read = usePlaceAddresses(opens ? place.projectId : undefined);
  const address = placeFirstAddresses(place, opens ? read : undefined, opens).working;
  if (address === undefined) return null;
  return (
    <div className="min-w-0 ps-8" data-overview-address="">
      <Row externalHref={address.url} size="sm" title={address.host} />
    </div>
  );
}
