import { useAtomValue } from "@effect/atom-react";
import {
  appPlaceStops,
  mateAddressSites,
  mateWakesDevCopiesAtom,
  mateWakesPreviewsAtom,
  placeAddressLines,
  readsAddressCopies,
  shownHqPersonFactsAtom,
  type AppAddressesInput,
  type AppPlaceAddressRead,
  type MateAddressFacts,
} from "@t3tools/client-runtime/data";
import type { VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import type { WorkCopy } from "@t3tools/client-runtime/zerops/model";
import type { GroupFlow } from "@t3tools/client-runtime/zerops";
import { crewCopyAddresses } from "@t3tools/client-runtime/zerops";
import { isZcpService } from "@t3tools/client-runtime/zerops/containerAddress";
import { servicesDown } from "@t3tools/client-runtime/zerops/platformStatus";
import {
  isPoolServiceType,
  type ZeropsTopologyView,
} from "@t3tools/client-runtime/zerops/topology";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { appAddressesRead } from "./appAddressesRead.logic";
import { useProjectsServiceValues } from "./ZeropsAccountData";
import { useMateCrewSnapshots } from "./crew/useCrew";
import { useHqAppDetailHold } from "./useHqAppDetail";
import { useMatesLeases, type MateLeasesRead } from "./useMatesLeases";
import { usePreviewStandingRead } from "./usePreviewStandingRead";
import { useCandidateHoldings, useHeldZeropsCandidates } from "./useZeropsCandidates";
import { useHqAppMateWork } from "./useZeropsMateNextStep";
import { useProjectName } from "~/zerops/projectDoor";
import { matesStopped } from "@t3tools/client-runtime/data/projections/mate";
import { useAccountOrgId, useProjection } from "./accountData";

const NO_APPS: ReadonlyArray<string> = [];
const NO_WAKERS = Atom.make("");
const NONE_STOPPED = Atom.make<Readonly<Record<string, true>>>({});

/**
 * Which of these Mates wake what they put to sleep (`mateWakesPreviews`, `mateWakesDevCopies`),
 * one subscription each.
 */
function useMatesWaking(
  projectIds: ReadonlyArray<string>,
  wakes: typeof mateWakesPreviewsAtom,
): ReadonlySet<string> {
  const held = [...new Set(projectIds)].join("\n");
  const wakersAtom = useMemo(() => {
    const ids = held === "" ? [] : held.split("\n");
    // Its value is the waking Mates' ids, joined: unchanged while no Mate's answer moves.
    return ids.length === 0
      ? NO_WAKERS
      : Atom.make((get) => ids.filter((id) => get(wakes(id))).join("\n"));
  }, [held, wakes]);
  const wakers = useAtomValue(wakersAtom);
  return useMemo(() => new Set(wakers === "" ? [] : wakers.split("\n")), [wakers]);
}

export type AppAddressesRead = "reading" | "ready" | "unavailable";

interface AddressConversation {
  readonly mateProjectId: string;
  readonly conversationId: string;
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

/**
 * Place lines need the application's deployment and route reads without the Mate holds; `held`
 * false where the menu's one listing of every application's stops holds their services.
 */
export function useAppPlaceAddresses(
  read: AppPlaceAddressRead,
  { stageTitle, formatMoment }: Pick<AddressReaders, "stageTitle" | "formatMoment">,
  held = true,
) {
  const places = usePlaceStops(read, stageTitle);
  const services = useProjectsServiceValues(
    places.flatMap(({ projectId }) => (projectId === undefined ? [] : [projectId])),
    held,
  );
  return useMemo(
    () => placeAddressLines({ places, mates: [], services, formatMoment }),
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
  const stopped = useProjection(matesStopped, useAccountOrgId(), NONE_STOPPED);
  const appId = groupRead === "known" ? groupId : undefined;
  const appIds = useMemo(() => (appId === undefined ? NO_APPS : [appId]), [appId]);
  useHqAppDetailHold(appIds);
  const standing = usePreviewStandingRead(appId);
  const inventory = useHqAppMateWork(appId);
  const mateIds = [
    ...(groupFlow?.mates ?? []).map(({ projectId }) => projectId),
    ...(conversation?.topology === undefined ? [] : [conversation.topology.project.id]),
  ];
  const holdings = useCandidateHoldings(mateIds);
  const wakers = useMatesWaking(mateIds, mateWakesPreviewsAtom);
  const devWakers = useMatesWaking(mateIds, mateWakesDevCopiesAtom);
  const mates = useMemo(() => {
    const listed = groupFlow?.mates ?? [];
    if (conversation === undefined) return listed;
    const grouped = listed.find(({ projectId }) => projectId === conversation.projectId);
    if (grouped !== undefined) return [grouped];
    const project = conversation.topology?.project;
    return project === undefined ? [] : [{ projectId: project.id, name: project.name }];
  }, [conversation, groupFlow?.mates]);
  const services = useProjectsServiceValues([
    ...mates.map(({ projectId }) => projectId),
    ...stops.flatMap(({ projectId }) => (projectId === undefined ? [] : [projectId])),
  ]);
  const mateFacts = useMemo(() => {
    const topology = conversation?.topology;
    return mates.flatMap(({ projectId, name }) => {
      const row = candidates.find(({ project }) => project.id === projectId);
      const held = holdings.get(projectId);
      if (row === undefined && topology === undefined) return [];
      const mate: MateAddressFacts & { readonly name: string } = {
        projectId,
        name,
        routes:
          held?.addresses?.filter(({ state }) => state === "live") ??
          topology?.services.flatMap((service) =>
            service.group === "infrastructure"
              ? []
              : service.routes.map((route) => ({ ...route, service: service.hostname })),
          ),
        hostnames: held?.services?.hostnames ?? topology?.services.map(({ hostname }) => hostname),
        controlPlane: services[projectId]?.find(isZcpService)?.name ?? row?.service?.name,
        pools:
          held?.services?.pools ??
          topology?.services.flatMap(({ hostname, type }) =>
            isPoolServiceType(type) ? [hostname] : [],
          ),
        leases: undefined,
        poolPairs: undefined,
        repositories: standing.repositories,
        yourApp: {
          runs: standing.projects?.find((project) => project.projectId === projectId)?.mate?.runs
            ?.runs,
          changes: standing.changes,
          history: standing.history,
        },
        wakesPreviews: wakers.has(projectId),
        wakesDevCopies: devWakers.has(projectId),
      };
      return [
        {
          mate,
          sitesReadLeases: readsAddressCopies(mate),
        },
      ];
    });
  }, [candidates, conversation, devWakers, holdings, mates, services, standing, wakers]);
  const copies = useMatesLeases(
    (conversation === undefined ? mateFacts : [])
      .filter(({ sitesReadLeases }) => sitesReadLeases)
      .map(({ mate }) => mate),
  );
  const crews = useMateCrewSnapshots(mateFacts.map(({ mate }) => mate.projectId));
  const { addresses, placeVersions, browserAddresses } = useMemo(() => {
    const mates = mateFacts.map(({ mate, sitesReadLeases }) => {
      const observedCopies =
        conversation === undefined ? copies[mate.projectId] : conversation.copies;
      const crew = crews.get(mate.projectId);
      const activeVersions = new Map(
        services[mate.projectId]?.flatMap(({ name, activeAppVersion }) =>
          activeAppVersion == null ? [] : [[name, activeAppVersion] as const],
        ),
      );
      const { sites, drafts, devs } = mateAddressSites({
        ...mate,
        ...(sitesReadLeases || conversation !== undefined ? observedCopies : undefined),
      });
      const identity = { projectId: mate.projectId, name: mate.name };
      return {
        ...identity,
        mine: people[mate.projectId]?.mine === true,
        ...(stopped[mate.projectId] === true ? { stopped: true as const } : {}),
        sites,
        drafts,
        devs,
        copies: observedCopies?.copies,
        crewCopies:
          crew === undefined
            ? []
            : crewCopyAddresses(
                identity,
                {
                  ...crew,
                  routes: mate.routes ?? [],
                  down: servicesDown(services[mate.projectId] ?? []),
                },
                inventory[mate.projectId]?.work,
              ),
        deployments: new Map(
          [...activeVersions].flatMap(([service, version]) =>
            version.id === undefined ? [] : [[service, version.id] as const],
          ),
        ),
      };
    });
    const { addresses, versions, browserAddresses } = placeAddressLines({
      places: stops,
      mates,
      services,
      formatMoment,
    });
    return { addresses, browserAddresses, placeVersions: versions };
  }, [
    formatMoment,
    conversation,
    copies,
    crews,
    inventory,
    mateFacts,
    people,
    services,
    stopped,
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
            routesRead: mateFacts.every(({ mate }) => mate.routes !== undefined),
            readsCopies: mateFacts.some(({ sitesReadLeases }) => sitesReadLeases),
            copies: conversation.copies?.copies.state,
          },
        }),
  });
  /** Its Mate's copies that hold a change, whether their Drafts run or sleep. */
  const workCopies = useMemo<ReadonlyArray<WorkCopy>>(
    () =>
      source === undefined
        ? []
        : (inventory[source.mateProjectId]?.work.lines ?? []).flatMap((line) =>
            line.kind !== "helper" && line.kind !== "crew-copy" && line.change !== undefined
              ? [
                  {
                    name: line.path?.split("/").findLast(Boolean) ?? line.alias ?? line.host,
                    change: line.change,
                    held: line.holder?.conversationId === source.conversationId,
                  },
                ]
              : [],
          ),
    [inventory, source],
  );
  const from = useMemo<VersionsFrom>(() => {
    if (source === undefined) return { kind: "application" };
    const { mateProjectId } = source;
    const own = addresses.filter((row) => row.mate?.projectId === mateProjectId && row.open);
    const draftKey = own.find(
      ({ kind, change }) =>
        kind === "draft" &&
        change !== undefined &&
        workCopies.some((copy) => copy.held && copy.change === change.number),
    )?.key;
    return {
      kind: "conversation",
      mateProjectId,
      ...(draftKey === undefined ? {} : { draftKey }),
    };
  }, [addresses, source, workCopies]);
  return {
    groupName,
    addresses,
    read,
    from,
    workCopies,
    changes: standing.history,
    browserAddresses,
    placeVersions,
  };
}
