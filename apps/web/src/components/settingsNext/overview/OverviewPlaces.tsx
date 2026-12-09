import { Link } from "@tanstack/react-router";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ArrowUpRightIcon, ChevronRightIcon, LayersIcon, ServerIcon } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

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
  OVERVIEW_PLACE_WORDS,
  overviewMateLine,
  overviewPreviewLine,
  overviewPlaceWords,
  overviewRuns,
  type overviewAddresses,
  type OverviewDevMate,
  type OverviewDraft,
} from "./overview.logic";

const CHEVRON = <ChevronRightIcon aria-hidden="true" className="size-4" />;
const OPENS = <ArrowUpRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />;
// As Places marks a Mate's Preview (a runtime) and its Draft pool.
const PREVIEW_MARK = <ServerIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />;
const POOL_MARK = <LayersIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />;
/** How many of a Stage's or the Production's open addresses its box lists before `n more`. */
const PLACE_ADDRESSES_SHOWN = 2;
/** The indent every row under its head keeps, past the head's mark. */
const UNDER = "min-w-0 ps-8";

/**
 * Where the project runs, seen from the Mates people work with: each Mate's work in Dev (its open
 * Drafts with where each stands and its address, what else runs on its computer, its Preview with
 * what it runs), then each Stage and the Production in the project's one order (`projectPlaces`)
 * with its state in words and its open addresses; a Stage not added and a Production not live yet
 * each offer the one action that adds it. A head opens its place in Places; cost is Places'.
 */
export function OverviewPlaces({
  addresses,
  dev,
  groupId,
  mates,
  onAddStage,
  onOpenDraft,
  onPutLive,
  places,
  putLivePrimary,
  read,
}: {
  /** The application's open Stage and Production addresses by place (`overviewAddresses`). */
  readonly addresses: Pick<ReturnType<typeof overviewAddresses>, "of">;
  /** Each Mate's work in Dev (`overviewDev`); none while the Mates are read. */
  readonly dev: ReadonlyArray<OverviewDevMate> | undefined;
  readonly groupId: string;
  /** How many Mates the project has; none while they are read. */
  readonly mates: number | undefined;
  /** Opens the Stage sheet, where the reader may add a Stage (`placesOffers`). */
  readonly onAddStage: (() => void) | undefined;
  /** Opens a Dev address in its Mate's browser (Settings holds no conversation). */
  readonly onOpenDraft: (mateProjectId: string, url: string) => void;
  readonly onPutLive: (() => void) | undefined;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly putLivePrimary: boolean;
  readonly read: "reading" | "known" | "unavailable";
}) {
  const placesLink = (
    <Link params={{ groupId }} search={{ tab: "places" }} to="/group/$groupId/settings" />
  );
  const noStage = !places.some(({ kind }) => kind === "stage");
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
          {dev === undefined || dev.length === 0 ? (
            <Row
              data-overview-place="dev"
              lead={<StopGlyph label={PLACE_WORDS.dev} stop={1} tone="own" />}
              line={
                mates === undefined
                  ? undefined
                  : mates === 0
                    ? "No Mates yet"
                    : dev === undefined
                      ? undefined
                      : overviewMateLine(0)
              }
              meta={CHEVRON}
              pressable
              render={placesLink}
              size="sm"
              title={PLACE_WORDS.dev}
            />
          ) : (
            dev.map((mate) => (
              <OverviewDevMateBlock
                key={mate.projectId}
                mate={mate}
                onOpen={onOpenDraft}
                placesLink={placesLink}
              />
            ))
          )}
          {places.map((row) => (
            <Fragment key={row.id ?? row.kind}>
              {row.kind === "production" && noStage ? (
                <OverviewNoStage onAddStage={onAddStage} />
              ) : null}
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
          {noStage && !places.some(({ kind }) => kind === "production") ? (
            <OverviewNoStage onAddStage={onAddStage} />
          ) : null}
        </>
      )}
    </Card>
  );
}

/** A Stage not added: what one gives, and the one action that adds it where the reader may. */
function OverviewNoStage({ onAddStage }: { readonly onAddStage: (() => void) | undefined }) {
  return (
    <Row
      control={
        onAddStage === undefined ? undefined : (
          <Button onClick={onAddStage} size="sm" variant="secondary">
            Add a Stage…
          </Button>
        )
      }
      controlStays
      data-overview-place="no-stage"
      lead={<StopGlyph label={PLACE_WORDS.stage} stop={3} tone="muted" />}
      line={OVERVIEW_PLACE_WORDS.noStage}
      size="sm"
      title={PLACE_WORDS.stage}
    />
  );
}

/** A place's head: its phase mark, its state in words, its release and since when. */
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
  const line = overviewPlaceWords(place);
  const door = putLive === undefined;
  const key = place.key;
  // A release names what Production runs; a Stage's commit is no word for a person.
  const release = production && !place.slot ? place.version : undefined;
  return (
    <Row
      badges={release === undefined ? undefined : <Text variant="meta">{release}</Text>}
      control={putLive}
      controlStays
      data-overview-place={place.kind}
      lead={
        <StopGlyph
          label={production ? "Live" : "Merged"}
          stop={production ? 4 : 3}
          tone={failed ? "failed" : calm ? "own" : "muted"}
        />
      }
      line={
        failed || place.tone === "warning" ? (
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
 * A Mate's work in Dev: its head (its name and how many Drafts it has open, opening Places), then
 * each open Draft with where it stands and its address, what else runs on its computer, and its
 * Preview with what it runs. Each address opens in the Mate's browser.
 */
function OverviewDevMateBlock({
  mate,
  onOpen,
  placesLink,
}: {
  readonly mate: OverviewDevMate;
  readonly onOpen: (mateProjectId: string, url: string) => void;
  readonly placesLink: ReactElement;
}) {
  const open = (address: AppAddress) => () => onOpen(mate.projectId, address.url);
  return (
    <div className="min-w-0" data-overview-mate={mate.name}>
      <Row
        badges={<Text variant="meta">{PLACE_WORDS.dev}</Text>}
        data-overview-place="dev"
        lead={<StopGlyph label={PLACE_WORDS.dev} stop={1} tone="own" />}
        line={overviewMateLine(mate.drafts.length)}
        meta={CHEVRON}
        pressable
        render={placesLink}
        size="sm"
        title={mate.name}
      />
      <div className={UNDER}>
        {mate.drafts.map((draft) => (
          <OverviewDraftRows draft={draft} key={draft.key} open={open} />
        ))}
        {mate.running.map((address) => (
          <Row
            data-overview-address="draft"
            key={address.key}
            lead={POOL_MARK}
            line={address.host}
            meta={OPENS}
            pressable
            render={<button onClick={open(address)} type="button" />}
            size="sm"
            title={overviewRuns(address) || PLACE_WORDS.draft}
          />
        ))}
        {mate.previews.map((address) => (
          <Row
            data-overview-address="preview"
            key={address.key}
            lead={PREVIEW_MARK}
            line={overviewPreviewLine(address)}
            meta={OPENS}
            pressable
            render={<button onClick={open(address)} type="button" />}
            size="sm"
            title={PLACE_WORDS.preview}
          />
        ))}
      </div>
    </div>
  );
}

/** An open Draft: its number in its stop's ink, its title, where it stands, and each address. */
function OverviewDraftRows({
  draft,
  open,
}: {
  readonly draft: OverviewDraft;
  readonly open: (address: AppAddress) => () => void;
}) {
  const [first, ...more] = draft.addresses;
  const lead = <StopGlyph label={draft.word} stop={draft.stop} tone="own" waits={draft.waits} />;
  const badge = <Text variant="meta">{`#${String(draft.number)}`}</Text>;
  return (
    <>
      {first === undefined ? (
        <Row
          badges={badge}
          data-overview-draft={draft.number}
          lead={lead}
          line={`${draft.word} · ${OVERVIEW_PLACE_WORDS.draftNotRunning}`}
          size="sm"
          title={draft.title}
        />
      ) : (
        <Row
          badges={badge}
          data-overview-address="draft"
          data-overview-draft={draft.number}
          lead={lead}
          line={`${draft.word} · ${first.host}`}
          meta={OPENS}
          pressable
          render={<button onClick={open(first)} type="button" />}
          size="sm"
          title={draft.title}
        />
      )}
      {more.map((address) => (
        <Row
          data-overview-address="draft"
          key={address.key}
          meta={OPENS}
          pressable
          render={<button onClick={open(address)} type="button" />}
          size="sm"
          title={address.host}
        />
      ))}
    </>
  );
}

/**
 * A Stage's or the Production's open addresses under its head, the first few, then `n more` to
 * the place's Addresses page. That page opens only where the reader's Zerops role reads the place's
 * project, as Places offers it (`PlaceInformation`); elsewhere every address is listed here. A
 * place with none says so, with the way to add one where that page opens.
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
  const link = opens ? more : undefined;
  if (addresses.length === 0)
    return (
      <div className={UNDER}>
        <Row
          control={
            link === undefined ? undefined : (
              <Button render={<Link {...link} />} size="xs" variant="link">
                {OVERVIEW_PLACE_WORDS.addAddress}
              </Button>
            )
          }
          controlStays
          data-overview-address="none"
          size="sm"
          title={<Text variant="meta">{OVERVIEW_PLACE_WORDS.noAddress}</Text>}
        />
      </div>
    );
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
