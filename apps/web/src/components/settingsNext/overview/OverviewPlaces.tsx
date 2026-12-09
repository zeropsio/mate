import { Link } from "@tanstack/react-router";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ChevronRightIcon, LayersIcon, ServerIcon } from "lucide-react";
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
import { AddressLink } from "~/components/zerops/addresses/AddressLink";
import { ChangeNumberInk, ChangeStopGlyph } from "~/components/zerops/ChangeToken";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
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
  type OverviewDraft,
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
/**
 * A block whose head opens its place lights as one, head and address line alike: the head's own
 * ground stays clear and the block's lights while the head is under the pointer or focused.
 */
const BLOCK =
  "min-w-0 rounded-control transition-colors duration-150 ease-out-strong has-[[data-block-head]:hover]:bg-item-hover has-[[data-block-head]:focus-visible]:bg-item-hover motion-reduce:transition-none";
const HEAD_CLEAR = "not-aria-disabled:[:hover,[data-highlighted]]:bg-transparent";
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
  readonly onPutLive: (() => void) | undefined;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly putLivePrimary: boolean;
  readonly read: "reading" | "known" | "unavailable";
}) {
  const placesLink = (
    <Link params={{ groupId }} search={{ tab: "places" }} to="/group/$groupId/settings" />
  );
  const noStage = !places.some(({ kind }) => kind === "stage");
  // A project with one Mate opens its Stage and Production beside that Mate's conversation, as its
  // Drafts open; with several, no one Mate is theirs and they open in the Mate browser over the app.
  const soleMate = dev?.length === 1 ? dev[0]?.projectId : undefined;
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
                groupId={groupId}
                mate={mate}
                read={addressesRead}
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
                mateProjectId={soleMate}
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
  mateProjectId,
  place,
  putLive,
  read,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly putLive: ReactNode;
  /** The Mate beside whose conversation its addresses open, where the project has one. */
  readonly mateProjectId: string | undefined;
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
    <div className={BLOCK} data-overview-block={place.kind}>
      <Row
        badges={release === undefined ? undefined : <Text variant="meta">{release}</Text>}
        className={door ? HEAD_CLEAR : undefined}
        control={putLive}
        data-block-head={door ? "" : undefined}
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
          groupId={groupId}
          mateProjectId={mateProjectId}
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
 * computer, and its Preview with what it runs, each with its address line. A Dev address opens
 * beside its Mate's conversation.
 */
function OverviewDevMateBlock({
  groupId,
  mate,
  placesLink,
  read,
}: {
  readonly groupId: string;
  readonly mate: OverviewDevMate;
  readonly placesLink: ReactElement;
  readonly read: AppAddressesRead;
}) {
  const own = { groupId, mateProjectId: mate.projectId };
  return (
    <div className={BLOCK} data-overview-mate={mate.name}>
      <Row
        badges={<Text variant="meta">{PLACE_WORDS.dev}</Text>}
        className={HEAD_CLEAR}
        data-block-head=""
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
          <OverviewDraftBlock draft={draft} key={draft.key} own={own} read={read} />
        ))}
        {mate.running.map((address) => (
          <div className="min-w-0" key={address.key}>
            <Row lead={POOL_MARK} size="sm" title={overviewRuns(address) || PLACE_WORDS.draft} />
            <OverviewAddressLines
              addresses={[address]}
              {...own}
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
              {...own}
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
 * An open Draft as one block: its stop's glyph and `#N` as its change's token wears them in the
 * reply, the card and the side panel (`useChangeTokenFace`), its title, where its work card stands
 * it in words, and its address line.
 */
function OverviewDraftBlock({
  draft,
  own,
  read,
}: {
  readonly draft: OverviewDraft;
  readonly own: { readonly groupId: string; readonly mateProjectId: string };
  readonly read: AppAddressesRead;
}) {
  const face = useChangeTokenFace(own.groupId, { repo: draft.repo, number: draft.number });
  return (
    <div className="min-w-0" data-overview-draft={draft.number}>
      <Row
        badges={<ChangeNumberInk face={face} />}
        lead={<ChangeStopGlyph face={face} waits={draft.standing?.waits === true} />}
        line={draft.standing?.word}
        size="sm"
        title={draft.title}
      />
      <OverviewAddressLines
        addresses={draft.addresses}
        none={OVERVIEW_PLACE_WORDS.draftNotRunning}
        {...own}
        // A Draft's addresses run on its Mate's computer.
        projectId={own.mateProjectId}
        read={read}
      />
    </div>
  );
}

/**
 * A block's address line, the same for a Draft, a Preview, a Stage and the Production
 * (`overviewAddressLine`): each open address as the one address element (`AddressLink`); a place's
 * first few and then `n more` to its Addresses page, which opens where the reader's Zerops role
 * reads the place's project, as Places offers it (`PlaceInformation`), else all of them; with none,
 * that it has none, with Add one to that page; nothing while absence is not known.
 */
function OverviewAddressLines({
  addresses,
  groupId,
  mateProjectId,
  none = OVERVIEW_PLACE_WORDS.noAddress,
  page,
  projectId,
  read,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly groupId: string;
  /** The Mate beside whose conversation the addresses open (`useOpenAddressBeside`). */
  readonly mateProjectId?: string | undefined;
  readonly none?: string;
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
        <AddressLink
          address={{ url: address.url, groupId, mateProjectId }}
          data-overview-address={address.place}
          host={address.host}
          key={address.key}
        />
      ))}
      {rest <= 0 || link === undefined ? null : (
        <Button render={<Link {...link} />} size="xs" variant="ghost-muted">
          {rest} more
        </Button>
      )}
    </div>
  );
}
