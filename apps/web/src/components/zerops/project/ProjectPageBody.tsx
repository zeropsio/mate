import { Link } from "@tanstack/react-router";
import type { PlaceTotals } from "@t3tools/client-runtime/data";
import type { Answers } from "@t3tools/client-runtime/zerops/appAddresses";
import { NOTHING_DEPLOYED } from "@t3tools/client-runtime/zerops/flow";
import { NO_ADDRESS } from "@t3tools/client-runtime/zerops/mateParts";
import { PHASE_WORDS, PLACE_WORDS, STOPPED_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

import { mateSettingsLocation } from "~/components/settingsNext/mates/mates.logic";
import { OverviewStandInRow } from "~/components/settingsNext/overview/Overview";
import type { mateCardAddresses } from "~/components/settingsNext/overview/overview.logic";
import {
  placeBands,
  placeFirstAddresses,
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
  dev,
  groupId,
  onPutLive,
  places,
  putLivePrimary,
  read,
  spend,
}: {
  /** What runs in Dev (`overviewDevLine`); none while the Mates are read. */
  readonly dev: string | undefined;
  readonly groupId: string;
  readonly onPutLive: (() => void) | undefined;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly putLivePrimary: boolean;
  readonly read: "reading" | "known" | "unavailable";
  /** What each place cost over the last 30 days (`placeTotals`); none where it is not known. */
  readonly spend: PlaceTotals | undefined;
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
        // In the order work moves through them, as Places draws its bands (`placeBands`).
        placeBands(places, false).map((band) =>
          band.kind === "dev" ? (
            <OverviewDevRow groupId={groupId} key="dev" line={dev} usd={spend?.devUsd} />
          ) : band.kind === "place" ? (
            <Fragment key={band.row.id ?? band.row.kind}>
              <OverviewPlaceRow
                groupId={groupId}
                place={band.row}
                putLive={
                  band.row.slot && onPutLive !== undefined ? (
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
              {band.row.slot || band.row.projectId === undefined ? null : (
                <OverviewPlaceDoors
                  groupId={groupId}
                  place={band.row}
                  projectId={band.row.projectId}
                  usd={spend?.byProject[band.row.projectId]}
                />
              )}
            </Fragment>
          ) : null,
        )
      )}
    </Card>
  );
}

/** What a place cost over the last 30 days, at the head of its line under its row. */
function placeSpendLine(usd: number | undefined) {
  return usd === undefined ? undefined : `${formatUsd(usd)} last 30 days`;
}

/**
 * The Overview's Dev row: what runs there and what it cost, opening Places, whose first band is
 * Dev.
 */
function OverviewDevRow({
  groupId,
  line,
  usd,
}: {
  readonly groupId: string;
  readonly line: string | undefined;
  readonly usd: number | undefined;
}) {
  const spent = placeSpendLine(usd);
  return (
    <>
      <Row
        data-overview-place="dev"
        lead={<StopGlyph label={PHASE_WORDS.draft} stop={1} tone="own" />}
        line={line}
        meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
        pressable
        render={
          <Link params={{ groupId }} search={{ tab: "places" }} to="/group/$groupId/settings" />
        }
        size="sm"
        title={PLACE_WORDS.dev}
      />
      {spent === undefined ? null : (
        <div className="min-w-0 ps-8">
          <Text
            className="block px-3 py-1.5"
            data-overview-place-spend=""
            truncate
            render={<p />}
            variant="meta"
          >
            {spent}
          </Text>
        </div>
      )}
    </>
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
  usd,
}: {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly projectId: string;
  readonly usd: number | undefined;
}) {
  const { read: opens } = useProjectCapabilities(projectId);
  const { shown, more, offerDomain } = placeFirstAddresses(
    place,
    usePlaceAddresses(opens ? projectId : undefined),
    opens,
  );
  const resources = usePlaceResources(opens ? projectId : undefined);
  // A Zerops place's key in the URL is its project (`placeKey`).
  const page = { groupId, place: projectId } as const;
  const totals = [
    placeSpendLine(usd),
    resources?.kind === "known" ? resourceLine(resources.total) : undefined,
  ].filter((part) => part !== undefined);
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
      {totals.length === 0 ? null : (
        <Text
          className="block px-3 py-1.5"
          data-overview-place-resources=""
          truncate
          render={<p />}
          variant="meta"
        >
          {totals.join(" · ")}
        </Text>
      )}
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
  addresses,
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
  /** A Mate card's address lines, by its Zerops project. */
  readonly addresses?: ((projectId: string) => ReactNode) | undefined;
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
            addresses: addresses?.(mate.mate.projectId),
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
 * A Mate card's door on the Overview (Settings r5 §3): its Vault page where it opens to the
 * reader; its sites are its address lines (`MateCardAddressLines`).
 */
export function overviewMateDoors({
  groupId,
  mate,
  vault,
}: {
  readonly groupId: string;
  readonly mate: string;
  readonly vault: boolean;
}): ReactNode {
  if (!vault) return undefined;
  return (
    <InlineButton render={<MatePageLink groupId={groupId} mate={mate} sub="vault" />}>
      Vault
    </InlineButton>
  );
}

/**
 * What an address line says of its site. A serving site runs: Live is the ladder's word for
 * Production (`STOP_WORDS`), never a Draft's or a Preview's.
 */
const ANSWER_WORDS: Record<Answers, string | undefined> = {
  serves: "Running",
  pending: "Not answering yet",
  empty: NOTHING_DEPLOYED,
  stopped: STOPPED_WORD,
  unknown: undefined,
};

/**
 * A Mate card's addresses on the Overview (`mateCardAddresses`), one line each as Production's
 * under its row: each open Draft, else that none is open; each Preview, else that none is yet.
 * A line opens its site only while it answers. Nothing while the Mate's routes or Drafts are unread.
 */
export function overviewMateAddresses(lines: ReturnType<typeof mateCardAddresses>): ReactNode {
  return lines === undefined ? undefined : <MateCardAddressLines lines={lines} />;
}

function MateCardAddressLines({
  lines,
}: {
  readonly lines: NonNullable<ReturnType<typeof mateCardAddresses>>;
}) {
  const { drafts, previews } = lines;
  return (
    <>
      {drafts.length === 0 ? (
        <AddressLine label={PLACE_WORDS.draft} words="No draft open" />
      ) : (
        drafts.map(({ repo, repoShown, number, host, href }) => (
          <AddressLine
            host={host}
            href={href}
            key={`draft:${repo}#${number}`}
            label={
              repoShown === undefined
                ? `${PLACE_WORDS.draft} #${number}`
                : `${PLACE_WORDS.draft} #${number} · ${repoShown}`
            }
            words={
              host === undefined
                ? NO_ADDRESS
                : href === undefined
                  ? "Not answering"
                  : ANSWER_WORDS.serves
            }
          />
        ))
      )}
      {previews.length === 0 ? (
        <AddressLine label={PLACE_WORDS.preview} words={`No ${PLACE_WORDS.preview} yet`} />
      ) : (
        previews.map(({ part, host, href, answers }) => (
          <AddressLine
            host={host}
            href={href}
            key={`preview:${part ?? host ?? ""}`}
            label={part === undefined ? PLACE_WORDS.preview : `${PLACE_WORDS.preview} · ${part}`}
            words={answers === undefined ? NO_ADDRESS : ANSWER_WORDS[answers]}
          />
        ))
      )}
    </>
  );
}

function AddressLine({
  label,
  host,
  href,
  words,
}: {
  readonly label: string;
  readonly host?: string | undefined;
  readonly href?: string | undefined;
  readonly words: string | undefined;
}) {
  const row = {
    "data-mate-card-address": label,
    meta: words,
    size: "xs",
    title: (
      <>
        <Text variant="meta">{label}</Text>
        {host === undefined ? null : <> {host}</>}
      </>
    ),
  } as const;
  return href === undefined ? <Row {...row} /> : <Row {...row} externalHref={href} />;
}
