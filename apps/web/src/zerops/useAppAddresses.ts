import { useAtomValue } from "@effect/atom-react";
import { shownHqPersonFactsAtom } from "@t3tools/client-runtime/data";
import type {
  AppAddressesInput,
  AppPlaceAddressRead,
  GroupFlow,
  MateAddressFacts,
  MateAddressSite,
  VersionsFrom,
} from "@t3tools/client-runtime/zerops";
import {
  appAddresses,
  appPlaceStops,
  crewCopyAddresses,
  mateAddressSites,
  offered,
  readsAddressCopies,
  versionRunsOf,
} from "@t3tools/client-runtime/zerops";
import { placeVersionLines } from "@t3tools/client-runtime/zerops/placeVersion";
import { namedAddress, namedPlaceVersion } from "@t3tools/client-runtime/zerops/work/placeLine";
import { candidateContainerRuns } from "@t3tools/client-runtime/zerops/candidates";
import {
  isPoolServiceType,
  type ZeropsTopologyView,
} from "@t3tools/client-runtime/zerops/topology";
import { useMemo } from "react";

import { appAddressesRead } from "./appAddressesRead.logic";
import { useProjectsServiceValues } from "./ZeropsAccountData";
import { useMateCrewSnapshots } from "./crew/useCrew";
import { useHqAppDetailHold } from "./useHqAppDetail";
import { useMatesLeases, type MateLeasesRead } from "./useMatesLeases";
import { usePreviewStandingRead } from "./usePreviewStandingRead";
import { usePublishedRunVersions } from "./useRunVersion";
import { useHeldZeropsCandidates } from "./useZeropsCandidates";
import { useHqAppMateWork } from "./useZeropsMateNextStep";
import { useProjectName } from "~/zerops/projectDoor";

const NO_APPS: ReadonlyArray<string> = [];

export type AppAddressesRead = "reading" | "ready" | "unavailable";

export interface AddressConversation {
  readonly mateProjectId: string;
  readonly conversationId: string;
}

export interface AppMateAddressRead {
  readonly sites: ReadonlyArray<MateAddressSite>;
  readonly routesRead: boolean;
  /** The Mate's open Drafts (`mateAddressSites`), `undefined` while HQ's history is unread. */
  readonly drafts: ReturnType<typeof mateAddressSites>["drafts"] | undefined;
  readonly yourApp: MateAddressFacts["yourApp"];
  readonly runs: ReturnType<typeof versionRunsOf>;
}

interface ApplicationRead extends AppPlaceAddressRead {
  readonly groupRead: "reading" | "known" | "unavailable";
  readonly groupFlow: Pick<GroupFlow, "mates" | "stages" | "production"> | undefined;
}

interface AddressReaders {
  readonly stageTitle: (name: string) => string;
  readonly formatMoment: AppAddressesInput["formatMoment"];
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
  { stageTitle, formatMoment }: Pick<AddressReaders, "stageTitle" | "formatMoment">,
) {
  const places = usePlaceStops(read, stageTitle);
  const services = useProjectsServiceValues(
    places.flatMap(({ projectId }) => (projectId === undefined ? [] : [projectId])),
  );
  return useMemo(
    () => ({
      addresses: appAddresses({ places, mates: [], services, formatMoment }).map(namedAddress),
      versions: placeVersionLines(places, formatMoment).map(namedPlaceVersion),
    }),
    [places, services, formatMoment],
  );
}

/** Sites and the Versions bar share the application and Mate address read. */
export function useAppAddresses(
  groupId: string | undefined,
  application: ApplicationRead,
  { stageTitle, formatMoment }: AddressReaders,
  { conversation, from: source }: AddressContext = {},
) {
  const { groupFlow, groupRead } = application;
  const groupName = useProjectName(groupId);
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
            : [{ projectId: topology.project.id, name: topology.project.name }];
    return mates.flatMap(({ projectId, name }) => {
      const row = candidates.find(({ project }) => project.id === projectId);
      if (row === undefined && topology === undefined) return [];
      const mate: MateAddressFacts & { readonly name: string } = {
        projectId,
        name,
        routes:
          row?.addresses?.filter(({ state }) => state === "live") ??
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
          sitesReadLeases: readsAddressCopies(mate),
          containerRuns: row !== undefined && candidateContainerRuns(row),
        },
      ];
    });
  }, [candidates, conversation, groupFlow?.mates, standing]);
  const copies = useMatesLeases(
    (conversation === undefined ? mateFacts : [])
      .filter(({ sitesReadLeases, containerRuns }) => sitesReadLeases || containerRuns)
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
  const { addresses, mateReads, placeVersions, browserAddresses } = useMemo(() => {
    const mateReads = new Map<string, AppMateAddressRead>();
    const mates = mateFacts.map(({ mate, sitesReadLeases }) => {
      const observedCopies =
        conversation === undefined ? copies[mate.projectId] : conversation.copies;
      const crew = crews.get(mate.projectId);
      const activeVersions = new Map(
        services[mate.projectId]?.flatMap(({ name, activeAppVersion }) =>
          activeAppVersion == null ? [] : [[name, activeAppVersion] as const],
        ),
      );
      const { sites, drafts } = mateAddressSites({
        ...mate,
        ...(sitesReadLeases || conversation !== undefined ? observedCopies : undefined),
        activeVersions,
      });
      const versionRuns = runs.get(mate.projectId);
      mateReads.set(mate.projectId, {
        sites,
        routesRead: mate.routes !== undefined,
        drafts: mate.yourApp?.history === undefined ? undefined : drafts,
        yourApp: mate.yourApp,
        runs: versionRuns,
      });
      const identity = { projectId: mate.projectId, name: mate.name };
      return {
        ...identity,
        mine: people[mate.projectId]?.mine === true,
        sites,
        drafts,
        copies: observedCopies?.copies,
        runs: versionRuns,
        crewCopies:
          crew === undefined
            ? []
            : crewCopyAddresses(
                identity,
                { ...crew, routes: mate.routes ?? [] },
                inventory[mate.projectId]?.work,
              ),
        deployments: new Map(
          [...activeVersions].flatMap(([service, version]) =>
            version.id === undefined ? [] : [[service, version.id] as const],
          ),
        ),
      };
    });
    const addresses = appAddresses({
      places: stops,
      mates,
      runVersions,
      services,
      formatMoment,
    }).map(namedAddress);
    return {
      addresses,
      // What a conversation's browser shows and its panel tab names: the application's addresses,
      // then the crew's copies at hosts not already among them.
      browserAddresses: [
        ...addresses,
        ...mates
          .flatMap(({ crewCopies }) => crewCopies)
          .filter(({ host }) => !addresses.some((address) => address.host === host)),
      ],
      placeVersions: placeVersionLines(stops, formatMoment).map(namedPlaceVersion),
      mateReads,
    };
  }, [
    formatMoment,
    conversation,
    copies,
    crews,
    inventory,
    mateFacts,
    people,
    runs,
    runVersions,
    services,
    stops,
  ]);
  const read = appAddressesRead({
    groupId,
    groupRead,
    detailReading: standing.detailReading,
    ...(conversation === undefined
      ? {}
      : {
          conversation: {
            topologyRead: conversation.topology !== undefined,
            readsCopies: mateFacts.some(({ sitesReadLeases }) => sitesReadLeases),
            copies: conversation.copies?.copies.state,
          },
        }),
  });
  const from = useMemo<VersionsFrom>(() => {
    if (source === undefined) return { kind: "application" };
    const { mateProjectId, conversationId } = source;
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
    return {
      kind: "conversation",
      mateProjectId,
      ...(draftHost === undefined ? {} : { draftHost }),
    };
  }, [addresses, inventory, source]);
  return {
    groupName,
    addresses,
    read,
    from,
    changes: standing.history,
    browserAddresses,
    placeVersions,
    mateReads,
    runVersions,
  };
}
