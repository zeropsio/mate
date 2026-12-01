/**
 * A Mate's public addresses (`mateAddresses`), read from what the account
 * already holds: the Mate's project topology and copies, and the group's stage
 * and production projects in the inventory. Workspaces are the Mate's leases
 * (`lifecycleLeases`), each named by its chat (`useLeaseChats`); a migrated
 * part pairs its stage with a pool from the Mate's copies (`poolPairsOf`).
 * Dev servers come from those same copies (`devServersOf`).
 */
import {
  deployedVersion,
  derivePublicRoutes,
  type ZeropsService,
} from "@t3tools/client-runtime/zerops";
import {
  devServersOf,
  lifecycleLeases,
  poolPairsOf,
  standInsOf,
} from "@t3tools/client-runtime/zerops/serviceMap";
import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { useInventoryRead } from "./inventoryContext";
import {
  groupAddressEnvironments,
  mateAddresses,
  stageAddressVersion,
  type AddressVersion,
  type MateAddress,
} from "@t3tools/client-runtime/zerops/mateAddresses";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { useLeaseChats } from "./useLeaseChats";
import { usePreviewStandingRead } from "./usePreviewStandingRead";
import { useProjectsServiceValues } from "./ZeropsAccountData";
import { useEnvironmentProjectRef, useZeropsMateCopies, useZeropsTopology } from "./useZeropsFeeds";

const NO_ADDRESSES: ReadonlyArray<MateAddress> = [];

function versionForRoute(
  role: "stage" | "production" | undefined,
  active: ZeropsService["activeAppVersion"],
  changes: ReadonlyArray<HqChange> | undefined,
): Extract<AddressVersion, { role: "stage" | "production" }> | undefined {
  if (active == null || active.source === "NONE") return undefined;
  const version = deployedVersion(active.name ?? undefined);
  if (role === "stage") return stageAddressVersion(version.sha, changes);
  if (role === "production")
    return {
      role,
      ...(version.name === undefined ? {} : { release: version.name }),
      ...(active.activationDate == null ? {} : { at: active.activationDate }),
    };
  return undefined;
}

export interface MateAddressesRead {
  readonly addresses: ReadonlyArray<MateAddress>;
  /** False while the topology, or a group project the account is still reading, is unread. */
  readonly known: boolean;
}

export function useMateAddresses(environmentId: EnvironmentId | null): MateAddressesRead {
  const topology = useZeropsTopology(environmentId);
  const lifecycle = useZeropsMateCopies(environmentId);
  // Each workspace by the chat it is for, as Sites and the Zerops panel name it. This hook never
  // mounts on a change's review (`/change/…`), so reading every chat's binding holds no review back.
  const leaseChats = useLeaseChats(environmentId);
  const project = useEnvironmentProjectRef(environmentId);
  const inventory = useInventoryRead();
  const own = inventory?.projects.find(({ id }) => id === project?.projectId);
  const appId = own?.hq?.appId ?? undefined;
  const { projects, changes, history, repositories } = usePreviewStandingRead(appId);
  const preview = projects?.find(({ projectId }) => projectId === project?.projectId)?.mate
    ?.preview;
  const projectIds = useMemo(
    () => (inventory === null ? [] : inventory.projects.map(({ id }) => id)),
    [inventory],
  );
  const services = useProjectsServiceValues(projectIds);
  return useMemo(() => {
    if (topology === undefined) return { addresses: NO_ADDRESSES, known: false };
    const group =
      project === null || inventory === null
        ? undefined
        : groupAddressEnvironments({
            projectId: project.projectId,
            projects: inventory.projects,
            routesOf: (entry) => {
              const listed = services[entry.id];
              if (listed === undefined) return undefined;
              const role = entry.hq?.kind;
              return derivePublicRoutes(entry, listed).map((route) => {
                const active = listed.find(({ name }) => name === route.service)?.activeAppVersion;
                const version = versionForRoute(
                  role === "stage" || role === "production" ? role : undefined,
                  active,
                  history,
                );
                return { ...route, ...(version === undefined ? {} : { version }) };
              });
            },
          });
    const addresses = mateAddresses({
      // A dev service can list several dev servers (`mateAddresses`).
      services: topology.services.map((service) => {
        const activeVersion =
          own === undefined
            ? undefined
            : services[own.id]?.find(({ name }) => name === service.hostname)?.activeAppVersion;
        const role = own?.hq?.kind;
        return {
          ...service,
          activeVersion: activeVersion ?? undefined,
          devServers: devServersOf(service.hostname, lifecycle),
          addressVersion: versionForRoute(
            role === "stage" || role === "production" ? role : undefined,
            activeVersion,
            history,
          ),
        };
      }),
      leases: lifecycleLeases(lifecycle),
      leaseChats,
      poolPairs: poolPairsOf(lifecycle),
      standIns: standInsOf(lifecycle),
      ownRole: group?.ownRole,
      mate:
        project === null
          ? undefined
          : {
              projectId: project.projectId,
              preview: { preview, changes, history },
              repositories,
              copies: lifecycle,
            },
      environments: group?.environments ?? [],
    });
    return {
      addresses: addresses.length === 0 ? NO_ADDRESSES : addresses,
      // An unread project reads as failed once the account's read settles: then it is known absent.
      known: group === undefined || !group.pending || inventory?.isLoading !== true,
    };
  }, [
    topology,
    lifecycle,
    leaseChats,
    project,
    own,
    inventory,
    services,
    preview,
    changes,
    history,
    repositories,
  ]);
}
