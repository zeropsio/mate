/**
 * What HQ's one `navigation` scope holds of the organization, as fact families: the organization's
 * own record with the reader's Mates in no application (`hqOrganization`), how its HQ stands (`hqStatus`, apart: it ticks), its applications (`hqApp`), each one's structure (`hqStructure`), its open changes with the reader's asks (`hqAppChanges`), its release offer, Put live verdict and problems (`hqAppReleases`), its environments and rollouts (`hqAppDeploys`) and its Board revision and task intake (`hqAppBoard`), where HQ places each project and what
 * it computed of the reader for it (`placement`), a Mate's work inventory (`mateInventory`: it moves
 * while the Mate works) and its other parts the reader may see (`mateParts`: who signs it in, what
 * runs for it), both on its `mate:<projectId>` apart from its placement, an application's designs
 * touched last (`hqAppDesigns`), and its open births in
 * no application (`hqBirth`). HQ names people by Zerops user id. One delivery commits the scope's
 * records of every family together. A record leaves only by HQ's explicit removal, with its reason; nothing is inferred
 * from a record missing.
 *
 * @module data/families/hqNavigation
 */
import {
  HqNavigationApp,
  HqProjectMay,
  HqOperationSays,
  HqBoardCard,
  HqNavigationAppChanges,
  HqNavigationAppDeploys,
  HqNavigationAppMate,
  HqNavigationAppReleases,
  HqNavigationAppWaits,
  HqNavigationOrgWaits,
  HqNavigationAppTasks,
  HqNavigationAppDesigns,
  HqNavigationChange,
  HqNavigationDesign,
  HqNavigationPlace,
  HqNavigationRollout,
  HqNavigationStructure,
  HqNavigationProject,
  HqNavigationStatus,
  HqPersonFacts as HqPersonFactsSchema,
  HqNavigationMate,
  HqMateParts,
  HqNavigationBirthStart,
  HqNavigationUngroupedMate,
  HqWait,
} from "@t3tools/shared/hqStream";
import { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqOutsideEnvironment } from "@t3tools/shared/hqEnvironment";
import type { MateHealth } from "@t3tools/contracts";
import { HqMateStage, readHqMateSummary } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  HqBirthOffer,
  HqBirthOperation,
  HqBirthState,
  HqOperation,
  readHqParts,
  type HqParts,
} from "../../zerops/hq/client.ts";
import {
  readDeliveryEnvironments,
  readNavigationEnvironments,
  type HqDeliveryEnvironment,
  type HqNavigationDeliveryEnvironment,
  type UnreadEnvironment,
} from "../../zerops/hq/environments.ts";
import { eachOf, entriesOf, type EntriesRead } from "../../zerops/hq/lists.ts";
import type { ScopeKey } from "../model.ts";
import type { ProjectionReads } from "../store.ts";
import { keepUnreadParts, navigationRecord, readEach } from "./navigationRecord.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

const Viewer = Schema.Struct({
  /** The reader's first sign-in as an ISO timestamp, or `null` if HQ holds none. */
  firstSignedInAt: Schema.NullOr(Schema.String),
  founder: Schema.Boolean,
});

/**
 * The Core the organization runs, the reader's first sign-in as HQ records it, and the reader's
 * Mates no application lists, their own Chief marked (`HqNavigationUngroupedMate`).
 */
const Organization = Schema.Struct({
  // One this build can't read says nothing: an empty list, never that HQ sends none (`hqRights`).
  may: Schema.optionalKey(HqProjectMay.pipe(Schema.catchDecoding(() => Effect.succeedSome([])))),
  build: Schema.String,
  viewer: Viewer,
  /** Absent from an HQ whose navigation does not list them yet ("when installed"). */
  ungroupedMates: Schema.optionalKey(Schema.Array(Schema.Unknown)),
});
export type HqOrganizationValue = Omit<typeof Organization.Type, "ungroupedMates"> & {
  readonly ungroupedMates?: ReadonlyArray<HqNavigationUngroupedMate>;
  /** The Mates HQ listed there that this build cannot read, by project; absent when none. */
  readonly unreadMates?: ReadonlyArray<string>;
};

/** How the organization's HQ stands (`HqNavigationStatus`): its parts. */
export interface HqStatusValue {
  readonly parts: HqParts;
}

const Birth = Schema.Struct({
  says: Schema.optionalKey(HqOperationSays),
  operation: HqBirthOperation,
  state: HqBirthState,
  offers: Schema.Array(HqBirthOffer),
  id: Schema.String,
  face: Schema.String,
  madeBy: Schema.optionalKey(Schema.String),
  chief: Schema.optionalKey(Schema.Boolean),
  chiefRegistered: Schema.optionalKey(Schema.Boolean),
  adopted: Schema.optionalKey(Schema.Boolean),
  // Strings, so a thing a later HQ names never takes the birth away (`HqBirthLeft`).
  left: Schema.optionalKey(Schema.Array(Schema.String)),
  intent: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  projectId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  importProcessId: Schema.optionalKey(Schema.String),
  // A string code, so a refusal a later HQ names never takes the birth away (`HqLinkRefusal`).
  linkRefusal: Schema.optionalKey(Schema.Struct({ code: Schema.String, at: Schema.String })),
});
/** A birth as navigation sends it, under its application or as `birth:<id>`, with its start. */
const NavigationBirth = Schema.Struct({ ...Birth.fields, ...HqNavigationBirthStart.fields });
// The environments arrive raw: the family reads each on its own (`readDeliveryEnvironments`), so
// one this build cannot read is said beside the readable ones, never taking them down.
const App = navigationRecord(HqNavigationApp.fields);
const AppDeploys = navigationRecord({
  ...HqNavigationAppDeploys.fields,
  environments: Schema.Array(Schema.Unknown),
  rollouts: eachOf("rollouts", HqNavigationRollout),
});
/** An application's Board revision and task intake (`tasks:<appId>`). */
const AppTasks = navigationRecord({
  ...HqNavigationAppTasks.fields,
  card: Schema.Struct({ ...HqBoardCard.fields, tasks: eachOf("card tasks", HqAppTask) }),
});
/** An application's designs touched last (`designs:<appId>`). */
const AppDesigns = navigationRecord({
  ...HqNavigationAppDesigns.fields,
  recent: eachOf("designs", HqNavigationDesign),
});
// So do the changes (`readEach`): one whose core HQ kept in an older shape never takes the
// application's others away, and one section of a change this build cannot read never takes the
// change away.
const AppChanges = navigationRecord({
  ...HqNavigationAppChanges.fields,
  changes: Schema.Array(Schema.Unknown),
});
/** An application's release offer, Put live verdict and problems (`releases:<appId>`). */
const AppReleases = navigationRecord(HqNavigationAppReleases.fields);
/** What waits for the reader in an application (`waits:<appId>`). */
const Waits = eachOf("waits", HqWait);
const AppWaits = navigationRecord({ ...HqNavigationAppWaits.fields, rows: Waits });
/** What waits for the reader in the organization itself (`waits`). */
const OrgWaits = navigationRecord({ ...HqNavigationOrgWaits.fields, rows: Waits });
/** An application's structure (`structure:<appId>`), each field read on its own as the application's. */
const Structure = navigationRecord({
  ...HqNavigationStructure.fields,
  births: Schema.Array(NavigationBirth),
  mates: Schema.Array(Schema.Unknown),
  /** The operation HQ runs on the application: its open one, or its newest that stopped. */
  operation: HqOperation,
  /** Each place's own creation (`HqNavigationPlace`), its operation read as HQ's. */
  places: Schema.optionalKey(
    Schema.Array(Schema.Struct({ ...HqNavigationPlace.fields, operation: HqOperation })),
  ),
});
const PersonFacts = navigationRecord(HqPersonFactsSchema.fields);
const Mate = navigationRecord(HqNavigationMate.fields);
const { inventoryWork, ...partsBesideWork } = HqMateParts.fields;
// A Mate's inventory reads apart from its other parts: `mateInventory` holds it.
const Inventory = Schema.Struct({ inventoryWork });
const Parts = navigationRecord({ ...partsBesideWork, waits: Waits });
const Project = navigationRecord({
  ...HqNavigationProject.fields,
  mate: Schema.NullOr(Mate),
  person: PersonFacts,
  /** The operation HQ runs on the project: its open one, or a Mate's deletion that failed. */
  operation: HqOperation,
});

export type HqAppValue = typeof App.Type;
/**
 * An application's environments, as navigation's `deploys:<appId>` carries them; its rollouts are
 * on its `app-deploys` alone. Each absent while unsaid.
 */
export type HqAppDeploysValue = Omit<typeof AppDeploys.Type, "environments" | "rollouts"> & {
  /**
   * The readable environments in HQ's order, the outside production among them, a Zerops one
   * with its jobs' brief (`knownAppDeliveries` holds the jobs), a Git one with its push jobs;
   * absent while unsaid.
   */
  readonly environments?: ReadonlyArray<HqNavigationDeliveryEnvironment | HqOutsideEnvironment>;
  /** The environments HQ sent that this build cannot read; absent when none. */
  readonly unreadEnvironments?: ReadonlyArray<UnreadEnvironment>;
};
/**
 * An application's `deploys:<appId>` whole, as its `app-deploys` scope carries it: each
 * environment with its jobs, and its recent rollouts; each absent while unsaid.
 */
export type HqAppDeliveriesValue = Omit<typeof AppDeploys.Type, "environments"> & {
  /** The readable environments in HQ's order, the outside production among them; absent while unsaid. */
  readonly environments?: ReadonlyArray<HqDeliveryEnvironment | HqOutsideEnvironment>;
  /** The environments HQ sent that this build cannot read; absent when none. */
  readonly unreadEnvironments?: ReadonlyArray<UnreadEnvironment>;
};
/**
 * An application's structure as its `structure:<appId>` carries it: when HQ made it, what it holds,
 * its projects, Mates and births, the operation running on it, who merges, its front door, its
 * settings answers and the places the reader does not reach; each absent where HQ leaves it unsaid.
 */
export type HqStructureValue = Omit<typeof Structure.Type, "mates"> & {
  readonly mates?: ReadonlyArray<HqNavigationAppMate> | undefined;
  /** The Mates HQ listed that this build cannot read, by project; absent when none. */
  readonly unreadMates?: ReadonlyArray<string>;
};
/**
 * An application's open changes and the reader's Work asks in it, as its `changes:<appId>`
 * carries them; each absent where HQ leaves it unsaid.
 */
export type HqAppChangesValue = Omit<typeof AppChanges.Type, "changes"> & {
  /** Its open changes this build can read, in HQ's order; absent while unsaid. */
  readonly changes?: ReadonlyArray<HqNavigationChange>;
  /**
   * Each section of an open change this build could not read, left out of the change, as
   * `<number>.<member>` (`readEach`); absent when none.
   */
  readonly unreadChanges?: ReadonlyArray<string>;
};
/**
 * An application's release offer, the reader's Put live verdict and its problems, as its
 * `releases:<appId>` carries them; each absent where HQ leaves it unsaid.
 */
export type HqAppReleasesValue = typeof AppReleases.Type;
/** What waits for the reader in an application, as its `waits:<appId>` carries it; unsaid by an older HQ. */
export type HqAppWaitsValue = typeof AppWaits.Type;
export type HqOrgWaitsValue = typeof OrgWaits.Type;
/** An application's Board revision and task intake, as its `tasks:<appId>` carries them. */
export type HqAppBoardValue = typeof AppTasks.Type;
/** An application's designs touched last and how many it holds, as its `designs:<appId>` carries them. */
export type HqAppDesignsValue = typeof AppDesigns.Type;
export type PlacementValue = typeof Project.Type;
/**
 * A Mate's work inventory as its `mate:<projectId>` carries it (`HqMateParts.inventoryWork`), held
 * apart from its other parts: its lines move on every save while the Mate works, and nothing that
 * reads who signs it in or what runs for it draws anew for that. `null`: the record carries none.
 */
export interface MateInventoryValue {
  readonly work: NonNullable<HqMateParts["inventoryWork"]> | null;
}
/**
 * Who signs a Mate's logins in and what runs for its application, as its `mate:<projectId>` carries
 * them for the reader (`HqMateParts`); each absent where HQ says none or this build cannot read it.
 */
export type MatePartsValue = typeof Parts.Type;
export type HqPersonFacts = typeof PersonFacts.Type;
/**
 * An open birth HQ holds in no application (`birth:<id>`), the same object as an application's
 * `births`: HQ withdraws it once it ends or leaves the reader's view.
 */
export type HqBirthValue = typeof NavigationBirth.Type;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqOrganization: HqOrganizationValue;
    readonly hqStatus: HqStatusValue;
    readonly hqApp: HqAppValue;
    readonly hqStructure: HqStructureValue;
    readonly hqAppChanges: HqAppChangesValue;
    readonly hqAppReleases: HqAppReleasesValue;
    readonly hqAppWaits: HqAppWaitsValue;
    readonly hqOrgWaits: HqOrgWaitsValue;
    readonly hqAppDeploys: HqAppDeploysValue;
    readonly hqAppBoard: HqAppBoardValue;
    readonly hqAppDesigns: HqAppDesignsValue;
    readonly placement: PlacementValue;
    readonly mateInventory: MateInventoryValue;
    readonly mateParts: MatePartsValue;
    readonly hqBirth: HqBirthValue;
  }
}

const unreadMatesOf = ({ unread }: EntriesRead<unknown>) =>
  unread.length === 0 ? {} : { unreadMates: unread };
const readUngroupedMates = entriesOf("mates", HqNavigationUngroupedMate);
const decodeOrganizationRecord = Schema.decodeUnknownOption(Organization);
const decodeOrganization = (raw: unknown): Option.Option<HqOrganizationValue> =>
  Option.map(decodeOrganizationRecord(raw), ({ ungroupedMates, ...organization }) => {
    if (ungroupedMates === undefined) return organization;
    const read = readUngroupedMates(ungroupedMates);
    return { ...organization, ungroupedMates: read.entries, ...unreadMatesOf(read) };
  });
const decodeStatus = Schema.decodeUnknownOption(HqNavigationStatus);
const decodeApp = Schema.decodeUnknownOption(App);
const decodeAppDeploysRecord = Schema.decodeUnknownOption(AppDeploys);
const decodeAppTasks = Schema.decodeUnknownOption(AppTasks);
const decodeAppDesigns = Schema.decodeUnknownOption(AppDesigns);
const changeName = (change: { readonly number: number }) => String(change.number);
const readChanges = readEach(HqNavigationChange.fields, {
  list: "changes",
  nameOf: changeName,
});
const idOfSent = (row: unknown): unknown =>
  typeof row === "object" && row !== null ? Reflect.get(row, "id") : undefined;
/** Navigation's `deploys:<appId>`: each environment with its jobs' brief, and what else it says. */
const decodeAppDeploys = (raw: unknown): Option.Option<HqAppDeploysValue> =>
  Option.map(decodeAppDeploysRecord(raw), ({ environments, ...app }) =>
    environments === undefined
      ? app
      : { ...app, ...inOrder(environments, readNavigationEnvironments) },
  );
/** The `app-deploys` scope's `deploys:<appId>`: each environment with its jobs, and its rollouts. */
export const decodeAppDeliveries = (raw: unknown): Option.Option<HqAppDeliveriesValue> =>
  Option.map(decodeAppDeploysRecord(raw), ({ environments, ...app }) =>
    environments === undefined
      ? app
      : { ...app, ...inOrder(environments, readDeliveryEnvironments) },
  );
function inOrder<E extends { readonly id: string }>(
  environments: ReadonlyArray<unknown>,
  readAll: (value: unknown) => {
    readonly environments: ReadonlyArray<E>;
    readonly unread: ReadonlyArray<UnreadEnvironment>;
    readonly outside?: HqOutsideEnvironment;
  },
): {
  readonly environments: ReadonlyArray<E | HqOutsideEnvironment>;
  readonly unreadEnvironments?: ReadonlyArray<UnreadEnvironment>;
} {
  const sent = readAll(environments);
  const order = environments.map(idOfSent);
  const readable = [...sent.environments, ...(sent.outside === undefined ? [] : [sent.outside])];
  // The outside production is read apart: put back in HQ's order.
  readable.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return {
    environments: readable,
    ...(sent.unread.length === 0 ? {} : { unreadEnvironments: sent.unread }),
  };
}
const decodeAppChangesRecord = Schema.decodeUnknownOption(AppChanges);
const decodeAppChanges = (raw: unknown): Option.Option<HqAppChangesValue> =>
  Option.map(decodeAppChangesRecord(raw), ({ changes: sentChanges, ...record }) => {
    const read = readChanges(sentChanges);
    return read === undefined
      ? record
      : {
          ...record,
          changes: read.records,
          ...(read.unreadParts.length === 0 ? {} : { unreadChanges: read.unreadParts }),
        };
  });
const decodeAppReleases = Schema.decodeUnknownOption(AppReleases);
const decodeAppWaits = Schema.decodeUnknownOption(AppWaits);
const decodeOrgWaits = Schema.decodeUnknownOption(OrgWaits);
const readAppMates = entriesOf("mates", HqNavigationAppMate);
const decodeStructureRecord = Schema.decodeUnknownOption(Structure);
const decodeStructure = (raw: unknown): Option.Option<HqStructureValue> =>
  Option.map(decodeStructureRecord(raw), ({ mates, ...structure }) => {
    if (mates === undefined) return structure;
    const read = readAppMates(mates);
    return { ...structure, mates: read.entries, ...unreadMatesOf(read) };
  });
const decodeProject = Schema.decodeUnknownOption(Project);
const decodeInventory = Schema.decodeUnknownOption(Inventory);
const decodeParts = Schema.decodeUnknownOption(Parts);
/** A `mate:<projectId>` as its `mate-detail` scope carries it: its parts and its inventory. */
export const decodeMateDetail = (raw: unknown) =>
  Option.all({
    parts: decodeParts(raw),
    inventory: Option.map(decodeInventory(raw), ({ inventoryWork }) => ({
      work: inventoryWork ?? null,
    })),
    health: Option.some(mateSummaryHealthOf(raw)),
    stage: Option.some(stageOf(raw)),
    decidedAt: Option.some(decidedAtOf(raw)),
  });

/**
 * When a proposal of the Mate was last decided, or its first outcome recorded (an ISO instant), as
 * its `mate-detail` carries it: it moves on each, so an open card hears another person's decision.
 * None before the first.
 */
function decidedAtOf(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null || !("decidedAt" in raw)) return null;
  return typeof raw.decidedAt === "string" && raw.decidedAt !== "" ? raw.decidedAt : null;
}

const decodeStage = Schema.decodeUnknownOption(HqMateStage);
/** A Mate's stage whole as its `mate-detail` carries it (wire 10); none unsaid. */
function stageOf(raw: unknown): HqMateStage | null {
  if (typeof raw !== "object" || raw === null || !("stage" in raw)) return null;
  return Option.getOrNull(decodeStage(raw.stage));
}

/** A Mate's health as its summary relays it, with whether HQ hears the Mate now; none unsaid. */
export function mateSummaryHealthOf(
  raw: unknown,
): { readonly health: MateHealth; readonly live: boolean } | null {
  const summary = readHqMateSummary(raw);
  const health = summary?.sections.health;
  return summary === null || health == null
    ? null
    : { health, live: summary.healthState === "live" };
}
const decodeBirth = Schema.decodeUnknownOption(NavigationBirth);

/** The id a `<prefix>:<id>` key names; `null` for another prefix. */
const prefixed = (prefix: string) => ({
  idOf: (key: string) => (key.startsWith(`${prefix}:`) ? key.slice(prefix.length + 1) : null),
  keyOf: (id: string) => `${prefix}:${id}`,
});

const navigation = (suffix: string) =>
  ({ source: "hq", suffix, leaving: "removed", demand: "navigation" }) as const;

export const hqOrganizationFamily: FamilySpec<"hqOrganization"> = {
  family: "hqOrganization",
  authority: "hq",
  scope: navigation("hq-organization"),
  hq: {
    scope: "navigation",
    // The organization's one record, held under its own id.
    idOf: (key, { orgId }) => (key === "org" ? orgId : null),
    keyOf: () => "org",
    decode: (raw) => Option.getOrNull(decodeOrganization(raw)),
  },
};

export const hqStatusFamily: FamilySpec<"hqStatus"> = {
  family: "hqStatus",
  authority: "hq",
  scope: navigation("hq-status"),
  hq: {
    scope: "navigation",
    // The organization's HQ stands one way at a time, held under the organization's id.
    idOf: (key, { orgId }) => (key === "status" ? orgId : null),
    keyOf: () => "status",
    decode: (raw) =>
      Option.getOrNull(
        Option.map(decodeStatus(raw), ({ parts }) => ({
          parts: readHqParts(parts),
        })),
      ),
  },
};

export const hqAppFamily: FamilySpec<"hqApp"> = {
  family: "hqApp",
  authority: "hq",
  scope: navigation("hq-apps"),
  hq: {
    scope: "navigation",
    ...prefixed("app"),
    decode: (raw) => Option.getOrNull(decodeApp(raw)),
  },
};

export const hqAppDeploysFamily: FamilySpec<"hqAppDeploys"> = {
  family: "hqAppDeploys",
  authority: "hq",
  scope: navigation("hq-app-deploys"),
  keepUnsaid: keepUnsaidDeploys,
  hq: {
    scope: "navigation",
    ...prefixed("deploys"),
    decode: (raw) => Option.getOrNull(decodeAppDeploys(raw)),
  },
};

/** HQ leaves unread fields unsaid: environments not said keep the ones read before. */
export function keepUnsaidDeploys<
  T extends { readonly environments?: unknown; readonly unreadEnvironments?: unknown },
>(held: T | undefined, row: T): T {
  return {
    ...row,
    ...(row.environments === undefined && held?.environments !== undefined
      ? {
          environments: Array.isArray(held.environments)
            ? held.environments.map(({ may: _may, ...entry }) => entry)
            : held.environments,
          ...(held.unreadEnvironments === undefined
            ? {}
            : { unreadEnvironments: held.unreadEnvironments }),
        }
      : {}),
  };
}

export const hqAppBoardFamily: FamilySpec<"hqAppBoard"> = {
  family: "hqAppBoard",
  authority: "hq",
  scope: navigation("hq-app-board"),
  hq: {
    scope: "navigation",
    ...prefixed("tasks"),
    decode: (raw) => Option.getOrNull(decodeAppTasks(raw)),
  },
};

export const hqAppDesignsFamily: FamilySpec<"hqAppDesigns"> = {
  family: "hqAppDesigns",
  authority: "hq",
  scope: navigation("hq-app-designs"),
  hq: {
    scope: "navigation",
    ...prefixed("designs"),
    decode: (raw) => Option.getOrNull(decodeAppDesigns(raw)),
  },
};

export const hqStructureFamily: FamilySpec<"hqStructure"> = {
  family: "hqStructure",
  authority: "hq",
  scope: navigation("hq-structures"),
  hq: {
    scope: "navigation",
    ...prefixed("structure"),
    decode: (raw) => Option.getOrNull(decodeStructure(raw)),
  },
};

export const hqAppChangesFamily: FamilySpec<"hqAppChanges"> = {
  family: "hqAppChanges",
  authority: "hq",
  scope: navigation("hq-app-changes"),
  // A section of a change this build cannot read keeps the one last read.
  keepUnsaid: (held, row) =>
    row.changes === undefined || row.unreadChanges === undefined
      ? row
      : {
          ...row,
          changes: keepUnreadParts(held?.changes, row.changes, row.unreadChanges, changeName),
        },
  hq: {
    scope: "navigation",
    ...prefixed("changes"),
    decode: (raw) => Option.getOrNull(decodeAppChanges(raw)),
    unread: (value) => value?.unreadChanges ?? [],
  },
};

export const hqAppReleasesFamily: FamilySpec<"hqAppReleases"> = {
  family: "hqAppReleases",
  authority: "hq",
  scope: navigation("hq-app-releases"),
  // A release offer this build cannot read keeps the one last read; an explicit null withdraws it.
  keepUnsaid: (held, row) =>
    row.releaseOffer === undefined && held?.releaseOffer !== undefined
      ? { ...row, releaseOffer: held.releaseOffer }
      : row,
  hq: {
    scope: "navigation",
    ...prefixed("releases"),
    decode: (raw) => Option.getOrNull(decodeAppReleases(raw)),
  },
};

export const hqAppWaitsFamily: FamilySpec<"hqAppWaits"> = {
  family: "hqAppWaits",
  authority: "hq",
  scope: navigation("hq-app-waits"),
  hq: {
    scope: "navigation",
    ...prefixed("waits"),
    decode: (raw) => Option.getOrNull(decodeAppWaits(raw)),
  },
};

export const hqOrgWaitsFamily: FamilySpec<"hqOrgWaits"> = {
  family: "hqOrgWaits",
  authority: "hq",
  scope: navigation("hq-org-waits"),
  hq: {
    scope: "navigation",
    // The organization's one record, held under its own id.
    idOf: (key, { orgId }) => (key === "waits" ? orgId : null),
    keyOf: () => "waits",
    decode: (raw) => Option.getOrNull(decodeOrgWaits(raw)),
  },
};

export const placementFamily: FamilySpec<"placement"> = {
  family: "placement",
  authority: "hq",
  scope: navigation("hq-placements"),
  hq: {
    scope: "navigation",
    ...prefixed("project"),
    decode: (raw) => Option.getOrNull(decodeProject(raw)),
    unread: (value, raw) =>
      value?.person?.entry === undefined && sentEntry(raw) ? ["person.entry"] : [],
  },
};

/** The navigation entry HQ sent for the reader, whether or not this build reads it. */
function sentEntry(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null || !("person" in raw)) return false;
  const person = raw.person;
  return typeof person === "object" && person !== null && "entry" in person;
}

export const mateInventoryFamily: FamilySpec<"mateInventory"> = {
  family: "mateInventory",
  authority: "hq",
  scope: navigation("hq-mate-inventories"),
  hq: {
    scope: "navigation",
    ...prefixed("mate"),
    decode: (raw) =>
      Option.getOrNull(
        Option.map(decodeInventory(raw), ({ inventoryWork }) => ({ work: inventoryWork ?? null })),
      ),
  },
};

export const matePartsFamily: FamilySpec<"mateParts"> = {
  family: "mateParts",
  authority: "hq",
  scope: navigation("hq-mate-parts"),
  hq: {
    scope: "navigation",
    ...prefixed("mate"),
    decode: (raw) => Option.getOrNull(decodeParts(raw)),
  },
};

export const hqBirthFamily: FamilySpec<"hqBirth"> = {
  family: "hqBirth",
  authority: "hq",
  scope: navigation("hq-births"),
  hq: {
    scope: "navigation",
    ...prefixed("birth"),
    decode: (raw) => Option.getOrNull(decodeBirth(raw)),
  },
};

/**
 * An application's structure (`structure:<appId>`) once read; `undefined` while it is awaited
 * (not read yet, withheld or withdrawn). Its readers draw `undefined` as awaited, never as an
 * empty structure: offers wait for it (`applicationOffersOf`, `boardOffers`), and operation
 * predicates keep their receipts unresolved.
 */
export function knownStructure(read: ProjectionReads, appId: string): HqStructureValue | undefined {
  const structure = read.fact("hqStructure", appId);
  if (structure.kind !== "known") return undefined;
  return structure.value;
}

/**
 * An application's open changes and the reader's asks in it (`changes:<appId>`) once read;
 * `undefined` while awaited (not read yet, withheld or withdrawn), never drawn as none.
 */
export function knownAppChanges(
  read: ProjectionReads,
  appId: string,
): HqAppChangesValue | undefined {
  const changes = read.fact("hqAppChanges", appId);
  if (changes.kind !== "known") return undefined;
  return changes.value;
}

/**
 * An application's release offer, the reader's Put live verdict and its problems
 * (`releases:<appId>`) once read; `undefined` while awaited (not read yet, withheld or withdrawn),
 * never drawn as none.
 */
export function knownAppReleases(
  read: ProjectionReads,
  appId: string,
): HqAppReleasesValue | undefined {
  const releases = read.fact("hqAppReleases", appId);
  if (releases.kind !== "known") return undefined;
  return releases.value;
}

/**
 * An application's environments and rollouts (`deploys:<appId>`) once read; `undefined` while
 * awaited (not read yet, withheld or withdrawn), never drawn as none.
 */
export function knownAppDeploys(
  read: ProjectionReads,
  appId: string,
): HqAppDeploysValue | undefined {
  const deploys = read.fact("hqAppDeploys", appId);
  if (deploys.kind !== "known") return undefined;
  return deploys.value;
}

/** HQ's parts of a Mate's standing once read; `undefined` while awaited, never drawn as none. */
export function knownMateParts(read: ProjectionReads, projectId: string) {
  const parts = read.fact("mateParts", projectId);
  if (parts.kind !== "known") return undefined;
  return parts.value;
}

/**
 * An application's Board revision and task intake (`tasks:<appId>`) once read; `undefined` while
 * awaited (not read yet, withheld or withdrawn), never drawn as none.
 */
export function knownAppBoard(read: ProjectionReads, appId: string): HqAppBoardValue | undefined {
  const tasks = read.fact("hqAppBoard", appId);
  if (tasks.kind !== "known") return undefined;
  return tasks.value;
}

export const hqOrganizationScope = (orgId: string): ScopeKey =>
  scopeOf(hqOrganizationFamily, orgId);
export const hqStatusScope = (orgId: string): ScopeKey => scopeOf(hqStatusFamily, orgId);
export const hqAppsScope = (orgId: string): ScopeKey => scopeOf(hqAppFamily, orgId);
export const hqStructuresScope = (orgId: string): ScopeKey => scopeOf(hqStructureFamily, orgId);
export const hqAppChangesScope = (orgId: string): ScopeKey => scopeOf(hqAppChangesFamily, orgId);
export const hqAppReleasesScope = (orgId: string): ScopeKey => scopeOf(hqAppReleasesFamily, orgId);
export const hqAppWaitsScope = (orgId: string): ScopeKey => scopeOf(hqAppWaitsFamily, orgId);
export const hqOrgWaitsScope = (orgId: string): ScopeKey => scopeOf(hqOrgWaitsFamily, orgId);
export const hqAppDeploysScope = (orgId: string): ScopeKey => scopeOf(hqAppDeploysFamily, orgId);
export const hqAppBoardScope = (orgId: string): ScopeKey => scopeOf(hqAppBoardFamily, orgId);
export const hqAppDesignsScope = (orgId: string): ScopeKey => scopeOf(hqAppDesignsFamily, orgId);
export const placementsScope = (orgId: string): ScopeKey => scopeOf(placementFamily, orgId);
export const hqBirthsScope = (orgId: string): ScopeKey => scopeOf(hqBirthFamily, orgId);
export const matePartsScope = (orgId: string): ScopeKey => scopeOf(matePartsFamily, orgId);
