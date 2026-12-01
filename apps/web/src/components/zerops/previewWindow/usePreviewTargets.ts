import { stageAddressVersion } from "@t3tools/client-runtime/zerops/mateAddresses";
import { useMemo } from "react";

import { useProjectsServiceValues } from "~/zerops/ZeropsAccountData";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { useMatesLeases } from "~/zerops/useMatesLeases";
import { usePreviewStandingRead } from "~/zerops/usePreviewStandingRead";
import { useHeldZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { environmentTitle } from "../place/place.logic";
import { mateSitesRows, readsLeases, type SitesMateFacts } from "../SidebarProjectSites.logic";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import {
  previewTargets,
  type PreviewMate,
  type PreviewPlace,
  type PreviewTargetsRead,
} from "./previewWindow.logic";

const NO_APPS: ReadonlyArray<string> = [];

/** Reads the application directly so opening a fresh window needs no menu or conversation. */
export function usePreviewTargets(groupId: string) {
  const { groupFlow, groupName, groupRead, places, productionSince, flow } =
    useApplicationPlaces(groupId);
  const candidates = useHeldZeropsCandidates();
  const appIds = useMemo(() => (groupRead === "known" ? [groupId] : NO_APPS), [groupId, groupRead]);
  useHqAppDetailHold(appIds);
  const standing = usePreviewStandingRead(groupRead === "known" ? groupId : undefined);
  const mateFacts = useMemo(
    () =>
      (groupFlow?.mates ?? []).flatMap(({ projectId, name }): ReadonlyArray<SitesMateFacts> => {
        const row = candidates.find(({ project }) => project.id === projectId);
        if (row === undefined) return [];
        return [
          {
            projectId,
            name,
            owner: undefined,
            routes: row.routes,
            hostnames: row.services?.hostnames,
            controlPlane: row.service?.name,
            pools: row.services?.pools,
            leases: undefined,
            poolPairs: undefined,
            repositories: standing.repositories,
            yourApp: {
              preview: standing.projects?.find((project) => project.projectId === projectId)?.mate
                ?.preview,
              changes: standing.changes,
              history: standing.history,
            },
          },
        ];
      }),
    [candidates, groupFlow?.mates, standing],
  );
  const copies = useMatesLeases(mateFacts.filter(readsLeases));
  const services = useProjectsServiceValues(mateFacts.map(({ projectId }) => projectId));
  const targets = useMemo(() => {
    const production = groupFlow?.production;
    const stops = places.flatMap((place): ReadonlyArray<PreviewPlace> => {
      if (place.nothingDeployed === true || place.addresses.length === 0) return [];
      const outside = place.kind === "production" && production?.kind === "outside";
      const stop =
        place.kind === "stage"
          ? groupFlow?.stages.find((stop) => stop.id === place.projectId)
          : production !== undefined && "stop" in production
            ? production.stop
            : undefined;
      // While a build runs, the stop names the incoming version. The environment
      // row's active service versions still describe the page the address serves.
      const version =
        stop?.state === "deploying"
          ? flow?.environments.find(({ id }) => id === stop.id)?.version
          : stop?.version;
      if (place.kind === "production") {
        return [
          {
            role: "production",
            name: undefined,
            addresses: place.addresses,
            ...(version?.label === undefined ? {} : { release: version.label }),
            ...(version === undefined || productionSince === undefined
              ? {}
              : { at: productionSince }),
            versionKey:
              version === undefined
                ? undefined
                : JSON.stringify([version.sha ?? version.label, productionSince]),
            ...(outside ? { outside: true } : {}),
          },
        ];
      }
      const stage = stageAddressVersion(version?.sha, standing.history);
      const title = stage.title ?? version?.name;
      const name = environmentTitle("stage", place.name);
      return [
        {
          ...stage,
          ...(title === undefined ? {} : { title }),
          name: name === "Stage" ? undefined : name,
          addresses: place.addresses,
          versionKey: version?.sha ?? version?.name,
        },
      ];
    });
    const mates = mateFacts.map((mate): PreviewMate => {
      const activeVersions = new Map(
        services[mate.projectId]?.flatMap(({ name, activeAppVersion }) =>
          activeAppVersion == null ? [] : [[name, activeAppVersion] as const],
        ),
      );
      const rows = mateSitesRows({ ...mate, ...copies[mate.projectId], activeVersions });
      return {
        name: mate.name,
        sites: (rows?.services ?? []).filter(
          (row) => row.kind === "preview" || row.kind === "draft",
        ),
        deployments: new Map(
          [...activeVersions].flatMap(([service, version]) =>
            version.id === undefined ? [] : [[service, version.id] as const],
          ),
        ),
      };
    });
    return previewTargets({ places: stops, mates });
  }, [
    copies,
    flow?.environments,
    groupFlow,
    mateFacts,
    places,
    productionSince,
    services,
    standing.history,
  ]);
  const read: PreviewTargetsRead =
    groupRead === "unavailable"
      ? "unavailable"
      : groupRead === "reading" || standing.detailReading
        ? "reading"
        : "ready";
  return { groupName, targets, read };
}
