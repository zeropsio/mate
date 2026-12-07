/**
 * The project's places' facts from their owners, for `projectPlaces`: the places and Drafts from
 * the address list (`appAddresses`), each place's state from its chip, the release from the
 * application's work (`HqWork.release`), what a version carried and what waits from its rows.
 */
import type { AppWorkRead, AppWorkRow } from "@t3tools/client-runtime/data";
import {
  isPlatformSubdomain,
  offered,
  rollBackTarget,
  type AppAddress,
  type GroupFlow,
} from "@t3tools/client-runtime/zerops";
import { activeStopVersion } from "@t3tools/client-runtime/zerops/groupFlow";
import { PROJECT_PLACES_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type {
  PlaceAddress,
  PlaceChange,
  PlaceUp,
  ProductionFacts,
  ProjectPlacesInput,
  StageFacts,
  WorkPlaceFacts,
} from "@t3tools/client-runtime/zerops/work/projectPlaces";
import { waitingRelease } from "@t3tools/client-runtime/zerops/work/projectPlaces";

import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import type { ProductionChip } from "./SidebarProductionChip.logic";

export interface ProjectPlacesReads {
  readonly groupFlow: GroupFlow | undefined;
  readonly flow: ZeropsProjectFlow | undefined;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly productionChip: ProductionChip | undefined;
  readonly stageChips: ReadonlyMap<string, ProductionChip | undefined>;
  /** The services the platform marks failed, by stop id. */
  readonly down: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly work: Pick<AppWorkRead, "answer" | "rows">;
  /** How far the release going out is, as its steps stand (`releaseMeterOf`). */
  readonly releaseMeter?: { readonly done: number; readonly total: number } | null | undefined;
  /** Whether a Mate is the reader's own: its Drafts stand as rows, the rest fold. */
  readonly own: (mateProjectId: string) => boolean;
}

/** The facts `projectPlaces` answers from; `undefined` while the application is unread. */
export function projectPlacesFacts(reads: ProjectPlacesReads): ProjectPlacesInput | undefined {
  const { groupFlow, flow, addresses, productionChip, stageChips, down, work, own, releaseMeter } =
    reads;
  if (groupFlow === undefined) return undefined;
  const mates = new Map(groupFlow.mates.map((mate) => [mate.projectId, mate.name]));
  const projectOf = (stopId: string) => {
    const target = flow?.environments.find(({ id }) => id === stopId)?.target;
    return target?.kind === "zerops" ? target.projectId : stopId;
  };
  const placeAddresses = (stopId: string, failed: ReadonlyArray<string>) =>
    addresses
      .filter((address) => address.environmentId === stopId)
      .map((address) => placeAddress(address, failed));
  const changeOf = (row: AppWorkRow): PlaceChange => {
    const name = row.mate == null ? undefined : mates.get(row.mate);
    return {
      key: row.key,
      title: row.title,
      by:
        row.mate == null || name === undefined
          ? { kind: "git", name: PROJECT_PLACES_WORDS.git }
          : { kind: "mate", projectId: row.mate, name },
    };
  };
  const rows = [...work.rows.values()];

  const prod = groupFlow.production;
  let production: ProductionFacts | undefined;
  if (prod.kind === "outside") {
    production = {
      projectId: undefined,
      up: "answers",
      serves: undefined,
      outside: true,
      addresses: [],
      carried: [],
    };
  } else if ("stop" in prod && prod.stop.git === undefined) {
    const failed = down.get(prod.stop.id) ?? [];
    const serves = productionChip?.version;
    const failure = flow?.releaseFailure;
    production = {
      projectId: projectOf(prod.stop.id),
      up: chipUp(productionChip),
      serves,
      release:
        productionChip?.state === "releasing" && productionChip.next !== undefined
          ? {
              kind: "going",
              tag: productionChip.next,
              ...(releaseMeter == null ? {} : { done: releaseMeter.done, of: releaseMeter.total }),
            }
          : productionChip?.state === "failed" && failure !== undefined
            ? { kind: "failed", tag: failure.tag }
            : undefined,
      failed,
      rollBackTo: flow?.releasesKnown === true ? rollBackTarget(flow.releases) : undefined,
      addresses: placeAddresses(prod.stop.id, failed),
      carried:
        serves === undefined
          ? []
          : rows.filter((row) => row.state === "live" && row.liveTag === serves).map(changeOf),
    };
  }

  const stages: ReadonlyArray<StageFacts> = groupFlow.stages
    .filter((stop) => stop.git === undefined)
    .map((stop) => ({
      key: stop.id,
      name: stop.name,
      main: stop.source === "main" || groupFlow.stages.length === 1,
      projectId: projectOf(stop.id),
      up: chipUp(stageChips.get(stop.id)),
      runs: activeStopVersion(stop)?.label,
      addresses: placeAddresses(stop.id, down.get(stop.id) ?? []),
    }));

  const next = waitingRelease(work.answer?.release);

  return {
    production,
    stages,
    release: next === undefined ? undefined : { tag: next.tag, count: next.carries.length },
    waiting: (next?.carries ?? []).flatMap((key) => {
      const row = work.rows.get(key);
      return row === undefined ? [] : [changeOf(row)];
    }),
    works: workFacts(addresses, rows, own),
  };
}

/** A place's mark by its chip: down, stopped, nothing deployed, else it answers. */
function chipUp(chip: ProductionChip | undefined): PlaceUp {
  switch (chip?.state) {
    case "down":
      return "down";
    case "stopped":
      return "stopped";
    case "empty":
    case "creating":
      return "none";
    default:
      return "answers";
  }
}

function placeAddress(address: AppAddress, failed: ReadonlyArray<string>): PlaceAddress {
  const service = address.part ?? address.host;
  return {
    key: address.key,
    url: address.url,
    host: address.host,
    service,
    ownDomain: !isPlatformSubdomain(address.url),
    up: failed.includes(service)
      ? "down"
      : address.answers === "stopped"
        ? "stopped"
        : offered(address)
          ? "answers"
          : "none",
  };
}

/**
 * Each Mate's open changes that have a Draft or Preview address, one per change: their addresses,
 * title and build from the work row, at the stop HQ's Work stands them.
 */
function workFacts(
  addresses: ReadonlyArray<AppAddress>,
  rows: ReadonlyArray<AppWorkRow>,
  own: (mateProjectId: string) => boolean,
): ReadonlyArray<WorkPlaceFacts> {
  const works = new Map<string, AppAddress[]>();
  for (const address of addresses) {
    if (address.place !== "draft" && address.place !== "preview") continue;
    if (address.mate === undefined || address.change === undefined) continue;
    // A Draft tried on its Mate's Preview is one work at both addresses.
    const key = `${address.mate.projectId}:${address.change.repo}:${address.change.number}`;
    works.set(key, [...(works.get(key) ?? []), address]);
  }
  return [...works].flatMap(([key, all]) => {
    const [first] = all;
    if (first === undefined) return [];
    const { mate, change } = first;
    if (mate === undefined || change === undefined) return [];
    const row = rows.find(
      (candidate) =>
        candidate.change?.repo === change.repo && candidate.change.number === change.number,
    );
    // A merged, live or dropped change's address no longer stands for work in review or progress.
    if (
      row !== undefined &&
      (row.state === "merged" || row.state === "live" || row.state === "ended")
    )
      return [];
    // Where it stands is HQ's verdict, as the Board and the Mate's bar light it: on the Preview a
    // Draft is only being tried, and it is In review once checked.
    const stop = row?.state === "checked" ? 2 : 1;
    const draft = all.find(({ place }) => place === "draft");
    const onPreview = all.some(({ place }) => place === "preview");
    const placeAddresses = all.map((address) => placeAddress(address, []));
    const ups = placeAddresses.map(({ up }) => up);
    return [
      {
        key,
        stop,
        own: own(mate.projectId),
        mate,
        number: change.number,
        title: row?.title ?? first.tab,
        up: ups.includes("answers")
          ? "answers"
          : ups.length > 0 && ups.every((up) => up === "stopped")
            ? "stopped"
            : "none",
        build:
          !onPreview || row === undefined
            ? undefined
            : row.failed.includes("preview")
              ? "failed"
              : row.busy.includes("preview")
                ? "going"
                : undefined,
        service: (draft ?? first).part,
        addresses: placeAddresses,
      } satisfies WorkPlaceFacts,
    ];
  });
}

/** What a narrowed popover shows: one place (Production, or one stage), or one Mate's work. */
export type PlacesNarrowing =
  | { readonly kind: "production" }
  | { readonly kind: "stage"; readonly projectId: string }
  | { readonly kind: "mate"; readonly mateProjectId: string };

/** The places narrowed to one place or one Mate; a Mate's work stands as its own rows. */
export function narrowPlaces(
  facts: ProjectPlacesInput,
  narrowing: PlacesNarrowing,
): ProjectPlacesInput {
  switch (narrowing.kind) {
    case "production":
      return { ...facts, stages: [], works: [] };
    case "stage":
      return {
        ...facts,
        production: undefined,
        stages: facts.stages.filter(
          ({ key, projectId }) => key === narrowing.projectId || projectId === narrowing.projectId,
        ),
        works: [],
      };
    case "mate":
      return {
        ...facts,
        production: undefined,
        stages: [],
        works: facts.works
          .filter(({ mate }) => mate.projectId === narrowing.mateProjectId)
          .map((work) => ({ ...work, own: true })),
      };
  }
}
