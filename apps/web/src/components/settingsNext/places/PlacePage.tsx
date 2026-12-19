import { oneOrMany } from "@t3tools/shared/listWords";
import {
  placeSpend,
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
import type { ReactElement, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { CopyButton } from "~/components/ui/copy-button";
import { EmptyState } from "~/components/ui/empty";
import { CodeBlock } from "~/components/ui/code-block";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { StatePill } from "~/components/ui/status-mark";
import { Text } from "~/components/ui/text";
import { Version } from "~/components/ui/version";
import { AddressLink } from "~/components/zerops/addresses/AddressLink";
import { DnsRecords } from "~/components/zerops/addresses/DnsRecords";
import { domainFaceWords } from "~/components/zerops/addresses/addresses.logic";
import { useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { usePlaceResources } from "~/zerops/usePlaceResources";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useStageRecord } from "~/zerops/useStageSettings";
import { StageBuildSettings } from "~/components/zerops/stage/StageBuildSettings";

import { PlacePageLink } from "../SettingsSubPage";
import { PlatformLink } from "~/components/zerops/primitives/PlatformLink";
import { vaultCount } from "../values/values.logic";
import { PlaceServiceList } from "./PlaceServiceList";
import { bandServiceRows, placeRowOf, withTierStops, type BandServiceRow } from "./places.logic";
import { PlaceWork, type PlaceWorkParts } from "./PlaceWork";
import type { PlaceRouteLine } from "./PlaceServiceWork";
import { TierStopDelete } from "./TierStopDelete";
import { PlaceFooterLine } from "./PlacesView";
import type { OpeningPlace } from "@t3tools/client-runtime/zerops";

const READING_SPEND = Atom.make<PlaceSpendRead>({ kind: "reading" });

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
    <PlaceFacts groupId={groupId} projectId={undefined} read={read} row={row} when={when} />
  ) : (
    <PlaceWork groupId={groupId} key={projectId} projectId={projectId}>
      {(work) => (
        <PlaceFacts
          groupId={groupId}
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
  projectId,
  read,
  row,
  when,
  work,
}: {
  readonly groupId: string;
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
  const deleteOf = ({ serviceId, name, tierStop }: BandServiceRow) =>
    projectId !== undefined && tierStop?.deletable === true ? (
      <TierStopDelete name={name} projectId={projectId} serviceId={serviceId} />
    ) : undefined;
  return (
    <PlacePageView
      addresses={projectId === undefined ? undefined : addresses}
      building={
        stage === undefined || row === undefined ? undefined : (
          <StageBuildSettings appId={groupId} name={row.name} stage={stage} />
        )
      }
      addressesLink={
        opens && projectId !== undefined ? (
          <PlacePageLink groupId={groupId} place={projectId} sub="addresses" />
        ) : undefined
      }
      groupId={groupId}
      platformHref={projectId === undefined ? undefined : zeropsProjectUrl(projectId)}
      read={read}
      row={row}
      services={
        resources === undefined
          ? undefined
          : {
              rows: withTierStops(bandServiceRows(resources, spend), work?.tierStops ?? []),
              cents: spend.kind === "read" ? spend.totalCents : undefined,
              actionOf: deleteOf,
            }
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
  services,
  vault,
  when,
  work,
  building,
}: {
  readonly groupId: string;
  readonly read: "reading" | "known";
  /** A Stage's *How it builds* (`StageBuildSettings`): its source and rule. */
  readonly building?: ReactNode;
  readonly row: PlaceRowRead | undefined;
  /** Its project on Zerops; none on a Git Stage or a place outside Mate. */
  readonly platformHref: string | undefined;
  readonly addresses: PlaceAddresses | undefined;
  /** Opens the Addresses sub-page, where the reader's role reads the project. */
  readonly addressesLink: ReactElement | undefined;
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
  const line = production
    ? []
    : [
        row.version === undefined ? undefined : <Version key="version">{row.version}</Version>,
        when(row.when),
      ].filter((part) => part !== undefined);
  // Why it stands where it does: a sentence, on its own line.
  const about = production ? undefined : (row.why ?? row.git?.line);
  return (
    <div className="@container/places grid min-w-0 gap-8" data-place-page={row.kind}>
      <header className="grid min-w-0 gap-1" data-place-head="">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <Text className="min-w-0" render={<h2 />} truncate variant="title">
            {row.name}
          </Text>
          {row.state === undefined ? null : <StatePill state={row.state} />}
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
        Its head stands 32 px over what follows; the sections stand 40 px apart, and one that
        holds nothing takes no room.
      */}
      <div className="grid min-w-0 gap-10 *:empty:hidden">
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
            place={row.kind}
            open={addressesLink}
            routeOf={work?.routeOf}
            running={row.state?.tone === "success"}
            when={when}
          >
            {work?.routes(new Set(addresses.addresses.map(({ serviceId }) => serviceId)))}
          </PlaceAddressesSection>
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
      </div>
    </div>
  );
}

export const PLACE_ADDRESSES_WORDS = {
  title: CHANGE_SITES_WORDS.addressesHome,
  add: "Add a domain",
} as const;

/**
 * Every address of the place, by the part it reaches: each opens as every address does, its host
 * copies; one that does not work says its state, and a domain waiting for its records lists them
 * with when the platform last looked. Its one door, *Add a domain*, opens the place's Addresses
 * page; the tiles' *N more* lead here.
 */
function PlaceAddressesSection({
  addresses,
  groupId,
  place,
  open,
  routeOf,
  running,
  when,
  children,
}: {
  readonly addresses: PlaceAddresses;
  readonly groupId: string;
  /** Where its addresses open: Production only in a new tab (`framedPlace`). */
  readonly place: OpeningPlace;
  readonly open: ReactElement | undefined;
  /** An address's service that answers only inside: its row says so and opens it (`routeOffer`). */
  readonly routeOf: ((serviceId: string) => PlaceRouteLine | undefined) | undefined;
  /** The place runs: only then does no address mean nobody reaches it. */
  readonly running: boolean;
  readonly when: (at: string | undefined) => string | undefined;
  /** Under the addresses: the ports of services no address stands for (`PlaceRouteOffers`). */
  readonly children?: ReactNode;
}) {
  const waiting = addresses.domains.filter(({ face }) => face === "dns");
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
      count={addresses.addresses.length}
      title={PLACE_ADDRESSES_WORDS.title}
    >
      <Card size="rows">
        {addresses.state === "reading" && addresses.addresses.length === 0 ? (
          <Loading count={1} label="Reading addresses" shape="rows" />
        ) : addresses.state === "failed" && addresses.addresses.length === 0 ? (
          <Failure cause="Couldn't read its addresses" size="line" />
        ) : addresses.addresses.length === 0 ? (
          <Row
            line={running ? "It runs, but nobody reaches it from outside" : undefined}
            size="sm"
            title="No public address yet"
          />
        ) : (
          <List>
            {addresses.addresses.map((address) => {
              const domain = waiting.find(({ domainName }) => domainName === address.host);
              const face = addresses.domains.find(({ domainName }) => domainName === address.host);
              const words =
                face === undefined || address.open ? undefined : domainFaceWords(face.face);
              // Its service answers only inside: the row says it once and offers to open it.
              const inside = address.open ? undefined : routeOf?.(address.serviceId);
              return (
                <div
                  className="grid min-w-0 gap-2"
                  data-place-address={address.host}
                  key={address.url}
                >
                  <Row
                    control={
                      <span className="flex items-center gap-1">
                        {inside?.control}
                        <CopyButton label={address.host} size="icon-xs" value={address.host} />
                      </span>
                    }
                    line={
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                        <AddressLink
                          address={{ url: address.url, place, groupId, mateProjectId: undefined }}
                          host={address.host}
                        />
                        {words !== undefined
                          ? words.word
                          : address.open
                            ? null
                            : (inside?.line ?? "Not answering")}
                      </span>
                    }
                    lineWraps
                    size="sm"
                    title={address.service}
                  />
                  {domain === undefined ? null : (
                    <div className="grid min-w-0 gap-2 px-3 pb-3" data-place-dns="">
                      <DnsRecords {...domain.dns} />
                      <Text render={<p />} variant="meta">
                        {domain.checkedAt === undefined
                          ? "Not checked yet."
                          : `Checked ${when(domain.checkedAt) ?? ""}: not found yet. Zerops adds free HTTPS once it is.`}
                      </Text>
                    </div>
                  )}
                </div>
              );
            })}
          </List>
        )}
        {children}
      </Card>
    </Section>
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
