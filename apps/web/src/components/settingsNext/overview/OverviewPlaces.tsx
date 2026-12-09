import { Link } from "@tanstack/react-router";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  GlobeIcon,
  LayersIcon,
  ServerIcon,
} from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

import type { AppAddress } from "@t3tools/client-runtime/zerops/placeAddresses";

import { placeLocation } from "~/components/settingsNext/settingsNext.logic";
import type { SettingsPlaceRow } from "~/components/settingsNext/places/places.logic";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";

import { OverviewStandInRow } from "./Overview";
import {
  OVERVIEW_PLACE_WORDS,
  overviewAddressLine,
  overviewMateLine,
  overviewPreviewLine,
  overviewPlaceWords,
  overviewRuns,
  type overviewAddresses,
  type OverviewDevMate,
} from "./overview.logic";

const CHEVRON = <ChevronRightIcon aria-hidden="true" className="size-4" />;
// As Places marks a Mate's Preview (a runtime) and its Draft pool.
const PREVIEW_MARK = <ServerIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />;
const POOL_MARK = <LayersIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />;
/** How many of a Stage's or the Production's open addresses its box lists before `n more`. */
const PLACE_ADDRESSES_SHOWN = 2;
/** The indent a Mate's work keeps under its Mate's head, past the head's mark. */
const UNDER = "min-w-0 ps-8";
/**
 * A block's address line stands under its head's words: past the small row's inset and mark (12 +
 * 20 px) and their gap (12 px), so the host starts where the title does.
 */
const ADDRESS_LINE =
  "-mt-1.5 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 ps-11 pe-3 pb-2.5 text-line";

/**
 * Where the project runs, seen from the Mates people work with: each Mate's work in Dev (its open
 * Drafts with where each stands and its address, what else runs on its computer, its Preview with
 * what it runs), then each Stage and the Production in the project's one order (`projectPlaces`)
 * with its state in words and its open addresses; a Stage not added and a Production not live yet
 * each offer the one action that adds it. A head opens its place in Places; cost is Places'.
 */
export function OverviewPlaces({
  addresses,
  addressesRead,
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
  /** Whether the application's addresses are all read yet (`useAppAddresses`). */
  readonly addressesRead: AppAddressesRead;
  /** Each Mate's work in Dev (`overviewDev`); none while the Mates are read. */
  readonly dev: ReadonlyArray<OverviewDevMate> | undefined;
  readonly groupId: string;
  /** How many Mates the project has; none while they are read. */
  readonly mates: number | undefined;
  /** Opens the Stage sheet, where HQ offers the reader Add a Stage (`project.offers.addStage`). */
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
                read={addressesRead}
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
              <OverviewPlaceBlock
                addresses={addresses.of(row)}
                groupId={groupId}
                place={row}
                read={addressesRead}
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

/**
 * A Stage or the Production as one block: its head (its phase mark, its state in words, its release
 * and since when; its › opens it in Places) and under it its address line, the only part that opens
 * the site. A Production not live yet offers Put it live in its head and has no address line.
 */
function OverviewPlaceBlock({
  addresses,
  groupId,
  place,
  putLive,
  read,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly putLive: ReactNode;
  readonly read: AppAddressesRead;
}) {
  const production = place.kind === "production";
  const calm = place.state === "running";
  const failed = place.state === "failing";
  const words = overviewPlaceWords(place);
  const door = putLive === undefined;
  const key = place.key;
  // A release names what Production runs; a Stage's commit is no word for a person.
  const release = production && !place.slot ? place.version : undefined;
  return (
    <div className="min-w-0" data-overview-block={place.kind}>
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
              <span className="truncate">{words}</span>
            </span>
          ) : (
            words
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
      {place.slot ? null : (
        <OverviewAddressLines
          addresses={addresses}
          page={key === undefined ? undefined : placeLocation(groupId, key, "addresses")}
          projectId={place.projectId}
          read={read}
        />
      )}
    </div>
  );
}

/**
 * A Mate's work in Dev: its head (its name and how many Drafts it has open, opening Places), then
 * as blocks of the same shape each open Draft with where it stands, what else runs on its
 * computer, and its Preview with what it runs, each with its address line. A Dev address opens in
 * the Mate's browser.
 */
function OverviewDevMateBlock({
  mate,
  onOpen,
  placesLink,
  read,
}: {
  readonly mate: OverviewDevMate;
  readonly onOpen: (mateProjectId: string, url: string) => void;
  readonly placesLink: ReactElement;
  readonly read: AppAddressesRead;
}) {
  const open = (address: AppAddress) => onOpen(mate.projectId, address.url);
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
          <div className="min-w-0" data-overview-draft={draft.number} key={draft.key}>
            <Row
              badges={<Text variant="meta">{`#${String(draft.number)}`}</Text>}
              lead={
                draft.standing === undefined ? (
                  <StopGlyph label={PLACE_WORDS.draft} stop={1} tone="muted" />
                ) : (
                  <StopGlyph
                    label={draft.standing.word}
                    stop={draft.standing.stop}
                    tone={draft.standing.tone === "failed" ? "failed" : "own"}
                    waits={draft.standing.waits}
                  />
                )
              }
              line={draft.standing?.word}
              size="sm"
              title={draft.title}
            />
            <OverviewAddressLines
              addresses={draft.addresses}
              none={OVERVIEW_PLACE_WORDS.draftNotRunning}
              onOpen={open}
              // A Draft's addresses run on its Mate's computer.
              projectId={mate.projectId}
              read={read}
            />
          </div>
        ))}
        {mate.running.map((address) => (
          <div className="min-w-0" key={address.key}>
            <Row lead={POOL_MARK} size="sm" title={overviewRuns(address) || PLACE_WORDS.draft} />
            <OverviewAddressLines
              addresses={[address]}
              onOpen={open}
              projectId={mate.projectId}
              read={read}
            />
          </div>
        ))}
        {mate.previews.map((address) => (
          <div className="min-w-0" key={address.key}>
            <Row
              lead={PREVIEW_MARK}
              line={overviewPreviewLine(address)}
              size="sm"
              title={PLACE_WORDS.preview}
            />
            <OverviewAddressLines
              addresses={[address]}
              onOpen={open}
              projectId={mate.projectId}
              read={read}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A block's address line, the same for a Draft, a Preview, a Stage and the Production
 * (`overviewAddressLine`): each open address as a link (globe, host in link ink, ↗ beside it); a
 * place's first few and then `n more` to its Addresses page, which opens where the reader's Zerops
 * role reads the place's project, as Places offers it (`PlaceInformation`), else all of them; with
 * none, that it has none, with Add one to that page; nothing while absence is not known.
 */
function OverviewAddressLines({
  addresses,
  none = OVERVIEW_PLACE_WORDS.noAddress,
  onOpen,
  page,
  projectId,
  read,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly none?: string;
  /** Opens a Dev address in its Mate's browser; elsewhere an address opens in a new tab. */
  readonly onOpen?: ((address: AppAddress) => void) | undefined;
  /** A Stage's or the Production's Addresses page. */
  readonly page?: ReturnType<typeof placeLocation> | undefined;
  /** The Zerops project the addresses run in. */
  readonly projectId: string | undefined;
  readonly read: AppAddressesRead;
}) {
  const { read: readable } = useProjectCapabilities(projectId);
  const line = overviewAddressLine({ read, readable, addresses });
  const link = readable ? page : undefined;
  if (line.kind === "unknown") return null;
  if (line.kind === "none")
    return (
      <div className={ADDRESS_LINE} data-overview-address="none">
        <Text variant="meta">{none}</Text>
        {link === undefined ? null : (
          <InlineButton render={<Link {...link} />}>{OVERVIEW_PLACE_WORDS.addAddress}</InlineButton>
        )}
      </div>
    );
  const listed =
    link === undefined ? line.addresses : line.addresses.slice(0, PLACE_ADDRESSES_SHOWN);
  const rest = line.addresses.length - listed.length;
  return (
    <div className={ADDRESS_LINE}>
      {listed.map((address) => (
        <OverviewAddressLink address={address} key={address.key} onOpen={onOpen} />
      ))}
      {rest <= 0 || link === undefined ? null : (
        <Button render={<Link {...link} />} size="xs" variant="ghost-muted">
          {rest} more
        </Button>
      )}
    </div>
  );
}

/** One address as a link a person opens: a globe, its host in link ink, ↗ beside the host. */
function OverviewAddressLink({
  address,
  onOpen,
}: {
  readonly address: AppAddress;
  readonly onOpen: ((address: AppAddress) => void) | undefined;
}) {
  const words = (
    <>
      <GlobeIcon aria-hidden="true" className="me-0.5" />
      <span className="truncate">{address.host}</span>
      <ArrowUpRightIcon aria-hidden="true" />
    </>
  );
  return onOpen === undefined ? (
    <InlineButton
      className="min-w-0 max-w-full shrink"
      data-overview-address={address.place}
      render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
      title={address.url}
    >
      {words}
    </InlineButton>
  ) : (
    <InlineButton
      className="min-w-0 max-w-full shrink"
      data-overview-address={address.place}
      onClick={() => onOpen(address)}
      title={address.url}
    >
      {words}
    </InlineButton>
  );
}
