import { Link } from "@tanstack/react-router";
import { PHASE_WORDS, PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import type { AppAddress } from "@t3tools/client-runtime/zerops/placeAddresses";

import { placeLocation } from "~/components/settingsNext/settingsNext.logic";
import type { SettingsPlaceRow } from "~/components/settingsNext/places/places.logic";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";

import { OverviewStandInRow } from "./Overview";
import {
  overviewDraftRow,
  overviewPreviewLine,
  type overviewAddresses,
  type OverviewDevMate,
} from "./overview.logic";

const CHEVRON = <ChevronRightIcon aria-hidden="true" className="size-4" />;
/** How many of a Stage's or the Production's open addresses its box lists before `n more`. */
const PLACE_ADDRESSES_SHOWN = 2;

/**
 * Where the project runs and every address a person opens there, once, by phase: Dev with each
 * Mate's open Drafts (opened in that Mate's browser) and its Preview as one quiet line, then each
 * place in the project's one order (`projectPlaces`), as Places draws its bands, with its open
 * addresses under it. A place's line opens it in Places; what a place costs is Places'.
 */
export function OverviewPlaces({
  addresses,
  dev,
  groupId,
  onOpenDraft,
  onPutLive,
  places,
  putLivePrimary,
  read,
}: {
  /** The application's open addresses by phase (`overviewAddresses`). */
  readonly addresses: ReturnType<typeof overviewAddresses>;
  /** What runs in Dev (`overviewDevLine`); none while the Mates are read. */
  readonly dev: string | undefined;
  readonly groupId: string;
  /** Opens a Dev address in its Mate's browser (Settings holds no conversation). */
  readonly onOpenDraft: (mateProjectId: string, url: string) => void;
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
          {addresses.mates.map((mate) => (
            <OverviewDevMateBlock key={mate.projectId} mate={mate} onOpen={onOpenDraft} />
          ))}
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
              {row.slot ? null : (
                <OverviewPlaceAddresses
                  addresses={addresses.of(row)}
                  more={
                    row.key === undefined ? undefined : placeLocation(groupId, row.key, "addresses")
                  }
                  projectId={row.projectId}
                />
              )}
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

/** The indent every address under its phase's line keeps, past the phase mark. */
const UNDER = "min-w-0 ps-8";

/**
 * A Mate's open addresses in Dev under its name: each Draft as a row opening it in the Mate's
 * browser, then its Preview as one quiet line saying what runs there.
 */
function OverviewDevMateBlock({
  mate,
  onOpen,
}: {
  readonly mate: OverviewDevMate;
  readonly onOpen: (mateProjectId: string, url: string) => void;
}) {
  return (
    <div className={UNDER} data-overview-mate={mate.name}>
      <Text className="block px-3 pt-1" variant="meta">
        {mate.name}
      </Text>
      {mate.drafts.map((address) => {
        const { title, badge, line } = overviewDraftRow(address);
        return (
          <Row
            badges={badge === undefined ? undefined : <Text variant="meta">{badge}</Text>}
            data-overview-address="draft"
            key={address.key}
            line={line}
            pressable
            render={<button onClick={() => onOpen(mate.projectId, address.url)} type="button" />}
            size="sm"
            title={title}
          />
        );
      })}
      {mate.previews.length === 0 ? null : (
        <div className="flex min-w-0 flex-wrap gap-x-3 px-1.5 pb-1">
          {mate.previews.map((address) => (
            <Button
              className="min-w-0"
              data-overview-address="preview"
              key={address.key}
              onClick={() => onOpen(mate.projectId, address.url)}
              size="xs"
              title={address.host}
              variant="link"
            >
              <span className="truncate">{overviewPreviewLine(address, mate.previews.length)}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A Stage's or the Production's open addresses under its line, the first few, then `n more` to the
 * place's Addresses page. That page opens only where the reader's Zerops role reads the place's
 * project, as Places offers it (`PlaceInformation`); elsewhere every address is listed here.
 */
function OverviewPlaceAddresses({
  addresses,
  more,
  projectId,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly more: ReturnType<typeof placeLocation> | undefined;
  readonly projectId: string | undefined;
}) {
  const { read: opens } = useProjectCapabilities(projectId);
  if (addresses.length === 0) return null;
  const link = opens ? more : undefined;
  const shown = link === undefined ? addresses : addresses.slice(0, PLACE_ADDRESSES_SHOWN);
  const rest = addresses.length - shown.length;
  return (
    <div className={UNDER}>
      {shown.map((address) => (
        <Row
          data-overview-address={address.place}
          externalHref={address.url}
          key={address.key}
          size="sm"
          title={address.host}
        />
      ))}
      {rest <= 0 || link === undefined ? null : (
        <Button className="ms-1.5" render={<Link {...link} />} size="xs" variant="ghost-muted">
          {rest} more
        </Button>
      )}
    </div>
  );
}
