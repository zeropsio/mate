import {
  placeSpend,
  productionContainers,
  type PlaceRowRead,
  type PlaceRowsRead,
  type PlaceSpendRead,
} from "@t3tools/client-runtime/data/projections/place";
import { Navigate } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { GlobeIcon, KeyRoundIcon, Settings2Icon } from "lucide-react";
import { useState, type ReactElement } from "react";

import { Loading } from "~/components/ui/loading";
import { PageBody } from "~/components/ui/page";
import { Spinner } from "~/components/ui/spinner";
import { PlaceLine } from "~/components/zerops/system/PlaceLine";
import { useStagesBeingRemoved } from "~/components/zerops/system/useStagesBeingRemoved";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { usePlaceResources } from "~/zerops/usePlaceResources";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useProjectVault } from "~/zerops/useProjectVault";

import { backToProject, PageTop } from "../PageTop";
import { DoorRow, PageRow, PageRows } from "../pageRows";
import { PlacePageLink } from "../SettingsSubPage";
import { vaultCount } from "../values/values.logic";
import { PlaceRuns, FailedWords, RunMark } from "./PlaceRuns";
import { PlaceServiceList, type ServiceRowAction } from "./PlaceServiceList";
import {
  bandServiceRows,
  placeRowOf,
  withContainersWhy,
  withTierStops,
  type BandServiceRow,
} from "./places.logic";
import { PlaceWork, type PlaceWorkParts } from "./PlaceWork";
import { StageValues } from "./StageValues";
import { TierStopDelete } from "./TierStopDelete";

const READING_SPEND = Atom.make<PlaceSpendRead>({ kind: "reading" });
const NO_CONTAINERS = Atom.make(undefined);

/**
 * A place's own page (`?tab=places&place=<key>`): its name over one list, Releases or Deploys
 * (`PlaceRuns`), then the pages it has (Domains, Vault, Settings), then its services. It reads
 * `placeRows`, `placeServices`, `placeSpend`, `vault`, its addresses and, on a Zerops place, its
 * work (`PlaceWork`). A key that names the place's HQ environment (every link that knows only that)
 * opens the page at its own key; a place that is not there, or was removed from here, leads to the
 * project's page.
 */
export function PlacePage({
  groupId,
  place,
  rows,
}: {
  readonly groupId: string;
  /** The place's key in the URL (`placeAnswers`), or its HQ environment's id. */
  readonly place: string;
  readonly rows: PlaceRowsRead;
}) {
  const { row, page } = placeRowOf(rows.rows, place);
  // A place this page saw being removed and now gone leads back to its project, where its row
  // went: never "This place is not here" after its own removal (walk of 12-20).
  const removing = useStagesBeingRemoved(groupId);
  const [removed, setRemoved] = useState(false);
  if (!removed && place in removing) setRemoved(true);
  if (row === undefined && (removed || rows.read === "known"))
    return <ToProject groupId={groupId} />;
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
  return projectId === undefined ? (
    <PlaceFacts groupId={groupId} place={place} projectId={undefined} row={row} />
  ) : (
    <PlaceWork groupId={groupId} key={projectId} projectId={projectId}>
      {(work) => (
        <PlaceFacts groupId={groupId} place={place} projectId={projectId} row={row} work={work} />
      )}
    </PlaceWork>
  );
}

/** The place's facts, each read where the reader's role reads its project. */
function PlaceFacts({
  groupId,
  place,
  projectId,
  row,
  work,
}: {
  readonly groupId: string;
  /** The page's key (`PlacePage`). */
  readonly place: string;
  readonly projectId: string | undefined;
  readonly row: PlaceRowRead | undefined;
  readonly work?: PlaceWorkParts | undefined;
}) {
  const { opens, resources, spend, vault } = usePlaceFacts(projectId);
  const addresses = usePlaceAddresses(projectId);
  const orgId = useAccountOrgId();
  const containers = useProjection(
    productionContainers,
    row?.kind === "production" && orgId !== null && projectId !== undefined
      ? { orgId, appId: groupId, projectId }
      : null,
    NO_CONTAINERS,
  );
  // No number where there is none: a place without a domain of its own counts nothing.
  const domains = addresses.domains.length === 0 ? undefined : addresses.domains.length;
  return (
    <TierStopDelete projectId={projectId}>
      {(actionOf) => (
        <PlacePageView
          doors={{
            domains:
              opens && projectId !== undefined
                ? {
                    count: domains,
                    link: <PlacePageLink groupId={groupId} place={place} sub="addresses" />,
                  }
                : undefined,
            vault:
              vault !== undefined && projectId !== undefined
                ? {
                    count: vault.values,
                    link: <PlacePageLink groupId={groupId} place={place} sub="vault" />,
                  }
                : undefined,
            settings: <PlacePageLink groupId={groupId} place={place} sub="settings" />,
          }}
          groupId={groupId}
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
              <StageValues key="values" lacks={row.lacks} name={row.name} projectId={projectId} />
            )
          }
          work={work}
        />
      )}
    </TierStopDelete>
  );
}

/**
 * What a Stage's or Production's project holds, where the reader's role reads it: its services and
 * their use (`placeServices`), what it cost (`placeSpend`) and its Vault's count (`vault`).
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

/** The pages a place has, each a row: Domains and Vault where the reader's role reads them, then Settings. */
export interface PlaceDoorRows {
  readonly domains: { readonly count: number | undefined; readonly link: ReactElement } | undefined;
  readonly vault: { readonly count: number | undefined; readonly link: ReactElement } | undefined;
  readonly settings: ReactElement;
}

/** A place's page over its answers: pure, so the design flows draw it with fixtures. */
export function PlacePageView({
  groupId,
  row,
  doors,
  services,
  values,
  work,
}: {
  readonly groupId: string;
  /** None while the places are read. */
  readonly row: PlaceRowRead | undefined;
  readonly doors: PlaceDoorRows;
  readonly services:
    | {
        readonly rows: ReadonlyArray<BandServiceRow>;
        readonly cents: number | undefined;
        /** A row's own press: *Delete* on a service HQ stopped (`TierStopDelete`). */
        readonly actionOf?: ((row: BandServiceRow) => ServiceRowAction | undefined) | undefined;
      }
    | undefined;
  /** The values a Stage misses, filled in here (`StageValues`): its list's first row. */
  readonly values?: ReactElement | undefined;
  /** What a Zerops place does (`usePlaceWork`); none on a Git Stage, or while its flow is read. */
  readonly work?: PlaceWorkParts | undefined;
}) {
  const top = row === undefined ? null : <PageTop back={backToProject(groupId)} name={row.name} />;
  if (row === undefined)
    return (
      <PageBody data-place-page="">
        <PageTop back={backToProject(groupId)} name={undefined} />
        <Loading count={3} label="Reading this place" shape="rows" />
      </PageBody>
    );
  const production = row.kind === "production";
  const run = work?.run;
  // Where its work is not read (a Git Stage), its own row says why it stands so, and what failed.
  const own: ReadonlyArray<ReactElement> =
    run !== undefined || (work !== undefined && work.top.length > 0)
      ? []
      : row.cause !== undefined
        ? [
            <PageRow
              key="cause"
              lead={<RunMark tone="danger" />}
              line={row.raw === undefined ? undefined : <FailedWords>{row.raw}</FailedWords>}
              title={row.cause}
            />,
          ]
        : !production && (row.why ?? row.git?.line) !== undefined
          ? [
              <PageRow
                key="why"
                lead={<RunMark tone="hollow" />}
                title={row.why ?? row.git?.line}
              />,
            ]
          : [];
  const runTop: ReadonlyArray<ReactElement> =
    run === undefined
      ? []
      : [
          // Under way, its one row says its row's line (n of N, its meter, its clock), never
          // Zerops's own state of the project.
          <PageRow
            key="run"
            lead={
              <span className="flex size-8 items-center justify-center">
                <Spinner size="xs" />
              </span>
            }
            title={<PlaceLine density="header" groupId={groupId} line={run} />}
          />,
        ];
  return (
    // What holds nothing (no line runs now, no read failed) takes no room in the page's rhythm.
    <PageBody className="min-w-0 *:empty:hidden" data-place-page={row.kind}>
      {top}
      {work?.notes}
      <PlaceRuns
        runs={work?.runs}
        title={production ? "Releases" : "Deploys"}
        top={[
          ...runTop,
          ...(values === undefined || run !== undefined ? [] : [values]),
          ...(work?.top ?? []),
          ...own,
        ]}
      />
      <PageRows>
        {doors.domains === undefined ? null : (
          <DoorRow
            icon={<GlobeIcon />}
            link={doors.domains.link}
            title="Domains"
            what={doors.domains.count === undefined ? undefined : String(doors.domains.count)}
          />
        )}
        {doors.vault === undefined ? null : (
          <DoorRow
            icon={<KeyRoundIcon />}
            link={doors.vault.link}
            title="Vault"
            what={doors.vault.count === undefined ? undefined : String(doors.vault.count)}
          />
        )}
        <DoorRow icon={<Settings2Icon />} link={doors.settings} title="Settings" />
      </PageRows>
      {services === undefined ? null : (
        <PlaceServiceList
          actionOf={services.actionOf}
          rows={services.rows}
          totalCents={services.cents}
        >
          {work?.services}
        </PlaceServiceList>
      )}
    </PageBody>
  );
}

/** The project's page, where its places are listed: where an address that names no place leads. */
export function ToProject({ groupId }: { readonly groupId: string }) {
  return <Navigate params={{ groupId }} replace search={{}} to="/group/$groupId/settings" />;
}
