import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { MenuMate, PlaceSpendRead } from "@t3tools/client-runtime/data";
import type { MateListLine } from "@t3tools/client-runtime/data/mateStatus";
import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { ArrowUpRightIcon, BoxIcon, DatabaseIcon, LayersIcon } from "lucide-react";
import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";

import { MateMark } from "~/components/MateMark";
import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { menuTreeAtom } from "~/zerops/menuRows";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import type { MateFaceReading } from "../mates/MatesView";
import { isComingMate, mateSettingsLocation, projectMates } from "../mates/mates.logic";
import { useSettingsMateRowReading } from "../mates/useMateConfigurationReading";
import { RESOURCE_METRICS } from "../resources.logic";
import { ResourceMeterCells } from "../ResourceMeters";
import {
  devMateOf,
  devServices,
  mateDevAddresses,
  type DevAddress,
  type DevService,
  type DevServiceMark,
} from "./places.logic";
import { usePlaceServiceSpend } from "./usePlaceServiceSpend";
import { usePlaceTopology } from "./usePlaceResources";

/**
 * Dev's one list: a column for each Mate's face, then each part's mark, name, scaling, CPU, RAM
 * and Disk, and cost, so meters and costs line up down the band. Where Places is narrow the
 * scaling stands under the name.
 */
const DEV_COLUMNS =
  "grid-cols-[2rem_1.375rem_minmax(0,1fr)_1.5rem_1.5rem_1.5rem_2.75rem] @2xl/places:grid-cols-[2rem_1.375rem_minmax(0,1fr)_6rem_4rem_4rem_4rem_4rem]";

/** Dev's Mates under one CPU · RAM · Disk head; nothing without a Mate to list. */
export function DevMatesList({ children }: { readonly children: ReactNode }) {
  return (
    <div
      className={`grid min-w-0 gap-x-2.5 gap-y-0.5 px-1.5 pt-1.5 [--row-pad-x:--spacing(2.5)] [--row-pad-y:--spacing(1.5)] ${DEV_COLUMNS}`}
      data-settings-dev-mates=""
    >
      <div
        className="col-span-full grid grid-cols-subgrid px-(--row-pad-x)"
        data-settings-dev-head=""
      >
        <span className="col-span-3 @2xl/places:col-span-4" />
        {RESOURCE_METRICS.map(({ label }) => (
          <Text key={label} variant="label">
            {label}
          </Text>
        ))}
        <span />
      </div>
      {children}
    </div>
  );
}

/**
 * A Mate's line in Dev, pressed to its settings: its face, name and work, then where its work is
 * seen (its Drafts and Preview ↗). Its parts follow as `DevServiceLine`s.
 */
export function DevMateLine({
  name,
  face,
  state,
  automated,
  render,
  addresses,
  chosen = false,
}: {
  readonly name: string;
  readonly face: MateFaceReading;
  readonly state: MateListLine;
  readonly automated: boolean;
  /** Its settings, where the reader may open them. */
  readonly render: ReactElement | undefined;
  readonly addresses: ReadonlyArray<DevAddress>;
  /** The Mate the address names (`devMateOf`): its block is brought into view. */
  readonly chosen?: boolean;
}) {
  const showChosen = useCallback((element: HTMLElement | null) => {
    element?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <Row
      className="relative items-center"
      columns
      data-settings-dev-mate={name}
      pressable={render !== undefined}
      ref={chosen ? showChosen : undefined}
    >
      <span className="flex items-center">
        <MateFace {...face} size={20} />
      </span>
      <span className="col-span-6 flex min-w-0 items-baseline gap-2 @2xl/places:col-span-7">
        {render === undefined ? (
          <Text className="shrink-0" variant="heading">
            {name}
          </Text>
        ) : (
          // The name's link covers the whole line; the addresses stand above it.
          <Button className="shrink-0 after:absolute after:inset-0" render={render} variant="bare">
            <Text render={<span />} variant="heading">
              {name}
            </Text>
          </Button>
        )}
        {automated ? <MateAutomatedMark /> : null}
        <Text truncate variant="meta">
          {state.text}
        </Text>
        {addresses.map(({ key, title, address }) => (
          <Button
            className="relative z-10 shrink-0"
            data-settings-dev-address={address.place}
            key={key}
            render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
            size="xs"
            variant="link"
          >
            {title}
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        ))}
      </span>
    </Row>
  );
}

const MARKS: Record<Exclude<DevServiceMark, "computer">, typeof BoxIcon> = {
  pool: LayersIcon,
  data: DatabaseIcon,
  runtime: BoxIcon,
};

function DevServiceMarkTile({ mark }: { readonly mark: DevServiceMark }) {
  if (mark === "computer")
    return (
      <LogoTile size="sm">
        <MateMark className="size-3.5" />
      </LogoTile>
    );
  const Icon = MARKS[mark];
  return (
    <LogoTile size="sm">
      <Icon className="text-muted-foreground" />
    </LogoTile>
  );
}

/**
 * One part of a Mate's project, opening it on Zerops: its mark, its name (its hostname and type
 * in the name's tooltip), how it scales, its CPU, RAM and Disk meters and what it cost over the
 * last 30 days. A part whose use nobody read has no meters, and one billing named no cost for has
 * none: never zeros.
 */
export function DevServiceLine({
  service,
  usd,
}: {
  readonly service: DevService;
  readonly usd: number | undefined;
}) {
  return (
    <Row
      className="items-center"
      columns
      data-settings-dev-service={service.row.hostname}
      pressable
      render={
        <a
          href={serviceDashboardUrl(service.serviceId)}
          rel="noopener noreferrer"
          target="_blank"
        />
      }
    >
      <span />
      <DevServiceMarkTile mark={service.mark} />
      <span className="flex min-w-0 flex-col">
        <Tooltip>
          <TooltipTrigger render={<span className="min-w-0 truncate text-body text-foreground" />}>
            {service.name}
          </TooltipTrigger>
          <TooltipPopup>{service.kind}</TooltipPopup>
        </Tooltip>
        {service.scaling === undefined ? null : (
          <Text className="@2xl/places:hidden" truncate variant="meta">
            {service.scaling}
          </Text>
        )}
      </span>
      <Text className="hidden whitespace-nowrap @2xl/places:block" variant="meta">
        {service.scaling ?? ""}
      </Text>
      {service.usage === undefined ? (
        <span className="col-span-3" />
      ) : (
        <ResourceMeterCells usage={service.usage} />
      )}
      <Text className="text-end" variant="meta">
        {usd === undefined ? null : (
          <span className="text-foreground tabular-nums">{formatUsd(usd)}</span>
        )}
      </Text>
    </Row>
  );
}

/** What each service cost, where billing answered for the place; none where it did not. */
function serviceCosts(spend: PlaceSpendRead): ReadonlyMap<string, number> | undefined {
  return spend.kind === "read"
    ? new Map(spend.services.map(({ serviceId, usd }) => [serviceId, usd]))
    : undefined;
}

function DevMate({
  member,
  groupId,
  projectId,
  candidate,
  addresses,
  chosen,
}: {
  readonly member: MenuMate;
  readonly groupId: string;
  readonly projectId: string;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly addresses: ReturnType<typeof useApplicationAddresses>["addresses"];
  readonly chosen: boolean;
}) {
  const { name, face, reading } = useSettingsMateRowReading(member, projectId, candidate);
  const readable = reading.opens ? projectId : undefined;
  const snapshot = usePlaceTopology(readable);
  const services = useMemo(() => devServices(snapshot), [snapshot]);
  const spend = usePlaceServiceSpend(readable);
  const costs = useMemo(() => serviceCosts(spend), [spend]);
  const shown = useMemo(() => mateDevAddresses(addresses, projectId), [addresses, projectId]);
  return (
    <>
      <DevMateLine
        addresses={shown}
        automated={reading.automated}
        chosen={chosen}
        face={reading.opens ? face : { ...face, state: "idle" }}
        render={reading.opens ? <Link {...mateSettingsLocation(groupId, member.key)} /> : undefined}
        name={name}
        state={reading.state}
      />
      {(services ?? []).map((service) => (
        <DevServiceLine
          key={service.serviceId}
          service={service}
          usd={costs?.get(service.serviceId)}
        />
      ))}
    </>
  );
}

/**
 * Dev's Mates, each with its line and its own project's parts; a Mate still coming has no project
 * to show yet.
 */
export function DevMates({
  groupId,
  application,
  place,
}: {
  readonly groupId: string;
  readonly application: ApplicationPlaces;
  /** The Settings URL's `place`, which names a Mate's block by its own project. */
  readonly place: string | undefined;
}) {
  const tree = useAtomValue(menuTreeAtom);
  const candidates = useHeldZeropsDetailCandidates();
  const { addresses } = useApplicationAddresses(groupId, application);
  const mates = (projectMates(tree.groups, groupId) ?? []).flatMap((member) =>
    member.projectId === null || isComingMate(member)
      ? []
      : [{ member, projectId: member.projectId }],
  );
  if (mates.length === 0) return null;
  const chosen = devMateOf(mates, place);
  return (
    <DevMatesList>
      {mates.map(({ member, projectId }) => (
        <DevMate
          addresses={addresses}
          candidate={candidates.find((row) => row.project.id === projectId)}
          chosen={member.key === chosen?.member.key}
          groupId={groupId}
          key={member.key}
          member={member}
          projectId={projectId}
        />
      ))}
    </DevMatesList>
  );
}
