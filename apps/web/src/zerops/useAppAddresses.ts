import type {
  AppAddressesInput,
  AppPlaceAddressRead,
  GroupFlow,
} from "@t3tools/client-runtime/zerops";
import { appAddresses, appPlaceStops, appPlaceVersions } from "@t3tools/client-runtime/zerops";
import type { YourAppRead } from "@t3tools/client-runtime/zerops/yourAppHas";
import { useMemo } from "react";

import { useProjectsServiceValues } from "./ZeropsAccountData";
import { useHqAppDetailHold } from "./useHqAppDetail";
import { useMatesLeases, type MateLeasesRead } from "./useMatesLeases";
import { usePreviewStandingRead } from "./usePreviewStandingRead";
import { useHeldZeropsCandidates, type ZeropsCandidatePresentation } from "./useZeropsCandidates";

const NO_APPS: ReadonlyArray<string> = [];

export type AppAddressesRead = "reading" | "ready" | "unavailable";

interface ApplicationRead extends AppPlaceAddressRead {
  readonly groupName: string | undefined;
  readonly groupRead: "reading" | "known" | "unavailable";
  readonly groupFlow: GroupFlow | undefined;
}

interface MateRead {
  readonly projectId: string;
  readonly name: string;
  readonly owner: undefined;
  readonly routes: ZeropsCandidatePresentation["routes"];
  readonly hostnames: ReadonlyArray<string> | undefined;
  readonly controlPlane: string | undefined;
  readonly pools: ReadonlyArray<string> | undefined;
  readonly leases: MateLeasesRead["leases"];
  readonly poolPairs: MateLeasesRead["poolPairs"] | undefined;
  readonly copies?: MateLeasesRead["copies"] | undefined;
  readonly repositories: ReturnType<typeof usePreviewStandingRead>["repositories"];
  readonly yourApp: YourAppRead;
  readonly activeVersions?: ReadonlyMap<
    string,
    { readonly id?: string; readonly activationDate?: string | null }
  >;
}

interface AddressReaders {
  readonly readsLeases: (mate: MateRead) => boolean;
  readonly sitesOf: (mate: MateRead) => AppAddressesInput["mates"][number]["sites"];
  readonly stageTitle: (name: string) => string;
  readonly addressTime: AppAddressesInput["addressTime"];
}

function usePlaceStops(
  { groupFlow, flow, productionSince }: AppPlaceAddressRead,
  stageTitle: AddressReaders["stageTitle"],
) {
  return useMemo(
    () => appPlaceStops({ groupFlow, flow, productionSince }, stageTitle),
    [groupFlow, flow, productionSince, stageTitle],
  );
}

/** Place lines need the application's deployment and route reads without the Mate holds. */
export function useAppPlaceAddresses(
  read: AppPlaceAddressRead,
  { stageTitle, addressTime }: Pick<AddressReaders, "stageTitle" | "addressTime">,
) {
  const places = usePlaceStops(read, stageTitle);
  const services = useProjectsServiceValues(
    places.flatMap(({ projectId }) => (projectId === undefined ? [] : [projectId])),
  );
  return useMemo(
    () => ({
      addresses: appAddresses({ places, mates: [], services, addressTime }),
      versions: appPlaceVersions({ places, addressTime }),
    }),
    [places, services, addressTime],
  );
}

/** Holds application and Mate evidence for a fresh window opened outside the menu or chat. */
export function useAppAddresses(
  groupId: string,
  application: ApplicationRead,
  { readsLeases, sitesOf, stageTitle, addressTime }: AddressReaders,
) {
  const { groupFlow, groupName, groupRead } = application;
  const stops = usePlaceStops(application, stageTitle);
  const candidates = useHeldZeropsCandidates();
  const appIds = useMemo(() => (groupRead === "known" ? [groupId] : NO_APPS), [groupId, groupRead]);
  useHqAppDetailHold(appIds);
  const standing = usePreviewStandingRead(groupRead === "known" ? groupId : undefined);
  const mateFacts = useMemo(
    () =>
      (groupFlow?.mates ?? []).flatMap(({ projectId, name, parts }) => {
        const row = candidates.find(({ project }) => project.id === projectId);
        if (row === undefined) return [];
        const mate: MateRead = {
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
        };
        return [
          {
            mate,
            sitesReadLeases: readsLeases(mate),
            hasClassicAddress: parts?.some(
              (part) => !part.pooled && part.dev.some(({ url }) => url !== undefined),
            ),
          },
        ];
      }),
    [candidates, groupFlow?.mates, readsLeases, standing],
  );
  const copies = useMatesLeases(
    mateFacts
      .filter(({ sitesReadLeases, hasClassicAddress }) => sitesReadLeases || hasClassicAddress)
      .map(({ mate }) => mate),
  );
  const services = useProjectsServiceValues([
    ...mateFacts.map(({ mate }) => mate.projectId),
    ...stops.flatMap(({ projectId }) => (projectId === undefined ? [] : [projectId])),
  ]);
  const addresses = useMemo(() => {
    const mates = mateFacts.map(({ mate, sitesReadLeases }) => {
      const observedCopies = copies[mate.projectId];
      const activeVersions = new Map(
        services[mate.projectId]?.flatMap(({ name, activeAppVersion }) =>
          activeAppVersion == null ? [] : [[name, activeAppVersion] as const],
        ),
      );
      return {
        projectId: mate.projectId,
        name: mate.name,
        sites: sitesOf({
          ...mate,
          ...(sitesReadLeases ? observedCopies : undefined),
          activeVersions,
        }),
        copies: observedCopies?.copies,
        deployments: new Map(
          [...activeVersions].flatMap(([service, version]) =>
            version.id === undefined ? [] : [[service, version.id] as const],
          ),
        ),
      };
    });
    return appAddresses({ places: stops, mates, services, addressTime });
  }, [addressTime, copies, mateFacts, services, sitesOf, stops]);
  const read: AppAddressesRead =
    groupRead === "unavailable"
      ? "unavailable"
      : groupRead === "reading" || standing.detailReading
        ? "reading"
        : "ready";
  return { groupName, addresses, read };
}
