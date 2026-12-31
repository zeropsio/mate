/**
 * The Mates' names and faces as the last visit had them, by environment, and whose Chief HQ said
 * the viewer has, by organization: a reload paints them on its first frame, before HQ answers, and
 * HQ's answer replaces them ("a reload paints nothing it takes back"). With nothing remembered a
 * surface holds its place without a name.
 */
import type { HqMateIdentity } from "@t3tools/client-runtime/data";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { EnvironmentId, ForwardCompatibleRecord, NonNegativeInt } from "@t3tools/contracts";
import { MATE_SHAPE_IDS, MATE_TINT_IDS } from "@t3tools/shared/brand";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { storedValue } from "../lib/storedState";

/** What a Mate's name and face need, by its environment. */
export type MateMemory = Readonly<Record<string, HqMateIdentity>>;

const Identity = Schema.Struct({
  projectId: Schema.String,
  environmentId: Schema.optional(EnvironmentId),
  name: Schema.String,
  tint: Schema.Literals(MATE_TINT_IDS),
  shape: Schema.Literals(MATE_SHAPE_IDS),
  project: Schema.UndefinedOr(Schema.String).pipe(
    Schema.withDecodingDefault(Effect.succeed(undefined)),
  ),
  groupId: Schema.optional(Schema.String),
  projectUrl: Schema.String,
  standUp: Schema.optional(Schema.Struct({ by: Schema.String })),
  madeBy: Schema.optional(Schema.String),
  runsWithoutSignIn: Schema.optional(Schema.Boolean),
  automated: Schema.optional(Schema.Literal(true)),
});

const identities = storedValue("mate:identities:v1", ForwardCompatibleRecord(Identity), {});
const chiefs = storedValue(
  "mate:chief:v1",
  ForwardCompatibleRecord(Schema.NullOr(Schema.String)),
  {},
);
const overviewCards = storedValue("mate:overview-cards:v1", Schema.NullOr(NonNegativeInt), null);
const overviewCardHeights = storedValue(
  "mate:overview-card-heights:v1",
  Schema.Array(Schema.Struct({ id: Schema.String, height: NonNegativeInt })),
  [],
);
const menuRows = storedValue("mate:menu-rows:v2", ForwardCompatibleRecord(NonNegativeInt), {});
const crewCardRooms = storedValue(
  "mate:crew-card-rooms:v1",
  ForwardCompatibleRecord(NonNegativeInt),
  {},
);
const homeShows = storedValue(
  "mate:home-show:v1",
  ForwardCompatibleRecord(Schema.Literals(["mine", "all"])),
  {},
);
const calledNames = storedValue(
  "mate:called:v1",
  ForwardCompatibleRecord(Schema.NonEmptyString),
  {},
);

/** What the last visit remembered; nothing when storage is missing, blocked or unreadable. */
export const readMateMemory: () => MateMemory = identities.read;
export const writeMateMemory: (memory: MateMemory) => void = identities.write;

/**
 * What the last visit remembered of the Mate of `projectId`: the one in `environmentId` where the
 * caller knows it, else the project's only one. A page that names its Mate by project paints it on
 * its first frame from this, before HQ answers.
 */
export function rememberedMateOf(
  memory: MateMemory,
  projectId: string,
  environmentId?: string | undefined,
): HqMateIdentity | undefined {
  const atEnvironment = environmentId === undefined ? undefined : memory[environmentId];
  if (atEnvironment?.projectId === projectId) return atEnvironment;
  const ofProject = Object.values(memory).filter((identity) => identity.projectId === projectId);
  return ofProject.length === 1 ? ofProject[0] : undefined;
}

/**
 * The memory once HQ named `identities`: each named Mate as HQ names it now; once HQ's list is
 * read, a project it no longer lists (`listed`) is forgotten. The same memory when nothing
 * changed.
 */
export function rememberMates(
  memory: MateMemory,
  identities: ReadonlyArray<HqMateIdentity>,
  listRead: boolean,
  listed: ReadonlyMap<string, EnvironmentId | undefined>,
): MateMemory {
  const next: Record<string, HqMateIdentity> = {};
  for (const identity of seededIdentities(identities, memory, listRead, listed)) {
    if (identity.environmentId !== undefined) next[identity.environmentId] = identity;
  }
  return sameValue(next, memory) ? memory : next;
}

/**
 * Navigation owns names, faces and project membership; the separately observed overview owns
 * the environment. A still-listed project keeps its remembered environment until that join
 * arrives, and its remembered identity while HQ cannot name it (`listed`: the Mates HQ lists,
 * named or not, by project, with the environment its overview names — which wins over the
 * remembered one). Before navigation is complete, retain projects it has not named yet as well.
 */
export function seededIdentities(
  identities: ReadonlyArray<HqMateIdentity>,
  memory: MateMemory,
  listRead: boolean,
  listed: ReadonlyMap<string, EnvironmentId | undefined>,
): ReadonlyArray<HqMateIdentity> {
  const remembered = new Map(
    Object.entries(memory).map(([environmentId, identity]) => [
      identity.projectId,
      { ...identity, environmentId: environmentId as HqMateIdentity["environmentId"] },
    ]),
  );
  const named = new Set(identities.map((identity) => identity.projectId));
  return [
    ...identities.map((identity) =>
      identity.environmentId === undefined && remembered.has(identity.projectId)
        ? { ...identity, environmentId: remembered.get(identity.projectId)?.environmentId }
        : identity,
    ),
    ...[...remembered.values()]
      .filter(
        (identity) =>
          !named.has(identity.projectId) && (!listRead || listed.has(identity.projectId)),
      )
      .map((identity) => {
        const relayed = listed.get(identity.projectId);
        return relayed === undefined ? identity : { ...identity, environmentId: relayed };
      }),
  ];
}

/** Whose Chief the last visit had HQ name in `orgId`: its project, none, or undefined if unknown. */
export function readChiefMemory(orgId: string): string | null | undefined {
  const held = chiefs.read();
  return Object.hasOwn(held, orgId) ? held[orgId] : undefined;
}

export function writeChiefMemory(orgId: string, chief: string | null): void {
  chiefs.write({ ...chiefs.read(), [orgId]: chief });
}

/**
 * How many project cards the last visit's overview drew: what its stand-in draws on the next
 * load's first frame, so it promises no card it takes back. `null` when nothing is remembered.
 */
export function readOverviewCardsMemory(): string | null {
  const count = overviewCards.read();
  return count === null ? null : String(count);
}

export function writeOverviewCardsMemory(count: number): void {
  overviewCards.write(count);
}

/** A project card as tall as the last visit's overview drew it, by the card's project. */
export interface OverviewCardHeight {
  readonly id: string;
  readonly height: number;
}

/**
 * How tall the last visit's overview drew its first cards, in their order: what its stand-ins take
 * on the next load, so the page's lower edge does not move as the cards replace them.
 */
export function readOverviewCardHeights(): ReadonlyArray<OverviewCardHeight> {
  return overviewCardHeights.read();
}

export function writeOverviewCardHeights(heights: ReadonlyArray<OverviewCardHeight>): void {
  if (sameValue(heights, overviewCardHeights.read())) return;
  overviewCardHeights.write(heights);
}

/** The most crews' cards remembered: a few Mates' conversations and their tasks' cards, the newest. */
const CREW_CARD_ROOMS_KEPT = 64;

/**
 * How tall a crew's card stood last, by the conversation it stood at the end of, or by its own key
 * for a task's card in an answer: what its room is held at on the next load while the crew's feed is
 * read, so the words come with the card's room and nothing moves as the card takes it.
 */
export function readCrewCardRoom(room: string): number | undefined {
  return crewCardRooms.read()[room];
}

/** Remembers the card's room, or forgets it (`null`): it no longer stands at the end. */
export function writeCrewCardRoom(room: string, height: number | null): void {
  const { [room]: was, ...others } = crewCardRooms.read();
  if (was === (height ?? undefined)) return;
  const kept = Object.entries(others).slice(-(CREW_CARD_ROOMS_KEPT - 1));
  crewCardRooms.write(Object.fromEntries(height === null ? kept : [...kept, [room, height]]));
}

/**
 * How many rows the last visit's menu drew in the organization `orgId`: what its loading rows
 * stand in for on the next load's first frame (the boot frame reads the same key, `index.html`).
 * `null` when nothing is remembered of that organization.
 */
export function readMenuRowsMemory(orgId: string): number | null {
  return menuRows.read()[orgId] ?? null;
}

export function writeMenuRowsMemory(orgId: string, count: number): void {
  const held = menuRows.read();
  if (held[orgId] === count) return;
  menuRows.write({ ...held, [orgId]: count });
}

/**
 * Where the empty link opened the overview last in the organization `orgId` (`homeOverviewSearch`):
 * the next load opens it there before HQ answers, so the overview's reads start with HQ's.
 * `undefined` when nothing is remembered of that organization.
 */
export function readHomeShowMemory(orgId: string): "mine" | "all" | undefined {
  return homeShows.read()[orgId];
}

export function writeHomeShowMemory(orgId: string, show: "mine" | "all"): void {
  const held = homeShows.read();
  if (held[orgId] === show) return;
  homeShows.write({ ...held, [orgId]: show });
}

/**
 * What a load remembers for its first frame beside the Mates' names (`mateIdentityMemory`) and its
 * crews' cards' rooms, the
 * person (`personMemory.ts`), the models (`modelMemory.ts`), and `footers`, which an earlier build kept and none reads.
 */
const LOAD_MEMORY =
  /^mate:account:[^:]+:mate:(?:identities|overview-cards|overview-card-heights|crew-card-rooms|menu-rows|home-show|called|chief|footers|boot-page|person|agent-models|thread-models):v\d+$/u;

/**
 * Forgets what every account's loads remembered on this device: at sign-out, when whoever opens
 * the app next must not see the last person's rows, name, Chief or conversation feet.
 */
export function forgetLoadMemory(storage: Storage | undefined = globalStorage()): void {
  try {
    if (storage === undefined) return;
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    for (const key of keys) if (key !== null && LOAD_MEMORY.test(key)) storage.removeItem(key);
  } catch {
    /* Storage refused: there is nothing it kept either. */
  }
}

function forgetIn<Entry>(
  orgId: string,
  memory: {
    read: () => Readonly<Record<string, Entry>>;
    write: (kept: Readonly<Record<string, Entry>>) => void;
  },
): void {
  const held = memory.read();
  if (!Object.hasOwn(held, orgId)) return;
  const { [orgId]: _forgotten, ...kept } = held;
  memory.write(kept);
}

/**
 * Forgets what the open account's loads remembered of the organization `orgId`: when HQ refuses
 * it, what was remembered there names nothing the person may still see.
 */
export function forgetOrganizationMemory(orgId: string): void {
  forgetIn(orgId, menuRows);
  forgetIn(orgId, homeShows);
  forgetIn(orgId, calledNames);
  forgetIn(orgId, chiefs);
}

const globalStorage = (): Storage | undefined =>
  typeof window === "undefined" ? undefined : window.localStorage;

/**
 * What the organization's member list called the person looking, as the last visit read it: the
 * menu's foot and the Chief's row say it on a reload's first frame, in the form the list's answer
 * leaves them. `undefined` when nothing is remembered.
 */
export function readCalledMemory(orgId: string): string | undefined {
  return calledNames.read()[orgId];
}

export function writeCalledMemory(orgId: string, called: string): void {
  const held = calledNames.read();
  if (held[orgId] === called) return;
  calledNames.write({ ...held, [orgId]: called });
}
