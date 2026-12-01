import { useAtomValue } from "@effect/atom-react";
import { shownHqPersonFactsAtom } from "@t3tools/client-runtime/data";
import type {
  AppAddressesInput,
  AppPlaceAddressRead,
  GroupFlow,
  VersionsFrom,
} from "@t3tools/client-runtime/zerops";
import {
  appAddresses,
  appPlaceStops,
  appPlaceVersions,
  offered,
  versionRunsOf,
} from "@t3tools/client-runtime/zerops";
import { candidateContainerRuns } from "@t3tools/client-runtime/zerops/candidates";
import {
  isPoolServiceType,
  type ZeropsTopologyView,
} from "@t3tools/client-runtime/zerops/topology";
import type { YourAppRead } from "@t3tools/client-runtime/zerops/yourAppHas";
import { useMemo } from "react";

import { useProjectsServiceValues } from "./ZeropsAccountData";
import { useMateCrewSnapshots } from "./crew/useCrew";
import { useHqAppDetailHold } from "./useHqAppDetail";
import { useMatesLeases, type MateLeasesRead } from "./useMatesLeases";
import { usePreviewStandingRead } from "./usePreviewStandingRead";
import { usePublishedRunVersions } from "./useRunVersion";
import { useHeldZeropsCandidates, type ZeropsCandidatePresentation } from "./useZeropsCandidates";
import { useHqAppMateWork } from "./useZeropsMateNextStep";

const NO_APPS: ReadonlyArray<string> = [];

export type AppAddressesRead = "reading" | "ready" | "unavailable";

export interface AddressConversation {
  readonly mateProjectId: string;
  readonly conversationId: string;
  readonly worksInWorkspace?: true;
}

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

interface ConversationRead {
  readonly projectId: string | undefined;
  readonly topology: ZeropsTopologyView | undefined;
  readonly copies: MateLeasesRead | undefined;
}

interface AddressContext {
  readonly conversation?: ConversationRead;
  readonly from?: AddressConversation | undefined;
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
  groupId: string | undefined,
  application: ApplicationRead,
  { readsLeases, sitesOf, stageTitle, addressTime }: AddressReaders,
  { conversation, from: source }: AddressContext = {},
) {
  const { groupFlow, groupName, groupRead } = application;
  const stops = usePlaceStops(application, stageTitle);
  const candidates = useHeldZeropsCandidates();
  const people = useAtomValue(shownHqPersonFactsAtom);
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
    ...stops.flatMap(({ projectId }) => (projectId === undefined ? [] : [projectId])),
  ]);
  const addresses = useMemo(() => {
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
        mine: people[mate.projectId]?.mine === true,
        sites: sitesOf({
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
    inventory,
    mateFacts,
    people,
    runs,
    runVersions,
    services,
    sitesOf,
    stops,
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
  const from = useMemo<VersionsFrom>(() => {
    if (source === undefined) return { kind: "application" };
    const { mateProjectId, conversationId, worksInWorkspace } = source;
    const lines = inventory[mateProjectId]?.work.lines;
    const own = addresses.filter((row) => row.mate?.projectId === mateProjectId && offered(row));
    const draftHost = own.find(
      ({ kind, change }) =>
        kind === "draft" &&
        change !== undefined &&
        lines?.some(
          (line) =>
            line.kind !== "helper" &&
            line.kind !== "crew-copy" &&
            line.holder?.conversationId === conversationId &&
            line.repo === change.repo &&
            line.change === change.number,
        ),
    )?.host;
    const workspaceHost = worksInWorkspace
      ? own.find(({ kind }) => kind === "workspace")?.host
      : undefined;
    return {
      kind: "conversation",
      mateProjectId,
      ...(draftHost === undefined ? {} : { draftHost }),
      ...(workspaceHost === undefined ? {} : { workspaceHost }),
    };
  }, [addresses, inventory, source]);
  return { groupName, addresses, read, from, changes: standing.history };
}
