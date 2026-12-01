import type {
  AppAddressesInput,
  GroupFlow,
  GroupFlowAddress,
} from "@t3tools/client-runtime/zerops";
import { appAddresses, versionRunsOf } from "@t3tools/client-runtime/zerops";
import { candidateContainerRuns } from "@t3tools/client-runtime/zerops/candidates";
import { stageAddressVersion } from "@t3tools/client-runtime/zerops/mateAddresses";
import {
  isPoolServiceType,
  type ZeropsTopologyView,
} from "@t3tools/client-runtime/zerops/topology";
import type { YourAppRead } from "@t3tools/client-runtime/zerops/yourAppHas";
import { useMemo } from "react";

import { useProjectsServiceValues } from "./ZeropsAccountData";
import { useMateCrewSnapshots } from "./crew/useCrew";
import type { ZeropsProjectFlow } from "./projectFlows";
import { useHqAppDetailHold } from "./useHqAppDetail";
import { useMatesLeases, type MateLeasesRead } from "./useMatesLeases";
import { usePreviewStandingRead } from "./usePreviewStandingRead";
import { usePublishedRunVersions } from "./useRunVersion";
import { useHeldZeropsCandidates, type ZeropsCandidatePresentation } from "./useZeropsCandidates";
import { useHqAppMateWork } from "./useZeropsMateNextStep";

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
  readonly sitesOf: (mate: MateRead) => Pick<AppAddressesInput["mates"][number], "sites">;
  readonly stageTitle: (name: string) => string;
  readonly addressTime: AppAddressesInput["addressTime"];
}

interface ConversationRead {
  readonly projectId: string | undefined;
  readonly topology: ZeropsTopologyView | undefined;
  readonly copies: MateLeasesRead | undefined;
}

/** Holds application evidence and reads the relevant Mates, including a standalone conversation. */
export function useAppAddresses(
  groupId: string | undefined,
  { groupFlow, groupName, groupRead, places, productionSince, flow }: ApplicationRead,
  { readsLeases, sitesOf, stageTitle, addressTime }: AddressReaders,
  conversation?: ConversationRead,
) {
  const candidates = useHeldZeropsCandidates();
  const appId = groupRead === "known" ? groupId : undefined;
  const appIds = useMemo(() => (appId === undefined ? NO_APPS : [appId]), [appId]);
  useHqAppDetailHold(appIds);
  const standing = usePreviewStandingRead(appId);
  const inventory = useHqAppMateWork(appId);
  const mateFacts = useMemo(() => {
    const listed = groupFlow?.mates ?? [];
    const topology = conversation?.topology;
    const grouped = listed.find(({ projectId }) => projectId === conversation?.projectId);
    const mates =
      conversation === undefined
        ? listed
        : grouped !== undefined
          ? [grouped]
          : topology === undefined
            ? []
            : [{ projectId: topology.project.id, name: topology.project.name, parts: undefined }];
    return mates.flatMap(({ projectId, name, parts }) => {
      const row = candidates.find(({ project }) => project.id === projectId);
      if (row === undefined && topology === undefined) return [];
      const mate: MateRead = {
        projectId,
        name,
        owner: undefined,
        routes:
          row?.routes ??
          topology?.services.flatMap((service) =>
            service.group === "infrastructure"
              ? []
              : service.routes.map((route) => ({ ...route, service: service.hostname })),
          ),
        hostnames: row?.services?.hostnames ?? topology?.services.map(({ hostname }) => hostname),
        controlPlane: row?.service?.name,
        pools:
          row?.services?.pools ??
          topology?.services.flatMap(({ hostname, type }) =>
            isPoolServiceType(type) ? [hostname] : [],
          ),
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
          containerRuns: row !== undefined && candidateContainerRuns(row),
          hasClassicAddress: parts?.some(
            (part) => !part.pooled && part.dev.some(({ url }) => url !== undefined),
          ),
        },
      ];
    });
  }, [candidates, conversation, groupFlow?.mates, readsLeases, standing]);
  const copies = useMatesLeases(
    (conversation === undefined ? mateFacts : [])
      .filter(
        ({ sitesReadLeases, hasClassicAddress, containerRuns }) =>
          sitesReadLeases || hasClassicAddress || containerRuns,
      )
      .map(({ mate }) => mate),
  );
  const runs = useMemo(
    () =>
      new Map(
        mateFacts.map(({ mate, containerRuns }) => [
          mate.projectId,
          containerRuns
            ? versionRunsOf(
                (conversation === undefined ? copies[mate.projectId] : conversation.copies)?.copies,
              )
            : undefined,
        ]),
      ),
    [conversation, copies, mateFacts],
  );
  const runVersions = usePublishedRunVersions(
    appId,
    [...runs.values()].flatMap((runs) => runs ?? []),
    standing.changes,
  );
  const crews = useMateCrewSnapshots(mateFacts.map(({ mate }) => mate.projectId));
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
      const observedCopies =
        conversation === undefined ? copies[mate.projectId] : conversation.copies;
      const crew = crews.get(mate.projectId);
      const activeVersions = new Map(
        services[mate.projectId]?.flatMap(({ name, activeAppVersion }) =>
          activeAppVersion == null ? [] : [[name, activeAppVersion] as const],
        ),
      );
      return {
        projectId: mate.projectId,
        name: mate.name,
        ...sitesOf({
          ...mate,
          ...(sitesReadLeases || conversation !== undefined ? observedCopies : undefined),
          activeVersions,
        }),
        copies: observedCopies?.copies,
        runs: runs.get(mate.projectId),
        inventory: inventory[mate.projectId],
        crew: crew === undefined ? undefined : { ...crew, routes: mate.routes ?? [] },
        deployments: new Map(
          [...activeVersions].flatMap(([service, version]) =>
            version.id === undefined ? [] : [[service, version.id] as const],
          ),
        ),
      };
    });
    return appAddresses({ places: stops, mates, runVersions, services, addressTime });
  }, [
    addressTime,
    conversation,
    copies,
    crews,
    flow?.environments,
    groupFlow,
    inventory,
    mateFacts,
    places,
    productionSince,
    runs,
    runVersions,
    services,
    sitesOf,
    stageTitle,
    standing.history,
  ]);
  const read: AppAddressesRead =
    groupId === undefined
      ? conversation !== undefined && conversation.topology === undefined
        ? "reading"
        : "ready"
      : groupRead === "unavailable"
        ? "unavailable"
        : groupRead === "reading" || standing.detailReading
          ? "reading"
          : "ready";
  return { groupName, addresses, read, changes: standing.history };
}
