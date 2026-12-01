import type {
  AppAddressesInput,
  GroupFlow,
  GroupFlowAddress,
  GroupFlowMate,
} from "@t3tools/client-runtime/zerops";
import { appAddresses } from "@t3tools/client-runtime/zerops";
import { stageAddressVersion } from "@t3tools/client-runtime/zerops/mateAddresses";
import type { YourAppRead } from "@t3tools/client-runtime/zerops/yourAppHas";
import { useMemo } from "react";

import { useProjectsServiceValues } from "./ZeropsAccountData";
import type { ZeropsProjectFlow } from "./projectFlows";
import { useHqAppDetailHold } from "./useHqAppDetail";
import { useMatesLeases, type MateLeasesRead } from "./useMatesLeases";
import { usePreviewStandingRead } from "./usePreviewStandingRead";
import { useHeldZeropsCandidates, type ZeropsCandidatePresentation } from "./useZeropsCandidates";

const NO_APPS: ReadonlyArray<string> = [];

export type AppAddressesRead = "reading" | "ready" | "unavailable";

interface ApplicationRead {
  readonly groupName: string | undefined;
  readonly groupRead: "reading" | "known" | "unavailable";
  readonly groupFlow: GroupFlow | undefined;
  readonly flow: ZeropsProjectFlow | undefined;
  readonly productionSince: string | undefined;
  readonly places: ReadonlyArray<{
    readonly projectId: string | undefined;
    readonly name: string;
    readonly kind: "production" | "stage";
    readonly addresses: ReadonlyArray<GroupFlowAddress>;
    readonly nothingDeployed?: true | undefined;
  }>;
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

/** Holds application and Mate evidence without depending on the menu. */
export function useAppAddresses(
  groupId: string | undefined,
  { groupFlow, groupName, groupRead, places, productionSince, flow }: ApplicationRead,
  { readsLeases, sitesOf, stageTitle, addressTime }: AddressReaders,
  standaloneMate?: { readonly projectId?: string | undefined; readonly name: string },
) {
  const candidates = useHeldZeropsCandidates();
  const appId = groupRead === "known" ? groupId : undefined;
  const appIds = useMemo(() => (appId === undefined ? NO_APPS : [appId]), [appId]);
  useHqAppDetailHold(appIds);
  const standing = usePreviewStandingRead(appId);
  const mateFacts = useMemo(() => {
    const standaloneProject = groupId === undefined ? standaloneMate?.projectId : undefined;
    const mates: ReadonlyArray<Pick<GroupFlowMate, "projectId" | "name" | "parts">> =
      groupFlow?.mates ??
      (standaloneProject === undefined || standaloneMate === undefined
        ? []
        : [{ projectId: standaloneProject, name: standaloneMate.name }]);
    return mates.flatMap(({ projectId, name, parts }) => {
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
          needsCopies:
            projectId === standaloneProject ||
            parts?.some((part) => !part.pooled && part.dev.some(({ url }) => url !== undefined)),
        },
      ];
    });
  }, [candidates, groupFlow?.mates, groupId, readsLeases, standaloneMate, standing]);
  const copies = useMatesLeases(
    mateFacts
      .filter(({ sitesReadLeases, needsCopies }) => sitesReadLeases || needsCopies)
      .map(({ mate }) => mate),
  );
  const services = useProjectsServiceValues([
    ...mateFacts.map(({ mate }) => mate.projectId),
    ...places.flatMap(({ projectId }) => (projectId === undefined ? [] : [projectId])),
  ]);
  const addresses = useMemo(() => {
    const production = groupFlow?.production;
    const stops = places.flatMap((place): AppAddressesInput["places"] => {
      if (place.nothingDeployed === true) return [];
      const outside = place.kind === "production" && production?.kind === "outside";
      const stop =
        place.kind === "stage"
          ? groupFlow?.stages.find((stop) => stop.id === place.projectId)
          : production !== undefined && "stop" in production
            ? production.stop
            : undefined;
      // The stop names the incoming version while the environment still serves its active one.
      const version =
        stop?.state === "deploying"
          ? flow?.environments.find(({ id }) => id === stop.id)?.version
          : stop?.version;
      if (place.kind === "production") {
        return [
          {
            role: "production",
            projectId: place.projectId,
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
      const name = stageTitle(place.name);
      return [
        {
          ...stage,
          ...(title === undefined ? {} : { title }),
          projectId: place.projectId,
          name: name === "Stage" ? undefined : name,
          addresses: place.addresses,
          versionKey: version?.sha ?? version?.name,
        },
      ];
    });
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
  }, [
    addressTime,
    copies,
    flow?.environments,
    groupFlow,
    mateFacts,
    places,
    productionSince,
    services,
    sitesOf,
    stageTitle,
    standing.history,
  ]);
  const read: AppAddressesRead =
    groupId === undefined
      ? "ready"
      : groupRead === "unavailable"
        ? "unavailable"
        : groupRead === "reading" || standing.detailReading
          ? "reading"
          : "ready";
  return { groupName, addresses, read };
}
