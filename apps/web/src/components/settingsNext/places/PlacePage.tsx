import { oneOrMany } from "@t3tools/shared/listWords";
import {
  placeSpend,
  productionContainers,
  type PlaceRowRead,
  type PlaceRowsRead,
  type PlaceSpendRead,
  type PlaceAddresses,
} from "@t3tools/client-runtime/data/projections/place";
import { CHANGE_SITES_WORDS } from "@t3tools/client-runtime/zerops/changeSites";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { Atom } from "effect/reactivity";
import { Navigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useState, type ReactElement, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { CopyButton } from "~/components/ui/copy-button";
import { EmptyState } from "~/components/ui/empty";
import { CodeBlock } from "~/components/ui/code-block";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { StatePill, StatusMark } from "~/components/ui/status-mark";
import { Text } from "~/components/ui/text";
import { Version } from "~/components/ui/version";
import { AddressLink } from "~/components/zerops/addresses/AddressLink";
import { DnsRecords } from "~/components/zerops/addresses/DnsRecords";
import { PartMark } from "~/components/zerops/addresses/PartMark";
import { useProjectVault } from "~/zerops/useProjectVault";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { usePlaceResources } from "~/zerops/usePlaceResources";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useStageRecord } from "~/zerops/useStageSettings";
import { StageBuildSettings } from "~/components/zerops/stage/StageBuildSettings";
import { StageRemoval } from "~/components/zerops/stage/StageRemoval";
import { ProductionPageRemoval } from "~/components/zerops/ProductionRemoval";

import { PlacePageLink } from "../SettingsSubPage";
import { PlatformLink } from "~/components/zerops/primitives/PlatformLink";
import { vaultCount } from "../values/values.logic";
import { PlaceServiceList } from "./PlaceServiceList";
import {
  bandServiceRows,
  placeParts,
  placeRowOf,
  withContainersWhy,
  withTierStops,
  type BandServiceRow,
  type PlacePart,
} from "./places.logic";
import { PlaceWork, type PlaceWorkParts } from "./PlaceWork";
import { StageValues } from "./StageValues";
import { TierStopDelete } from "./TierStopDelete";
import { PlaceFooterLine } from "./PlacesView";
import { PlaceLine } from "~/components/zerops/system/PlaceLine";
import { useStagesBeingRemoved } from "~/components/zerops/system/useStagesBeingRemoved";
import type { OpeningPlace } from "@t3tools/client-runtime/zerops";
import type { StageLacks } from "@t3tools/client-runtime/zerops/stageLacks";

const READING_SPEND = Atom.make<PlaceSpendRead>({ kind: "reading" });
const NO_CONTAINERS = Atom.make(undefined);

/**
 * A place's own page (`?tab=places&place=<key>`): its head with its menu, why it failed and the
 * verb that fixes it, what runs and what goes next, its releases or deploys, its addresses,
 * services and Vault. It reads `placeRows`, `placePage`, `placeServices`, `placeSpend`, `vault`
 * and, on a Zerops place, its work (`PlaceWork`). A key that names the place's HQ environment
 * (every link that knows only that) opens the page at its own key.
 */
export function PlacePage({
  groupId,
  place,
  rows,
  when,
}: {
  readonly groupId: string;
  /** The place's key in the URL (`placeAnswers`), or its HQ environment's id. */
  readonly place: string;
  readonly rows: PlaceRowsRead;
  readonly when: (at: string | undefined) => string | undefined;
}) {
  const { row, page } = placeRowOf(rows.rows, place);
  // A place this page saw being removed and now gone leads back to its project's places, where
  // its row went: never "This place is not here" after its own removal (walk of 12-20).
  const removing = useStagesBeingRemoved(groupId);
  const [removed, setRemoved] = useState(false);
  if (!removed && place in removing) setRemoved(true);
  if (row === undefined && removed)
    return (
      <Navigate
        params={{ groupId }}
        replace
        search={{ tab: "places" }}
        to="/group/$groupId/settings"
      />
    );
  if (page !== undefined && page !== place)
    return (
      <Navigate
        params={{ groupId }}
        replace
        search={{ tab: "places", place: page }}
        to="/group/$groupId/settings"
      />
    );
  // A Zerops place's key is its project; a Git Stage's is HQ's, which reads no project.
  const projectId = row !== undefined && row.git === undefined ? place : undefined;
  const read = row !== undefined ? "known" : rows.read;
  return projectId === undefined ? (
    <PlaceFacts
      groupId={groupId}
      place={place}
      projectId={undefined}
      read={read}
      row={row}
      when={when}
    />
  ) : (
    <PlaceWork groupId={groupId} key={projectId} projectId={projectId}>
      {(work) => (
        <PlaceFacts
          groupId={groupId}
          place={place}
          projectId={projectId}
          read={read}
          row={row}
          when={when}
          work={work}
        />
      )}
    </PlaceWork>
  );
}

/** The place's facts, each read where the reader's role reads its project. */
function PlaceFacts({
  groupId,
  place,
  projectId,
  read,
  row,
  when,
  work,
}: {
  readonly groupId: string;
  /** The page's key (`PlacePage`). */
  readonly place: string;
  readonly projectId: string | undefined;
  readonly read: "reading" | "known";
  readonly row: PlaceRowRead | undefined;
  readonly when: (at: string | undefined) => string | undefined;
  readonly work?: PlaceWorkParts | undefined;
}) {
  const { opens, resources, spend, vault } = usePlaceFacts(projectId);
  const addresses = usePlaceAddresses(projectId);
  // A Zerops Stage's own source and rule, as HQ carries them on its environment.
  const stage = useStageRecord(groupId, row?.kind === "stage" ? projectId : undefined);
  const orgId = useAccountOrgId();
  const containers = useProjection(
    productionContainers,
    row?.kind === "production" && orgId !== null && projectId !== undefined
      ? { orgId, appId: groupId, projectId }
      : null,
    NO_CONTAINERS,
  );
  return (
    <TierStopDelete projectId={projectId}>
      {(actionOf) => (
        <PlacePageView
          addresses={projectId === undefined ? undefined : addresses}
          building={
            stage === undefined || row === undefined ? undefined : (
              <StageBuildSettings appId={groupId} name={row.name} stage={stage} />
            )
          }
          addressesLink={
            opens && projectId !== undefined ? (
              <PlacePageLink
                groupId={groupId}
                intent="add-domain"
                place={projectId}
                sub="addresses"
              />
            ) : undefined
          }
          groupId={groupId}
          removal={
            row?.kind === "stage" && projectId !== undefined ? (
              <StageRemoval appId={groupId} name={row.name} projectId={projectId} />
            ) : row?.kind === "production" ? (
              <ProductionPageRemoval appId={groupId} place={place} />
            ) : undefined
          }
          onReadAddressesAgain={projectId === undefined ? undefined : addresses.again}
          platformHref={projectId === undefined ? undefined : zeropsProjectUrl(projectId)}
          read={read}
          row={row}
          services={
            resources === undefined
              ? undefined
              : {
                  rows: withTierStops(
                    withContainersWhy(bandServiceRows(resources, spend), containers),
                    work?.tierStops ?? [],
                  ),
                  cents: spend.kind === "read" ? spend.totalCents : undefined,
                  actionOf,
                }
          }
          values={
            row?.lacks === undefined || projectId === undefined ? undefined : (
              <StageValues lacks={row.lacks} name={row.name} projectId={projectId} />
            )
          }
          vault={
            vault !== undefined && projectId !== undefined
              ? {
                  line: vault.words,
                  empty: vault.values === 0,
                  link: <PlacePageLink groupId={groupId} place={projectId} sub="vault" />,
                }
              : undefined
          }
          when={when}
          work={work}
        />
      )}
    </TierStopDelete>
  );
}

/**
 * What a Stage's or Production's project holds, where the reader's role reads it: its services and
 * their use (`placeServices`), what it cost (`placeSpend`) and its Vault's count (`vault`). Its
 * page and its card on Places read it.
 */
export function usePlaceFacts(projectId: string | undefined) {
  const orgId = useAccountOrgId();
  const { read: opens } = useProjectCapabilities(projectId);
  const resources = usePlaceResources(opens ? projectId : undefined);
  const spend = useProjection(
    placeSpend,
    opens && orgId !== null && projectId !== undefined ? { orgId, projectId } : null,
    READING_SPEND,
  );
  const vault = useProjectVault(opens && projectId !== undefined ? projectId : null);
  return {
    opens,
    resources,
    spend,
    vault: opens ? vaultCount(vault) : undefined,
  };
}

/** A place's page over its answers: pure, so the design flows draw it with fixtures. */
export function PlacePageView({
  groupId,
  read,
  row,
  platformHref,
  addresses,
  addressesLink,
  onReadAddressesAgain,
  services,
  vault,
  when,
  work,
  building,
  values,
  removal,
}: {
  readonly groupId: string;
  readonly read: "reading" | "known";
  /** The values a Stage misses, filled in here (`StageValues`): first on its page. */
  readonly values?: ReactNode;
  /** A Stage's *How it builds* (`StageBuildSettings`): its source and rule. */
  readonly building?: ReactNode;
  /** A Stage's *Remove* row and its delete dialog (`StageRemoval`), last on its page. */
  readonly removal?: ReactNode;
  readonly row: PlaceRowRead | undefined;
  /** Its project on Zerops; none on a Git Stage or a place outside Mate. */
  readonly platformHref: string | undefined;
  readonly addresses: PlaceAddresses | undefined;
  /** Opens the Addresses sub-page, where the reader's role reads the project. */
  readonly addressesLink: ReactElement | undefined;
  /** Reads its addresses again, after a read that failed. */
  readonly onReadAddressesAgain?: (() => void) | undefined;
  readonly services:
    | {
        readonly rows: ReadonlyArray<BandServiceRow>;
        readonly cents: number | undefined;
        /** A row's own press: *Delete* on a service HQ stopped (`TierStopDelete`). */
        readonly actionOf?: ((row: BandServiceRow) => ReactElement | undefined) | undefined;
      }
    | undefined;
  readonly vault:
    | { readonly line: string; readonly empty: boolean; readonly link: ReactElement }
    | undefined;
  readonly when: (at: string | undefined) => string | undefined;
  /** What a Zerops place does (`usePlaceWork`); none on a Git Stage, or while its flow is read. */
  readonly work?: PlaceWorkParts | undefined;
}) {
  if (row === undefined)
    return read === "reading" ? (
      <Loading count={3} label="Reading this place" shape="rows" />
    ) : (
      <Text render={<p />} variant="description">
        This place is not here: it was deleted, or your Zerops role does not read it.
      </Text>
    );
  // Production's live release is said once, by its row in Releases; another place says what
  // runs and since when, in short parts each kept whole, so a wrapped line opens on a part.
  const production = row.kind === "production";
  // Under way, its line at its head says where it stands: no version, nor why it stands so. One
  // that waits for a value says no time, which would read as how long it has waited.
  const line =
    production || work?.run !== undefined || row.lacks !== undefined
      ? []
      : [
          row.version === undefined ? undefined : <Version key="version">{row.version}</Version>,
          when(row.when),
        ].filter((part) => part !== undefined);
  // Why it stands where it does: a sentence, on its own line.
  const about = production || work?.run !== undefined ? undefined : (row.why ?? row.git?.line);
  return (
    <div className="@container/places grid min-w-0 gap-8" data-place-page={row.kind}>
      <header className="grid min-w-0 gap-1" data-place-head="">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <Text className="min-w-0" render={<h2 />} truncate variant="title">
            {row.name}
          </Text>
          {work?.run !== undefined ? (
            // Under way, its head says its row's line (n of N, its meter, its clock), never
            // Zerops's own state of the project.
            <PlaceLine density="header" groupId={groupId} line={work.run} />
          ) : row.state === undefined ? null : (
            <StatePill state={row.state} />
          )}
          {platformHref === undefined ? null : (
            <span className="ms-auto flex shrink-0 items-center">
              <PlatformLink href={platformHref} />
            </span>
          )}
        </div>
        {line.length === 0 ? null : (
          // Every part leads with its dot and the parts start a dot's width left of the clipping
          // box, so the dot of whatever opens a line, wrapped or first, is cut off.
          <Text className="min-w-0 overflow-hidden" variant="meta">
            <span className="-ms-4 flex min-w-0 flex-wrap">
              {line.map((part, at) => (
                <span className="whitespace-nowrap" key={at}>
                  <span aria-hidden="true" className="inline-block w-4 text-center">
                    ·
                  </span>
                  {part}
                </span>
              ))}
            </span>
          </Text>
        )}
        {about === undefined ? null : (
          <Text className="min-w-0" variant="meta">
            {about}
          </Text>
        )}
      </header>

      {/*
        Its head stands 32 px over what follows; the sections stand 48 px apart, the page's rhythm
        (`PageBody`), and one that holds nothing takes no room.
      */}
      <div className="grid min-w-0 gap-12 *:empty:hidden">
        {values}

        {work?.verdict ??
          (row.cause === undefined ? null : (
            <Failure
              cause={row.cause}
              details={row.raw === undefined ? undefined : <CodeBlock wrap>{row.raw}</CodeBlock>}
              size="inline"
            />
          ))}

        {/* What needs the person first, then how the place got here, then what it is made of. */}
        {work?.next}
        {work?.history}

        {building}

        {addresses === undefined ? null : (
          <PlaceAddressesSection
            addresses={addresses}
            groupId={groupId}
            lacks={row.lacks}
            onReadAgain={onReadAddressesAgain}
            // Under way, a place takes no domain and its addresses come and go with it: no
            // Add a domain, and no "Couldn't read its addresses" while Zerops removes them (#1340).
            open={work?.run === undefined ? addressesLink : undefined}
            underWay={work?.run !== undefined}
            place={row.kind}
            turnOn={work?.turnOn}
            when={when}
          />
        )}

        {services === undefined ? null : (
          <Section count={services.rows.length} title="Services">
            <Card size="rows">
              <PlaceServiceList
                actionOf={services.actionOf}
                rows={services.rows}
                totalCents={services.cents}
              />
            </Card>
            {work?.services}
          </Section>
        )}

        {vault === undefined ? null : (
          <Section open={vault.link} title="Vault">
            <Card size="rows">
              {vault.empty ? (
                <EmptyState size="row">No values yet.</EmptyState>
              ) : (
                <Row size="sm" title={vault.line} />
              )}
            </Card>
          </Section>
        )}

        {removal}
      </div>
    </div>
  );
}

export const PLACE_ADDRESSES_WORDS = {
  title: CHANGE_SITES_WORDS.addressesHome,
  add: "Add a domain",
} as const;

/**
 * Every address of the place, by the part it reaches (`placeParts`): a part once, with its mark and
 * every address it answers at under one another. Its one door, *Add a domain*, opens the place's
 * Addresses page; the tiles' *N more* lead here.
 */
function PlaceAddressesSection({
  addresses,
  groupId,
  place,
  lacks,
  open,
  turnOn,
  onReadAgain,
  underWay,
  when,
}: {
  readonly addresses: PlaceAddresses;
  /** The values it misses: a service that reads one is not marked running. */
  readonly lacks: StageLacks | undefined;
  /** Being created or removed (`placeUnderWay`): a failed read of its addresses is not said. */
  readonly underWay: boolean;
  readonly groupId: string;
  /** Where its addresses open: Production only in a new tab (`framedPlace`). */
  readonly place: OpeningPlace;
  readonly open: ReactElement | undefined;
  /** The press that turns on the Zerops address of a part that has none (`PlaceWorkParts`). */
  readonly turnOn: ((serviceId: string) => ReactNode) | undefined;
  /** Reads its addresses again, after a read that failed. */
  readonly onReadAgain: (() => void) | undefined;
  readonly when: (at: string | undefined) => string | undefined;
}) {
  const parts = placeParts(addresses, lacks);
  const failed = addresses.state === "failed" && !underWay;
  return (
    <Section
      action={
        open === undefined ? undefined : (
          <Button render={open} size="xs" variant="ghost-muted">
            <PlusIcon aria-hidden="true" />
            {PLACE_ADDRESSES_WORDS.add}
          </Button>
        )
      }
      count={parts.reduce((count, { lines }) => count + lines.length, 0)}
      title={PLACE_ADDRESSES_WORDS.title}
    >
      <Card size="rows">
        {parts.length > 0 ? (
          <List>
            {parts.map((part) => (
              <PlacePartRow
                groupId={groupId}
                key={part.serviceId}
                part={part}
                place={place}
                press={part.off ? turnOn?.(part.serviceId) : undefined}
                when={when}
              />
            ))}
          </List>
        ) : addresses.state === "reading" ? (
          <Loading count={1} label="Reading addresses" shape="rows" />
        ) : failed ? null : (
          <Row size="sm" title={CHANGE_SITES_WORDS.noAddress} />
        )}
        {failed ? (
          <div className="flex min-w-0 px-3.5 py-2.5">
            <Failure
              action={
                onReadAgain === undefined ? undefined : (
                  <Button onClick={onReadAgain} size="sm" variant="secondary">
                    Again
                  </Button>
                )
              }
              cause="Couldn't read its addresses"
              size="line"
            />
          </div>
        ) : null}
      </Card>
    </Section>
  );
}

/**
 * One part of the place and where it answers: its mark and name as its tile draws them, with a
 * word only where it does not simply run, then each of its addresses on a line of its own, which
 * opens as every address does, at the body's size, and copies its host; an address says its own
 * state only while it does not answer yet, in the size and ink of a part's word, and a domain waiting for its records lists them with when the platform last
 * looked. A part with no address says so in the addresses' place, with the press that gives it
 * one. Wide, the names stand in one column and the addresses in the next, so eight parts and a
 * part with six domains read down two edges; narrow, a part's addresses stand under its name.
 */
function PlacePartRow({
  part,
  groupId,
  place,
  press,
  when,
}: {
  readonly part: PlacePart;
  readonly groupId: string;
  readonly place: OpeningPlace;
  /** *Turn on Zerops address*, for a part that has none and may get one here. */
  readonly press: ReactNode;
  readonly when: (at: string | undefined) => string | undefined;
}) {
  return (
    <div
      className="grid min-w-0 gap-x-4 gap-y-1 px-3.5 py-2.5 @2xl/places:grid-cols-[14rem_minmax(0,1fr)]"
      data-mark={part.mark}
      data-place-part={part.name}
    >
      <div className="flex min-h-7 min-w-0 items-center gap-2">
        <PartMark mark={part.mark} />
        <Text className="block min-w-0" truncate variant="heading">
          {part.name}
        </Text>
        {part.words === undefined ? null : (
          <Text className="shrink-0 whitespace-nowrap" variant="meta">
            {part.words}
          </Text>
        )}
      </div>
      <div className="grid min-w-0 gap-y-1 ps-5 @2xl/places:ps-0">
        {part.off ? (
          <div className="flex min-h-7 min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <Text className="min-w-0 flex-1" variant="meta">
              {CHANGE_SITES_WORDS.noAddress}
            </Text>
            {press}
          </div>
        ) : (
          part.lines.map((line) => (
            <div className="grid min-w-0" data-place-address={line.host} key={line.url}>
              <div className="flex min-h-7 min-w-0 items-center gap-2">
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                  <Text className="flex min-w-0" variant="description">
                    {line.open ? (
                      <AddressLink
                        address={{ url: line.url, place, groupId, mateProjectId: undefined }}
                        host={line.host}
                      />
                    ) : (
                      // Not answering yet (pointed elsewhere, waiting for its records, its service
                      // stopped): named, never offered as a link that opens nothing of the place's.
                      <RealName className="min-w-0 [overflow-wrap:anywhere]">{line.host}</RealName>
                    )}
                  </Text>
                  {line.standing === undefined ? null : (
                    <Text className="flex min-w-0" variant="meta">
                      <StatusMark state={line.standing} />
                    </Text>
                  )}
                </span>
                <CopyButton label={line.host} size="icon-xs" value={line.host} />
              </div>
              {line.waiting === undefined ? null : (
                <div className="grid min-w-0 gap-2 pt-1 pb-2" data-place-dns="">
                  <DnsRecords {...line.waiting.dns} />
                  <Text render={<p />} variant="meta">
                    {line.waiting.checkedAt === undefined
                      ? "Not checked yet."
                      : line.waiting.face === "elsewhere"
                        ? // Its Domains row's word: found, at an address that is none of Production's.
                          `Checked ${when(line.waiting.checkedAt) ?? ""}: it points elsewhere. Zerops adds free HTTPS once it points here.`
                        : `Checked ${when(line.waiting.checkedAt) ?? ""}: not found yet. Zerops adds free HTTPS once it is.`}
                  </Text>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** The Vault as a place card's footer names it: one fact, "No Vault values" or "4 Vault values". */
function vaultFooterWords({
  words,
  values,
}: {
  readonly words: string;
  readonly values: number | undefined;
}): string {
  if (values === undefined) return `Vault · ${words}`;
  return values === 0
    ? "No Vault values"
    : `${values} Vault ${oneOrMany(values, "value", "values")}`;
}

/** A Stage's or Production's card footer on Places: its services, Vault and cost. */
export function PlaceProjectFooter({ projectId }: { readonly projectId: string }) {
  const { resources, spend, vault } = usePlaceFacts(projectId);
  const count = resources?.services.length;
  return (
    <PlaceFooterLine
      reading={count === undefined}
      footer={{
        facts: [
          ...(count === undefined ? [] : [`${count} ${oneOrMany(count, "service", "services")}`]),
          ...(vault === undefined ? [] : [vaultFooterWords(vault)]),
        ],
        cents: spend.kind === "read" ? spend.totalCents : undefined,
      }}
    />
  );
}
