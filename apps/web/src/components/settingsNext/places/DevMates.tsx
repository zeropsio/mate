import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import {
  computeSpend,
  spendTotal,
  type ComputeSpendRead,
  type MenuMate,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo, type ReactNode } from "react";

import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { ServiceList, ServiceRow } from "~/components/zerops/system";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useAccountOrgId, useDetailDemand, useProjection } from "~/zerops/accountData";
import { menuTreeAtom } from "~/zerops/menuRows";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import { MateRowGrid, SettingsMateRow } from "../mates/MatesView";
import { mateSettingsLocation, projectMates } from "../mates/mates.logic";
import { useSettingsMateRowReading } from "../mates/useMateConfigurationReading";
import { ResourceMeters, ResourceMetersWaiting } from "../ResourceMeters";
import { devServices, mateDevAddresses, type DevService } from "./places.logic";
import { usePlaceTopology } from "./usePlaceResources";

const READING_COMPUTE = Atom.make<ComputeSpendRead>({ kind: "reading" });

/** A Mate's block in Dev: its row, where its work is seen, and its project's services. */
export function DevMateBlock({
  name,
  row,
  addresses,
  services,
}: {
  readonly name: string;
  /** The Mates tab's row (`SettingsMateRow`), its project's last 30 days at its end. */
  readonly row: ReactNode;
  readonly addresses: ReturnType<typeof mateDevAddresses>;
  /** None where the project is not read or Zerops refused its services. */
  readonly services: ReadonlyArray<DevService> | undefined;
}) {
  return (
    <div className="flex min-w-0 flex-col" data-settings-dev-mate={name}>
      <MateRowGrid>{row}</MateRowGrid>
      <div className="flex min-w-0 flex-col @2xl/places:ps-11">
        {addresses.map(({ key, title, address }) => (
          <Row
            data-settings-dev-address={address.place}
            externalHref={address.url}
            holdLine
            key={key}
            line={address.host}
            size="sm"
            title={title}
          />
        ))}
        {services === undefined ? null : (
          <div className="flex min-w-0 flex-col gap-1.5 px-1.5 pt-2.5 pb-1.5">
            <Text className="px-1" variant="label">{`Services · ${String(services.length)}`}</Text>
            <ServiceList label={`${name}'s services`}>
              {services.map((service) => (
                <ServiceRow
                  facts={[service.role, service.scaling].filter(Boolean).join(" · ") || undefined}
                  key={service.row.hostname}
                  meters={<DevServiceMeters service={service} />}
                  row={service.row}
                  usageRead
                />
              ))}
            </ServiceList>
          </div>
        )}
      </div>
      <Separator className="my-1.5" />
    </div>
  );
}

/** A service's CPU, RAM and Disk while they are read and once they are; nothing nobody read. */
function DevServiceMeters({ service }: { readonly service: DevService }) {
  if (service.usage === undefined) return null;
  return (
    <Text render={<div />} variant="meta">
      {service.usage === "waiting" ? (
        <ResourceMetersWaiting label={`Reading ${service.row.hostname}`} />
      ) : (
        <ResourceMeters live usage={service.usage} />
      )}
    </Text>
  );
}

/** What a Zerops project cost over the last 30 days, in money words; none until it is read. */
function useProjectSpendTotal(projectId: string | undefined): string | undefined {
  const orgId = useAccountOrgId();
  useDetailDemand("projectSpend", undefined, projectId ?? null);
  const read = useProjection(
    computeSpend,
    orgId === null || projectId === undefined ? null : { orgId, projectIds: [projectId] },
    READING_COMPUTE,
  );
  return spendTotal(read);
}

function DevMate({
  member,
  groupId,
  projectId,
  candidate,
  addresses,
}: {
  readonly member: MenuMate;
  readonly groupId: string;
  readonly projectId: string;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly addresses: ReturnType<typeof useApplicationAddresses>["addresses"];
}) {
  const { name, face, reading } = useSettingsMateRowReading(member, projectId, candidate);
  const readable = reading.opens ? projectId : undefined;
  const snapshot = usePlaceTopology(readable);
  const services = useMemo(() => devServices(name, snapshot), [name, snapshot]);
  const total = useProjectSpendTotal(readable);
  const shown = useMemo(() => mateDevAddresses(addresses, projectId), [addresses, projectId]);
  return (
    <DevMateBlock
      addresses={shown}
      name={name}
      row={
        <SettingsMateRow
          automated={reading.automated}
          face={reading.opens ? face : { ...face, state: "idle" }}
          meta={reading.meta}
          name={name}
          render={
            reading.opens ? <Link {...mateSettingsLocation(groupId, member.key)} /> : undefined
          }
          state={reading.state}
          time={
            total === undefined ? undefined : (
              <span className="text-foreground tabular-nums" title="Last 30 days on Zerops">
                {total}
              </span>
            )
          }
        />
      }
      services={services}
    />
  );
}

/**
 * Dev's Mates, each with its row, its open Drafts and Preview, and its own project's services; a
 * Mate still coming has no project to show yet.
 */
export function DevMates({
  groupId,
  application,
}: {
  readonly groupId: string;
  readonly application: ApplicationPlaces;
}) {
  const tree = useAtomValue(menuTreeAtom);
  const candidates = useHeldZeropsDetailCandidates();
  const { addresses } = useApplicationAddresses(groupId, application);
  return (projectMates(tree.groups, groupId) ?? []).map((member) =>
    member.projectId === null ||
    (member.birth !== null && member.placement?.mate == null) ? null : (
      <DevMate
        addresses={addresses}
        candidate={candidates.find((row) => row.project.id === member.projectId)}
        groupId={groupId}
        key={member.key}
        member={member}
        projectId={member.projectId}
      />
    ),
  );
}
