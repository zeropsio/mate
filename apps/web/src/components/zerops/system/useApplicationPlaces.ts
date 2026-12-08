import {
  appWorkIsReading,
  stageCoversRelease,
  type AppWorkRead,
} from "@t3tools/client-runtime/data";
/**
 * One application's places and its next release, read through the same data-layer hooks the
 * overview reads every application with, for one: the Mates' listing, the inventory's groups, the
 * application's flow (`applicationFlow`) — read into its row (`useProjectsPageRows`) — and the
 * platform's deployments, said by the overview card's own place line.
 */
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { CanonicalGroup, GroupFlow } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { projectNameInApp, type ReleaseFailure } from "@t3tools/client-runtime/zerops";
import { deployActivatedAt, type Deployment } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";

import {
  buildingOf,
  drawnChip,
  projectChips,
  stageStopChip,
  stopServing,
  type ProductionChip,
  type ReleasesAnswer,
  type StopServing,
} from "~/components/zerops/SidebarProductionChip.logic";
import { productionBuilding } from "~/components/zerops/projects/projectCard.logic";
import type { ProjectsFlowGroup } from "~/components/zerops/projects/ZeropsProjectsFlow";
import type { PlaceItem } from "./placeItem";
import { useProjectOrderOptions } from "~/zerops/projectOrderPreference";
import {
  useCompactProjectFlows,
  useStopDeploymentsShown,
  type ZeropsProjectFlow,
} from "~/zerops/projectFlows";
import { useProjectsInventory } from "~/zerops/projectsInventory";
import { useProjectsPageRows } from "~/components/zerops/projects/projectsPageRows";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { cardReady, type PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { useReleaseOffer, type ReleaseOffer } from "~/components/zerops/ZeropsReleaseVerb";
import { useAppWork } from "~/zerops/useAppWork";
import { usePlacesInOrder } from "~/zerops/usePlacesInOrder";
import type { NextReleaseInput } from "~/components/zerops/system/NextRelease";
import { nextReleaseView } from "~/components/zerops/system/NextRelease.logic";
import { usePlaceLines } from "~/components/zerops/system/usePlaceLines";

const lineId = (line: { readonly projectId: string | undefined }) => line.projectId;
const NO_LINES: ReadonlyMap<string, string | undefined> = new Map();
const NO_CHIPS: ReadonlyMap<string, ProductionChip | undefined> = new Map();
const NO_TIMES: ReadonlyMap<string, string> = new Map();
const NO_DOWN: ReadonlyMap<string, ReadonlyArray<string>> = new Map();

export interface ApplicationPlaces {
  readonly group: Pick<CanonicalGroup, "groupId" | "name" | "nameSource"> | undefined;
  /** Each Stage, then Production, in the project's one order (`projectPlaces`). Empty while unread. */
  readonly places: ReadonlyArray<PlaceLine>;
  /** Whether the organization's project listing has answered: what it names of Mates is read. */
  readonly listed: boolean;
  /** When Production took the version it serves. */
  readonly productionSince: string | undefined;
  readonly productionChip: ProductionChip | undefined;
  /** Each stage's chip, by its stop's id. */
  readonly stageChips: ReadonlyMap<string, ProductionChip | undefined>;
  readonly stageSince: ReadonlyMap<string, string>;
  /** The services the platform marks failed, by stop id. */
  readonly down: ReadonlyMap<string, ReadonlyArray<string>>;
  /** Whether the account has the app's group, including an app with no members to draw. */
  readonly groupRead: "reading" | "known" | "unavailable";
  /** `NextRelease`'s props; `null` while nothing waits for production (or it is unread). */
  readonly next: NextReleaseInput | null;
  readonly release: ReleaseOffer;
  /** The application's flow reads, for what else a page says of it; `undefined` while unread. */
  readonly flow: ZeropsProjectFlow | undefined;
  /** Its flow as the overview's row holds it (its Mates, changes, places); `undefined` while unread. */
  readonly groupFlow: GroupFlow | undefined;
  /** HQ's answer on the application's Work; `undefined` while unread. */
  readonly workAnswer: AppWorkRead["answer"];
  readonly workRows: AppWorkRead["rows"];
  readonly workReading: boolean;
}

/** The application's place lines, next release, flow reads and Work rows. */
export function useApplicationPlaces(groupId: string): ApplicationPlaces {
  const { listing } = useZeropsCandidates();
  const held = useMemo(() => heldCandidates(listing), [listing]);
  const candidates = held.rows;
  const listed = held.complete;
  const inventory = useProjectsInventory(candidates, useProjectOrderOptions());
  const groups = useMemo(
    () => inventory.groups.filter(({ group }) => group.groupId === groupId),
    [inventory.groups, groupId],
  );
  const flows = useCompactProjectFlows(useMemo(() => (groupId === "" ? [] : [groupId]), [groupId]));
  const deployments = useStopDeploymentsShown();
  const rows = useProjectsPageRows({ groups, flows, lines: NO_LINES });
  const entry = rows[0];
  const read = flows.flows.get(groupId);
  const work = useAppWork(groupId || null);
  const release = useReleaseOffer(groupId, read?.productionRelease);
  const releaseFailed = release.failed !== undefined;
  const facts = useMemo(
    () =>
      entry === undefined
        ? undefined
        : {
            read,
            ...applicationPlaceFacts({
              flow: entry.flow,
              itemOf: (stopId) => entry.stops.get(stopId)?.item,
              environments: read?.environments,
              deployments,
              releases: read,
              releaseFailed,
              untold: read?.release.untold,
            }),
          },
    [entry, read, deployments, releaseFailed],
  );
  const lines = usePlaceLines(entry?.flow, facts);
  const places = usePlacesInOrder(groupId, lines, lineId);
  const ready = entry === undefined ? undefined : cardReady(entry.flow);
  const onStage = stageCoversRelease(read);
  const next: NextReleaseInput | null =
    entry === undefined || nextReleaseView({ release, ready, onStage }).kind === "none"
      ? null
      : { release, ready, onStage };
  const groupKnown = flows.knownGroups.has(groupId);
  return {
    group: entry?.group,
    places,
    listed,
    productionSince: facts?.productionSince,
    productionChip: facts?.chip,
    stageChips: facts?.stageChips ?? NO_CHIPS,
    stageSince: facts?.stageSince ?? NO_TIMES,
    down: facts?.down ?? NO_DOWN,
    groupRead: groupKnown
      ? entry !== undefined || inventory.undrawn.includes(groupId)
        ? "known"
        : "reading"
      : flows.groupsRead || flows.readFailure !== undefined
        ? "unavailable"
        : "reading",
    next,
    release,
    flow: read,
    groupFlow: entry?.flow,
    workAnswer: work.answer,
    workRows: work.rows,
    workReading: appWorkIsReading(work),
  };
}

const UNKNOWN: StopServing = { kind: "unknown" };
const NO_UNTOLD: ReadonlyArray<string> = [];
const RELEASES_WAITING: ReleasesAnswer = { kind: "waiting" };

/**
 * HQ's answer of the releases as every chip reads it: answered only once HQ answered them; while
 * they are unread or refused, a place says only what the platform says.
 */
function releasesAnswer(
  read: Parameters<typeof applicationPlaceFacts>[0]["releases"],
): ReleasesAnswer {
  if (read?.releasesRead !== "answered") return RELEASES_WAITING;
  return {
    kind: "answered",
    failure: read.releaseFailure,
    rollbacks: new Map(
      (read.releases ?? []).flatMap(({ tag, rollbackOf }) =>
        rollbackOf === undefined ? [] : [[tag, rollbackOf] as const],
      ),
    ),
  };
}

/** A place's address carries its running deploy's activation time when available. */
export function placeActivatedAt(
  deployment: Shown<Deployment> | undefined,
  servicesDeployedAt: string | undefined,
): string | undefined {
  return deployActivatedAt(deployment) ?? servicesDeployedAt;
}

/**
 * Every place of an application, its state and line as one answer: production's chip, each
 * stage's, the stages' one chip, the services the platform marks failed by place, addresses being
 * published, the release a roll back goes back to, and when each place took what it runs. The
 * menu, Places, Overview and the place page read it; none derives a chip of its own.
 */
export function applicationPlaceFacts<T extends PlaceItem>(input: {
  /** The application's places as its flow reads them (`groupFlow`). */
  readonly flow: Pick<
    ProjectsFlowGroup<T>["flow"],
    "production" | "stages" | "creatingStages" | "main"
  >;
  /** What the platform holds for a stop, by its id; `undefined` while unread. */
  readonly itemOf: (stopId: string) => T | undefined;
  /**
   * The application's environments, each with its target: a stop's Zerops project, whose deploys
   * it runs. A stop none lists is its own item's project.
   */
  readonly environments:
    | ReadonlyArray<{
        readonly id: string;
        readonly target: { readonly kind: string; readonly projectId?: string | undefined };
      }>
    | undefined;
  readonly deployments: ReadonlyMap<string, Shown<Deployment>> | undefined;
  /** HQ's answer of the application's releases (`releasesRead`); `undefined` while unread. */
  readonly releases:
    | {
        readonly releasesRead: "unread" | "answered" | "refused";
        readonly releaseFailure?: ReleaseFailure | undefined;
        readonly releases?:
          | ReadonlyArray<{ readonly tag: string; readonly rollbackOf?: string | undefined }>
          | undefined;
      }
    | undefined;
  /** Production's last release ended without landing (`projectRelease.failed`). */
  readonly releaseFailed: boolean;
  /** Production's services whose commit cannot be told (`ZeropsReleaseOffer.untold`). */
  readonly untold: ReadonlyArray<string> | undefined;
}) {
  const { flow, itemOf } = input;
  const releases = releasesAnswer(input.releases);
  const servingOf = (item: T | undefined): StopServing =>
    item === undefined
      ? UNKNOWN
      : stopServing({
          projectStatus: item.project.status,
          services: item.services?.statuses,
          routes: (item.addresses ?? []).filter(({ state }) => state === "live"),
        });
  const downOf = (serving: StopServing) => (serving.kind === "down" ? serving.services : []);
  const deploymentsOf = (id: string) => {
    const row = input.environments?.find((environment) => environment.id === id);
    const projectId =
      row === undefined
        ? itemOf(id)?.project.id
        : row.target.kind === "zerops"
          ? row.target.projectId
          : undefined;
    return projectId === undefined ? undefined : input.deployments?.get(projectId);
  };
  const { production } = flow;
  const prodStop = "stop" in production ? production.stop : undefined;
  const prodItem = prodStop === undefined ? undefined : itemOf(prodStop.id);
  const prodDeployment = prodStop === undefined ? undefined : deploymentsOf(prodStop.id);
  const prodServing = servingOf(prodItem);
  const nameOf = (stop: { readonly id: string; readonly name: string }) =>
    projectNameInApp(itemOf(stop.id)?.project) || stop.name;
  const stages = flow.stages.map((stop) => ({
    name: nameOf(stop),
    stop,
    serving: servingOf(itemOf(stop.id)),
  }));
  const chips = projectChips({
    production,
    building: productionBuilding(production.kind, buildingOf(prodDeployment)),
    waiting: flow.main.notLive,
    waitingAtLeast: flow.main.notLiveAtLeast,
    changeCount: flow.main.releaseSummary?.changeCount,
    untold: input.untold ?? NO_UNTOLD,
    serving: prodServing,
    stages,
    stagesBeingCreated: flow.creatingStages.length > 0,
    releases,
    releaseFailed: input.releaseFailed,
  });
  const chip = drawnChip(chips.prod);
  const stageChips = new Map<string, ProductionChip | undefined>();
  const stageSince = new Map<string, string>();
  const down = new Map<string, ReadonlyArray<string>>();
  const addressPending = new Map<string, boolean>();
  if (prodStop !== undefined) down.set(prodStop.id, downOf(prodServing));
  for (const { stop, serving } of stages) {
    const item = itemOf(stop.id);
    const since = placeActivatedAt(deploymentsOf(stop.id), item?.services?.deployedAt);
    if (since !== undefined) stageSince.set(stop.id, since);
    down.set(stop.id, downOf(serving));
    const addresses = item?.addresses;
    if (addresses !== undefined)
      addressPending.set(
        stop.id,
        addresses.some(({ state }) => state === "pending"),
      );
    stageChips.set(stop.id, drawnChip(stageStopChip({ stop, serving, releases })));
  }
  const productionSince = placeActivatedAt(prodDeployment, prodItem?.services?.deployedAt);
  // The release on its way, where it is a roll back: production's line says what it goes back to.
  const rollsBackTo = chip?.rollsBackTo;
  return {
    /**
     * A place's name in the menu's rows, jump box and stages' chip: its project's name under the
     * application (a devstage's Mate name), else the name HQ's environment row carries.
     */
    nameOf,
    releases,
    chip,
    /** The stages' one chip: each stage named, in the worst state any of them is in. */
    stageChip: drawnChip(chips.stage),
    stageChips,
    stageSince,
    down,
    addressPending,
    rollsBackTo,
    productionSince,
    prodItem,
    prodStop,
  };
}
