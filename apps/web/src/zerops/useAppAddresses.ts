import { useAtomValue } from "@effect/atom-react";
import { shownHqPersonFactsAtom } from "@t3tools/client-runtime/data";
import type {
  AppAddressesInput,
  GroupFlow,
  GroupFlowAddress,
  VersionsFrom,
} from "@t3tools/client-runtime/zerops";
import { appAddresses, offered } from "@t3tools/client-runtime/zerops";
import { stageAddressVersion } from "@t3tools/client-runtime/zerops/mateAddresses";
import type { YourAppRead } from "@t3tools/client-runtime/zerops/yourAppHas";
import { useMemo } from "react";

import { useProjectsServiceValues } from "./ZeropsAccountData";
import type { ZeropsProjectFlow } from "./projectFlows";
import { useHqAppDetailHold } from "./useHqAppDetail";
import { useMatesLeases, type MateLeasesRead } from "./useMatesLeases";
import { usePreviewStandingRead } from "./usePreviewStandingRead";
import { useHeldZeropsCandidates, type ZeropsCandidatePresentation } from "./useZeropsCandidates";
import { useHqAppMateWork } from "./useZeropsMateNextStep";

const NO_APPS: ReadonlyArray<string> = [];

export type AppAddressesRead = "reading" | "ready" | "unavailable";

export interface AddressConversation {
  readonly mateProjectId: string;
  readonly conversationId: string;
  readonly worksInWorkspace?: true;
}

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

/** Holds application and Mate evidence for a fresh window opened outside the menu or chat. */
export function useAppAddresses(
  groupId: string,
  { groupFlow, groupName, groupRead, places, productionSince, flow }: ApplicationRead,
  { readsLeases, sitesOf, stageTitle, addressTime }: AddressReaders,
  conversation?: AddressConversation,
) {
  const candidates = useHeldZeropsCandidates();
  const people = useAtomValue(shownHqPersonFactsAtom);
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
        mine: people[mate.projectId]?.mine === true,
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
    people,
    places,
    productionSince,
    services,
    sitesOf,
    stageTitle,
    standing.history,
  ]);
  const read: AppAddressesRead =
    groupRead === "unavailable"
      ? "unavailable"
      : groupRead === "reading" || standing.detailReading
        ? "reading"
        : "ready";
  const reports = useHqAppMateWork(conversation === undefined ? undefined : groupId);
  const from = useMemo<VersionsFrom>(() => {
    if (conversation === undefined) return { kind: "application" };
    const { mateProjectId, conversationId, worksInWorkspace } = conversation;
    const lines = reports[mateProjectId]?.work.lines;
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
  }, [addresses, conversation, reports]);
  return { groupName, addresses, read, from };
}
