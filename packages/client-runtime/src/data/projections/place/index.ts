/**
 * A place's door: the one module a surface imports for an answer about one place (Dev, a Stage or
 * Production) of an application. Each export answers one question by the place's key and reads its
 * own inputs; what it is made of stays in this directory.
 *
 * @module data/projections/place
 */
import type { ServiceContainers } from "@t3tools/shared/hqRelease";

import type { CanonicalHqEnvironment } from "../../../zerops/hq/environments.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { inventoryTopology } from "../inventoryTopology.ts";
import type { PlatformAccessKey } from "../platformAccess.ts";
import type { ServiceStatus } from "../../../zerops/platformStatus.ts";
import type { ZeropsServiceUsage } from "../../../zerops/topology.ts";
import { appDeliveriesDemand } from "../../families/hqAppDeliveries.ts";
import { hqAppsScope } from "../../families/hqNavigation.ts";
import { usageOwnerOf } from "../../families/usage.ts";
import type { DetailDemand } from "../../demand.ts";
import type { ProjectKey } from "../processes.ts";
import type { PlaceAddresses, PlaceDoor } from "../../../zerops/placeAddresses.ts";
import { settingsAccess } from "../settingsAccess.ts";
import { applicationsReads, type ApplicationFlowKey } from "../applicationFlow.ts";
import { addressesOfPlace } from "./applicationPlaces.ts";
import { writesOfPlace, type PlaceWrites } from "./placeWrites.ts";
import { placeAnswersOf } from "./placeAnswers.ts";
import { productionPlaceOf, zeropsEnvironments } from "./productionPlace.ts";
import { placeLineOf, type PlaceLineRead } from "./placeLine.ts";
import { placeRowsOfApplication, type PlaceRowsKey, type PlaceRowsRead } from "./placeRows.ts";
import { placeReadersOf } from "./placeReaders.ts";
import { gitProductionOf } from "./gitProduction.ts";
import type { ProductionStandingInput } from "../../../zerops/work/placeLine.ts";
import type { FlowReleaseRow } from "../../../zerops/release.ts";
import type { ZeropsOrganization } from "../../../zerops/api/account.ts";
import {
  olderReleasesIn,
  type OlderReleases,
  type OlderReleasesAsk,
  type OlderReleasesKey,
} from "./olderReleases.ts";
import { mateServicesOf, placeResourcesOf } from "./placeServices.ts";
import { spendOfPlace, spendTotalsOfPlaces, type PlacesKey } from "./placeSpend.ts";

export type {
  PlaceRowRead,
  PlaceRowAction,
  PlaceRowAddress,
  PlaceRowsRead,
  PlaceRowsKey,
  PlaceAsker,
  StateTone,
  PlaceStateWord,
} from "./placeRows.ts";
export type { OlderReleases, OlderReleasesAsk } from "./olderReleases.ts";
/**
 * `place.addresses` in the words every answer about them is made of: an address and where it
 * stands, a place's addresses, domains, ports, IPs and the DNS records a domain needs.
 */
export type {
  AddressDomain,
  AddressKind,
  AddressPlace,
  AddressTarget,
  Answers,
  AppAddress,
  DirectPort,
  DnsRecord,
  DomainDns,
  DomainFace,
  PlaceAddresses,
  PlaceDoor,
  PlaceIps,
  PlaceVersionLine,
  PreviewSleep,
  PublicAddress,
  PublicAddressState,
  ServicePortChoice,
  VersionsFrom,
  ZeropsAddress,
} from "../../../zerops/placeAddresses.ts";
/** Two spellings of one address compare equal: the one comparison the DNS verdicts use. */ export type {
  ChipLabel,
  ChipState,
  PlaceLineFacts,
  PlaceLineRead,
  ProductionChip,
  ReleasesAnswer,
  StopServing,
} from "./placeLine.ts";

/** One service of a place and its share of what the place cost over the last 30 days. */
export interface ServiceSpend {
  readonly serviceId: string;
  /** The service owner's name for it. */
  readonly name: string;
  /** Whether it is the project's core, the system service the place's topology leaves out. */
  readonly core: boolean;
  /** Its whole cents of the place's `totalCents`. */
  readonly cents: number;
}

/**
 * What a place cost, in whole cents a surface says as they are: the total rounded once, and its
 * parts given their cents by largest remainder, so the parts as shown add up to the total as shown.
 */
export type PlaceSpendRead =
  | { readonly kind: "reading" }
  | { readonly kind: "unknown" }
  | {
      readonly kind: "read";
      /** What the place cost: the services' cents and `otherCents` add up to it. */
      readonly totalCents: number;
      /**
       * The place's services in the owner's order; `undefined` while the owner has not listed them
       * or withholds them, when the total stands alone.
       */
      readonly services: ReadonlyArray<ServiceSpend> | undefined;
      /** What the place cost outside the services its owner lists: services gone since and rows with no service. */
      readonly otherCents: number;
    };

/** What a place's line says of the place itself: the key a URL names it by, and what it is built from. */
export interface PlaceAnswer {
  /**
   * `place.key`: its Zerops project, else HQ's environment id. Every door that opens one of the
   * place's pages writes it and every page reads its place by it; HQ's environment id is never the
   * Zerops project's.
   */
  readonly key: string;
  /**
   * A Stage built from a branch: the branch its version row names, with the repositories it builds
   * from where it builds from several.
   */
  readonly source: string | undefined;
}

/** An application's places as their lines say them: its Production, and each Stage by HQ's id. */
export interface PlaceAnswersRead {
  readonly production: PlaceAnswer | undefined;
  readonly stages: Readonly<Record<string, PlaceAnswer>>;
}

/**
 * `place.key`, `place.version`'s source · HQ's environments of the application and its
 * repositories · each place's key, and for a Stage deployed to a Zerops project the branch it is
 * built from, with the project's repositories where it builds from several; empty until HQ told
 * the environments.
 */
export const placeAnswers: Projection<
  { readonly orgId: string; readonly appId: string },
  PlaceAnswersRead
> = {
  name: "placeAnswers",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: placeAnswersOf,
  equals: sameValue,
};

/** A Stage or Production, as HQ's environment names its tier. */
export type PlaceKind = CanonicalHqEnvironment["tier"];

/**
 * `place.kind` of a Zerops project · HQ's environments of the organization's applications · Stage
 * or Production, as the HQ environment that targets the project names it; `null` for any other
 * project, and before HQ says. With `productionPlace`, the place directory's tier answers beside an application's flow (`groupFlow`).
 */
export const placeKind: Projection<
  { readonly orgId: string; readonly projectId: string },
  PlaceKind | null
> = {
  name: "placeKind",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    for (const appId of read.members(hqAppsScope(orgId)).ids) {
      const found = zeropsEnvironments(read, orgId, appId).find(
        ({ target }) => target.kind === "zerops" && target.projectId === projectId,
      );
      if (found !== undefined) return found.tier;
    }
    return null;
  },
  equals: sameValue,
};

/**
 * What a service row's mark draws, in Dev and in every band: a Mate's own parts (its computer, its
 * Draft pools) by what they are, every other service by its kind, the project's core by its own.
 */
export type ServiceMark = "computer" | "pool" | "runtime" | "static" | "data" | "storage" | "core";

/** A service as a place's band names it: its hostname, the mark of its kind and its type's words. */
export interface PlaceService {
  readonly serviceId: string;
  readonly hostname: string;
  readonly mark: ServiceMark;
  readonly type: string;
  /** The platform says it is stopped: it runs no container, and its row's mark says so. */
  readonly stopped: boolean;
}

/** A place's resources: `waiting` while its use is read, else each metered service and the total. */
export type PlaceResources =
  | { readonly kind: "waiting"; readonly services: ReadonlyArray<PlaceService> }
  | {
      readonly kind: "known";
      readonly services: ReadonlyArray<
        PlaceService & {
          readonly usage: ZeropsServiceUsage;
          /** How many containers it runs, of its range or as HA; none while it is stopped. */
          readonly scaling: string | undefined;
          /** It is set to run one container at most. */
          readonly single?: boolean;
          /** Its last day of use, hour by hour; none before that read answers. */
          readonly trend?: ServiceTrend | undefined;
        }
      >;
      readonly total: ZeropsServiceUsage;
    };

/**
 * One service of a Mate's own project as its block in Dev lists it. Its name reads a Mate's parts
 * by what they are ("Mate computer", "Draft pool", "Preview", with their part's name where it has
 * several), every other service by its hostname; its kind says "zcp · Zerops Control Plane".
 */
export interface MateService {
  readonly serviceId: string;
  readonly hostname: string;
  readonly name: string;
  readonly mark: ServiceMark;
  /** Its hostname and type. */
  readonly kind: string;
  /** The platform says it is stopped: it runs no container, and its row's mark says so. */
  readonly stopped: boolean;
  /** Zerops' own word of it, which `serviceStands` reads. */
  readonly status: ServiceStatus;
  /** How many containers it runs of what it may; none while it is stopped. */
  readonly scaling: string | undefined;
  /** Its CPU, RAM and Disk, `waiting` while they are read; none where nobody read them. */
  readonly usage: ZeropsServiceUsage | "waiting" | undefined;
  /** What it used of each over the last day, hour by hour, oldest first; none before that read. */
  readonly trend?: ServiceTrend | undefined;
}

/** A service's CPU, RAM and Disk used over the last day, one figure an hour, oldest first. */
export interface ServiceTrend {
  readonly cores: ReadonlyArray<number>;
  readonly memoryGb: ReadonlyArray<number>;
  readonly diskGb: ReadonlyArray<number>;
}

/** A place's current use, read while a surface draws its services. */
const usageDemand = (
  _read: ProjectionReads,
  { orgId, projectId }: PlatformAccessKey,
): ReadonlyArray<DetailDemand> => [{ family: "usage", ownerId: usageOwnerOf(orgId, projectId) }];

/**
 * `place.services`, `place.resources` · the place's Zerops project (its services, their use and
 * its last day held while drawn) · what runs in a Stage's or Production's project and what each
 * metered service uses, with the place's total; `waiting` while the use is read, none where the project or its use
 * could not be read. A service with no usage read has no meter.
 */
export const placeServices: Projection<PlatformAccessKey, PlaceResources | undefined> = {
  name: "placeServices",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, key) => placeResourcesOf(read.derived(inventoryTopology, key)),
  equals: sameValue,
  // A place's list draws each service's last day beside what it holds now.
  demand: (read, key) => [
    ...usageDemand(read, key),
    { family: "usageHistory", ownerId: usageOwnerOf(key.orgId, key.projectId) },
  ],
};

/**
 * `place.services` for Dev · a Mate's own Zerops project, its use held while drawn · the services
 * of one Mate's block in Dev, in the application's order (its computer, its Draft pools, its
 * Previews, the rest), each named by what it is, with its scaling and its use; none while the
 * project is unread or refused.
 */
export const mateServices: Projection<PlatformAccessKey, ReadonlyArray<MateService> | undefined> = {
  name: "mateServices",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, key) => mateServicesOf(read.derived(inventoryTopology, key)),
  equals: sameValue,
  // Its list draws each service's last day beside what it holds now.
  demand: (read, key) => [
    ...usageDemand(read, key),
    { family: "usageHistory", ownerId: usageOwnerOf(key.orgId, key.projectId) },
  ],
};

/**
 * `place.spend` · billing's read of the place's Zerops project, held while it is drawn · what the
 * place cost over the last 30 days and each of its services' share, in the service owner's order
 * and names, in whole cents whose parts add up to the total; unknown, never zero, where billing
 * refused, failed or answered in part.
 */
export const placeSpend: Projection<ProjectKey, PlaceSpendRead> = spendOfPlace;

/**
 * `place.spend` of several places · billing's read of each place's Zerops project, held while it is
 * drawn · each place's total in whole cents by its Zerops project, the figure its own services add
 * up to (`placeSpend`); a place whose cost is not known has none.
 */
export const placeSpendTotals: Projection<
  PlacesKey,
  Readonly<Record<string, number>>
> = spendTotalsOfPlaces;

/** One Git Stage's readers: why HQ could not read them, else each repository's line by its name. */
export interface StageReaders {
  readonly failed: string | undefined;
  readonly repositories: Readonly<Record<string, string>>;
}

/** The Git Stages whose readers a surface shows, in one application. */
export interface PlaceReadersKey {
  readonly orgId: string;
  readonly appId: string;
  readonly stageIds: ReadonlyArray<string>;
}

export interface PlaceReaders {
  /** Each Stage's readers; none while HQ's answer is read or withheld from the reader. */
  readonly stages: Readonly<Record<string, StageReaders | undefined>>;
  /** Each repository's line across the Stages, as Code's rows name it. */
  readonly repositories: Readonly<Record<string, string>>;
}

/**
 * `place.readers` · HQ's access answer for the application's Git Stages (the surface demands it
 * through the settings read host) · who reads each repository a Git Stage delivers to, in one
 * wording on Code and on Places.
 */
export const placeReaders: Projection<PlaceReadersKey, PlaceReaders> = {
  name: "placeReaders",
  keyOf: ({ orgId, appId, stageIds }) => JSON.stringify([orgId, appId, stageIds]),
  derive: (read, { orgId, appId, stageIds }) =>
    placeReadersOf(read.derived(settingsAccess, { orgId, appId, projectIds: [], stageIds }).stages),
  equals: sameValue,
};

/** One place of an application: an HQ environment with where it answers. */
export interface ApplicationPlace {
  /** HQ's id of the environment. */
  readonly environmentId: string;
  /** Its Zerops project; absent where it is delivered to Git or deployed outside Mate. */
  readonly projectId: string | undefined;
  /** Where it answers or is being made to (`placeDoors`, `outsideDoors`). */
  readonly doors: ReadonlyArray<PlaceDoor>;
  /** The project's routings are refused to the viewer: demand its own listing. */
  readonly readsProject: boolean;
}

/**
 * `place.addresses` · the project's services and the organization's routings (a viewer refused
 * them demands the project's own listing, `readsProject`) · every address of the place and where
 * it stands, the Addresses page's detail of them, the open ones (a routing serves them) that every
 * surface counts and offers, and whether a domain of its own is worth offering.
 */
export const placePage: Projection<ProjectKey, PlaceAddresses> = addressesOfPlace;

/**
 * `place.writes` · `placePage` · the store's operations of the project by kind (`operations`
 * index) and each one's end · the Addresses page: the place with our writes under way drawn on it,
 * the controls they hold busy, why the last write of a control stopped, and which may have landed.
 */
export const placeWrites: Projection<ProjectKey, PlaceWrites> = writesOfPlace;
export type { AddressStop, PlaceWrites } from "./placeWrites.ts";

/**
 * What one application's places are drawn from, held by the surface that draws them: its stops'
 * services and what each stop names. The menu holds the same for every application, and a phone
 * draws no menu beside the Board. Where both are drawn, the menu's one listing covers this one.
 */
const placeReads = (read: ProjectionReads, key: ApplicationFlowKey): ReadonlyArray<DetailDemand> =>
  applicationsReads.derive(read, [key]);

/**
 * `place.state`, `place.line` · the application's flow (what each of its stops runs, held while
 * drawn), the platform's projects, services and addresses, HQ's releases · each Stage's and the
 * Production's line: its chip, how it serves and what failed there, when it took what it runs,
 * whether an address of it is still being published, and the stages' one chip. The menu's chips
 * and jump box, Places, Overview and the place page read it; none derives a chip of its own.
 */
export const placeLine: Projection<ApplicationFlowKey, PlaceLineRead> = {
  name: "placeLine",
  keyOf: (key) => JSON.stringify(key),
  derive: placeLineOf,
  equals: sameValue,
  demand: placeReads,
};

/**
 * `place.rows` · the application's flow, each place's line and addresses, HQ's places, hidden
 * places, read requests, releases and Work, and the reader's own Mate in the project · each
 * place as one row in one grammar (name, state word and tone, version, change, when, why, cause,
 * first addresses and their count, why it stands at no front door, Git delivery, page, its one
 * action and whether HQ offers it, the ask that picks a front door among them), Production first, then the Stages,
 * then Dev, and whether a row failed. Overview's Places card and Places read it; none words a
 * place's state itself.
 */
export const placeRows: Projection<PlaceRowsKey, PlaceRowsRead> = {
  name: "placeRows",
  keyOf: (key) => JSON.stringify(key),
  derive: placeRowsOfApplication,
  equals: sameValue,
  demand: placeReads,
};

/** A Production delivered to Git, as the reader asks for its page. */
export interface GitProductionKey {
  readonly orgId: string;
  readonly appId: string;
  /** The organization's official HQ, whose addresses name its changes. */
  readonly hqAddress: string | undefined;
  readonly viewer: ZeropsOrganization | undefined;
  /** HQ's id of the environment. */
  readonly environmentId: string;
  /** The releases its page lists beyond the newest ten (`olderReleases`). */
  readonly older?: OlderReleasesAsk | undefined;
}

/** What a Git Production's page lists: where a release goes, and every release it took. */
export interface GitProductionRead {
  readonly repositories: ReadonlyArray<{
    readonly repo: string;
    /** Where a release goes: "Moves on release · pushes to …". */
    readonly goes: string;
    /** How the last push stands there, with CI's word; none before the first release. */
    readonly stands: string | undefined;
  }>;
  /** Newest first, each with the maker of every change it took; none where HQ recorded none. */
  readonly releases: ReadonlyArray<{
    readonly release: FlowReleaseRow;
    readonly makers: ReadonlyArray<{ readonly mateProjectId: string | undefined }> | undefined;
  }>;
  readonly releasesRead: "unread" | "answered" | "refused";
  /** What its standing is said from. */
  readonly standing: ProductionStandingInput | undefined;
}

/**
 * `place.releases` of a Production delivered to Git · the application's flow, its releases and
 * jobs held while drawn · where a release goes, how its last push stands in each repository, and
 * every release, newest first; none while it is unread, and for any other place.
 */
export const gitProduction: Projection<GitProductionKey, GitProductionRead | undefined> = {
  name: "gitProduction",
  keyOf: (key) => JSON.stringify(key),
  derive: gitProductionOf,
  equals: sameValue,
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    appDeliveriesDemand(appId),
  ],
};

/**
 * `place.releases` of a Production older than the newest ten · the pages `ask` names, held while
 * drawn (`Projection.demand`) · which releases came before, newest first, and whether more remain.
 */
export const olderReleases: Projection<OlderReleasesKey, OlderReleases> = {
  name: "olderReleases",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, key) => {
    const { releases, rest } = olderReleasesIn(read, key);
    return { releases, rest };
  },
  equals: sameValue,
  demand: (read, key) =>
    olderReleasesIn(read, key).owners.map((ownerId) => ({ family: "hqLiveWork", ownerId })),
};

/** An application's Production where it is a Zerops project, as HQ's environment says it. */
export type ProductionPlace = CanonicalHqEnvironment;

/**
 * `project.production` as a Zerops place · the application's HQ environments · the environment
 * HQ names the application's Production, with its jobs and rollout, where it is a Zerops project;
 * none while HQ has not said, and where Production is elsewhere or absent.
 */
export const productionPlace: Projection<
  { readonly orgId: string; readonly appId: string },
  ProductionPlace | undefined
> = productionPlaceOf;

/**
 * `place.containers` of Production · the project Production runs in · how many containers HQ set
 * each service to, with the reason for one; none for any other project, and before HQ says.
 */
export const productionContainers: Projection<
  { readonly orgId: string; readonly appId: string; readonly projectId: string },
  ReadonlyArray<ServiceContainers> | undefined
> = {
  name: "productionContainers",
  keyOf: ({ orgId, appId, projectId }) => `${orgId}/${appId}/${projectId}`,
  derive: (read, { orgId, appId, projectId }) => {
    const production = read.derived(productionPlaceOf, { orgId, appId });
    return production?.target.kind === "zerops" && production.target.projectId === projectId
      ? production.release?.containers
      : undefined;
  },
  equals: sameValue,
};
