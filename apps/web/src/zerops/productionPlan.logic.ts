/**
 * Production's services before it is created, service by service: what each runs on as the answer
 * to who it is for sets it (*Standard*, *High availability*), the few settings a person may
 * change over it, and what that costs by Zerops' price list (Karel 12-21 14:07, 14:39, 14:40;
 * #1545, #1540). How many containers a runtime runs follows from its setup's line, as HQ reads it
 * (`linesOn`): several, one with its reason, or no line, which runs one until the person says more.
 *
 * Edits are kept per hostname over the answer's preset: a value equal to the preset is no edit, so
 * switching the answer keeps what the person changed and drops nothing silently.
 */
import { becauseSaid, containersWords } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ProductionServiceChoices, ServiceContainers } from "@t3tools/shared/hqRelease";
import type { PutLiveShapeChoice } from "./putLive.logic";

type ProductionShape = PutLiveShapeChoice["shape"];
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** A service the release creates, by what a person may set on it. */
export interface PlanService {
  readonly hostname: string;
  /** "PostgreSQL 18", "Bun 1.4". */
  readonly kind: string;
  /** A database, cache, search or storage Zerops runs: highly available by its variant, not copies. */
  readonly managed: boolean;
  /**
   * A managed service whose type has `:ha` and `:single` variants (zcp's schema versions:
   * PostgreSQL, MariaDB, Valkey, ClickHouse, Elasticsearch, Kafka, NATS, Qdrant, Typesense); a
   * runtime is always offered it, Meilisearch never.
   */
  readonly haOffered: boolean;
  /** The servers a highly available managed service runs on; `undefined` where it is not counted. */
  readonly servers?: number | undefined;
  /**
   * The containers a runtime's setup declares: under High availability HQ keeps them where they are above
   * its 2 to 4 (mate-hq spec/delivery.md, production shape).
   */
  readonly declared?: { readonly least: number; readonly most: number | undefined } | undefined;
  /** The least a container of it holds, as its setup declares it (`recipeTierRunning`). */
  readonly containerLeast?:
    | {
        readonly cores: number | undefined;
        readonly memoryGb: number | undefined;
        readonly diskGb: number | undefined;
      }
    | undefined;
  /** The least memory Zerops takes a managed service's type on, by its variant. */
  readonly variantMemory?: { readonly single: number; readonly ha: number } | undefined;
  /** A runtime's line; `undefined` until HQ's review answers it, and on a managed service. */
  readonly line?: ContainersLine | undefined;
  /** What the organization may set it to (`serviceTypeLimits`, `useServiceTypeLimits`). */
  readonly limits: ServiceLimits;
}

/** Whether a runtime's setup says it can run as several containers, or as one and why. */
export type ContainersLine =
  | { readonly kind: "several" }
  | { readonly kind: "one"; readonly because: string | undefined }
  | { readonly kind: "none" };

/** The services with each runtime's line, as the review of the release names them. */
export const linesOn = (
  services: ReadonlyArray<PlanService>,
  containers: ReadonlyArray<ServiceContainers> | undefined,
): ReadonlyArray<PlanService> =>
  containers === undefined
    ? services
    : services.map((service) => {
        if (service.managed) return service;
        const said = containers.find((row) => row.service === service.hostname);
        return {
          ...service,
          line:
            said?.containers === "several"
              ? { kind: "several" }
              : said?.containers === "one"
                ? { kind: "one", because: said.because }
                : { kind: "none" },
        };
      });

/**
 * The bounds of a service's settings in this organization, as Zerops answers them for its type;
 * until it did, Zerops' own platform bounds, which Zerops then clamps to the organization's as
 * its own scaling form does.
 */
export interface ServiceLimits {
  readonly containers: { readonly most: number };
  readonly cores: { readonly least: number; readonly most: number };
  readonly memory: { readonly least: number; readonly most: number };
  /** On Zerops' free tier: shared processors only until the organization's first top-up. */
  readonly freeTier: boolean;
}

export type CpuMode = "shared" | "dedicated";

export interface ServiceSettings {
  /**
   * Highly available: a runtime on at least two containers, a managed service on its `:ha`
   * variant. Off, one container (a worker, cron or runner that must run once).
   */
  readonly ha: boolean;
  /** Containers a runtime may grow to under load (Zerops: 1 to 10). */
  readonly upTo: number;
  readonly cpu: CpuMode;
  /** Cores a container may grow to, whole cores (Zerops' `maxCpu`, an integer). */
  readonly cores: number;
  /** Memory a container may grow to, in GB, in Zerops' step of 0.125 GB (`maxRam`). */
  readonly memory: number;
}

/** Zerops' units (docs features/scaling, import reference; read 2026-12-21). */
export const UNITS = {
  /** RAM moves in 0.125 GB; the steppers move by 0.5 GB, typing takes any 0.125 GB step. */
  memory: { unit: 0.125, step: 0.5 },
} as const;

/** Zerops' paid-tier bounds (docs billing/overview, Limits): what a type unread yet is offered. */
export const PLATFORM_LIMITS: ServiceLimits = {
  containers: { most: 10 },
  cores: { least: 1, most: 8 },
  memory: { least: 0.25, most: 48 },
  freeTier: false,
};

/** A type's bounds as Zerops answered them, on the organization's tier. */
export function limitsOf(
  answered:
    | (Pick<ServiceLimits, "cores" | "memory"> & {
        readonly containers: { readonly most: number } | undefined;
      })
    | undefined,
  freeTier: boolean,
): ServiceLimits {
  if (answered === undefined) return { ...PLATFORM_LIMITS, freeTier };
  return {
    cores: answered.cores,
    memory: answered.memory,
    containers: answered.containers ?? PLATFORM_LIMITS.containers,
    freeTier,
  };
}

/** The containers a runtime that can run several grows to under High availability (Karel 14:39). */
const CUSTOMERS_UP_TO = 4;

/** The containers a highly available runtime starts with: Zerops keeps it up through maintenance. */
const HA_CONTAINERS = 2;

/** A service's settings as it runs with them: what it starts with follows from the rest. */
export interface RunSettings extends ServiceSettings {
  /** The fewest containers a runtime runs on; one on a managed service, whose variant counts them. */
  readonly least: number;
}

export type PlanEdits = Readonly<Record<string, Partial<ServiceSettings>>>;

/**
 * What an answer sets. Standard: every service on one container, non-HA. High availability
 * (Karel 14:39: everything highly available, and more containers): every managed service HA.
 * There a runtime whose setup says it can run several runs 2 growing to 4, any other one.
 * Either way shared processors up to 2 cores and 2 GB a container keep the bill known.
 */
export function presetOf(service: PlanService, shape: ProductionShape): ServiceSettings {
  const customers = shape === "available";
  const several = !service.managed && service.line?.kind === "several";
  return {
    ha: customers && service.haOffered && (service.managed || several),
    upTo:
      customers && several
        ? Math.max(CUSTOMERS_UP_TO, service.declared?.least ?? 0, service.declared?.most ?? 0)
        : 1,
    cpu: "shared",
    cores: 2,
    memory: 2,
  };
}

const KEYS = ["ha", "upTo", "cpu", "cores", "memory"] as const;

const clamp = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** Typed memory on Zerops' grid: the nearest 0.125 GB within the service's bounds. */
export const memoryOf = (typed: number, limits: ServiceLimits) =>
  clamp(
    Math.round(typed / UNITS.memory.unit) * UNITS.memory.unit,
    limits.memory.least,
    limits.memory.most,
  );

/** The fewest containers a runtime runs on: two when highly available. */
const leastContainers = (settings: Pick<ServiceSettings, "ha">) =>
  settings.ha ? HA_CONTAINERS : 1;

/**
 * What a service's containers come to: a runtime whose setup says one runs one whatever is set, one
 * that can run several keeps two wherever it may grow past one, so its number is its only setting.
 */
function containerSettings(
  { managed, haOffered, line, limits }: PlanService,
  { ha, upTo }: Pick<ServiceSettings, "ha" | "upTo">,
): Pick<ServiceSettings, "ha" | "upTo"> {
  if (managed) return { ha: haOffered && ha, upTo: 1 };
  if (line?.kind === "one") return { ha: false, upTo: 1 };
  const most = limits.containers.most;
  if (line?.kind !== "several") return { ha, upTo: clamp(upTo, leastContainers({ ha }), most) };
  const grown = clamp(upTo, 1, most);
  return { ha: grown > 1, upTo: grown };
}

/**
 * The settings a service runs with: the answer's preset under the person's edits. A number the
 * person set starts at two, whatever the setup declares; unset, HQ keeps a higher declared least.
 */
export function settingsOf(
  service: PlanService,
  shape: ProductionShape,
  edits: PlanEdits,
): RunSettings {
  const preset = presetOf(service, shape);
  const merged = { ...preset, ...edits[service.hostname] };
  const { limits } = service;
  const containers = containerSettings(service, merged);
  const declared =
    shape === "available" && service.line?.kind === "several" && merged.upTo === preset.upTo
      ? (service.declared?.least ?? 0)
      : 0;
  return {
    ...containers,
    least: service.managed || !containers.ha ? 1 : Math.max(leastContainers(containers), declared),
    cpu: limits.freeTier ? "shared" : merged.cpu,
    cores: clamp(Math.round(merged.cores), limits.cores.least, limits.cores.most),
    memory: memoryOf(merged.memory, limits),
  };
}

/** The edits after one change: a value back at the preset is no edit any more. */
export function editPlan(
  edits: PlanEdits,
  service: PlanService,
  shape: ProductionShape,
  change: Partial<ServiceSettings>,
): PlanEdits {
  const preset = settingsOf(service, shape, {});
  // HA switched on a runtime with no line moves its containers with it: off, one container (a
  // worker, runner or cron runs its jobs once); on, at least what High availability grows to.
  const now = settingsOf(service, shape, edits);
  const moved =
    service.managed || change.ha === undefined || change.upTo !== undefined || change.ha === now.ha
      ? {}
      : { upTo: change.ha ? Math.max(now.upTo, CUSTOMERS_UP_TO) : 1 };
  const next: Record<string, unknown> = { ...edits[service.hostname], ...change, ...moved };
  for (const key of KEYS) if (next[key] === preset[key]) delete next[key];
  const rest = Object.fromEntries(
    Object.entries(edits).filter(([hostname]) => hostname !== service.hostname),
  );
  return Object.keys(next).length === 0
    ? rest
    : { ...rest, [service.hostname]: next as Partial<ServiceSettings> };
}

/**
 * Zerops' price list (docs billing/pricing, read 2026-12-21), per 30 days: a core $0.60 shared or
 * $6 dedicated, RAM $0.75 per 0.25 GB, disk $0.05 per 0.5 GB, the Serious core $10. A container at
 * rest is taken at `rest`, or at more where HQ imports it with a higher least; a highly available database's proxies
 * are free.
 */
export const PRICE_LIST = {
  source: "https://docs.zerops.io/billing/pricing",
  core: { shared: 0.6, dedicated: 6 },
  ramPerGb: 3,
  diskPerGb: 0.1,
  serious: 10,
  rest: { cores: 1, memoryGb: 0.5, diskGb: 1 },
} as const;

/** The containers a service runs on: at rest and when it has grown to its limit. */
export function containersOf(
  service: PlanService,
  settings: RunSettings,
): { readonly rest: number; readonly grown: number } | undefined {
  if (!service.managed) return { rest: settings.least, grown: settings.upTo };
  if (!settings.ha) return { rest: 1, grown: 1 };
  return service.servers === undefined
    ? undefined
    : { rest: service.servers, grown: service.servers };
}

export interface Price {
  readonly from: number;
  readonly upTo: number;
}

/**
 * What a container holds at rest and grown to its limit. HQ imports the least the setup declares,
 * but Standard lowers its memory to the variant's own least, and it raises any size to that least.
 */
function containerSizes(service: PlanService, shape: ProductionShape, settings: RunSettings) {
  const { cores, memoryGb, diskGb } = PRICE_LIST.rest;
  const { containerLeast: least, variantMemory } = service;
  const variant = (settings.ha ? variantMemory?.ha : variantMemory?.single) ?? 0;
  const declared = shape === "available" ? (least?.memoryGb ?? 0) : 0;
  const most = Math.max(settings.memory, variant);
  return {
    rest: {
      cores: Math.min(Math.max(cores, least?.cores ?? 0), Math.max(cores, settings.cores)),
      memoryGb: Math.min(Math.max(memoryGb, declared, variant), most),
    },
    grown: { cores: settings.cores, memoryGb: most },
    diskGb: Math.max(diskGb, least?.diskGb ?? 0),
  };
}

/** A month of the service in dollars; `undefined` where its containers are not counted. */
export function priceOf(
  service: PlanService,
  shape: ProductionShape,
  settings: RunSettings,
): Price | undefined {
  const containers = containersOf(service, settings);
  if (containers === undefined) return undefined;
  const core = PRICE_LIST.core[settings.cpu];
  const { rest, grown, diskGb } = containerSizes(service, shape, settings);
  const container = ({ cores, memoryGb }: typeof rest) =>
    cores * core + memoryGb * PRICE_LIST.ramPerGb + diskGb * PRICE_LIST.diskPerGb;
  return { from: containers.rest * container(rest), upTo: containers.grown * container(grown) };
}

export const gigabytes = (value: number) => `${String(value)} GB`;
const cores = (count: number) => `${count} ${oneOrMany(count, "core", "cores")}`;

/** How many containers: "2 to 4 containers", "1 container", "3 servers". */
function containerWords(service: PlanService, settings: RunSettings): string {
  if (service.managed) {
    if (!settings.ha) return "1 server";
    return service.servers === undefined ? "several servers" : `${service.servers} servers`;
  }
  return containersWords(settings.least, settings.upTo);
}

/**
 * What each container of a row may use, after how many it runs: "Shared, up to 2 cores", "up to 2 GB".
 * A managed service says its variant too; a runtime's number says it all.
 */
function planParts(
  service: PlanService,
  settings: RunSettings,
  containers: string | undefined,
): ReadonlyArray<string> {
  return [
    ...(service.managed ? [settings.ha ? "HA" : "Non-HA"] : []),
    ...(containers === undefined ? [] : [containers]),
    `${settings.cpu === "shared" ? "Shared" : "Dedicated"}, up to ${cores(settings.cores)}`,
    `up to ${gigabytes(settings.memory)}`,
  ];
}

export interface PlanRow {
  readonly service: PlanService;
  readonly settings: RunSettings;
  /** Its plan, part by part: "2 to 4 containers", "Shared, up to 2 cores", "up to 2 GB". */
  readonly parts: ReadonlyArray<string>;
  /** Why it runs one, whole: "1 container, because it keeps uploads on its disk."; its number is said here alone. */
  readonly why: string | undefined;
  readonly price: Price | undefined;
  readonly edited: boolean;
}

export interface ProductionPlan {
  readonly rows: ReadonlyArray<PlanRow>;
  /** The services with the core the answer sets, a month; none while some runtime's number is not known. */
  readonly total: Price | undefined;
  /** The project's monthly fee: the Serious core's for customers, none on Lightweight. */
  readonly core: { readonly usd: number };
  /** Some row has no price: the total is a floor. */
  readonly partial: boolean;
  /** How many services the person changed from the answer. */
  readonly changed: number;
  /** What runs apart from the picked answer, said on it: "worker and cron: 1 container." */
  readonly edited: string | undefined;
  /** The parts that go down with their server: one container, or a managed service on one. */
  readonly alone: ReadonlyArray<string>;
  /** Some runtime with no line may run as several containers: what the app must handle stands under the rows. */
  readonly severalContainers: boolean;
}

/** Only what differs from the answer, as it will run: "1 container, dedicated, up to 4 GB". */
function changeWords(service: PlanService, shape: ProductionShape, settings: RunSettings): string {
  const preset = settingsOf(service, shape, {});
  const words: string[] = [];
  // What it runs on, never "non-HA": the person's question is whether their app runs as several
  // containers at once, so the answer says how many it gets (Karel 12-21 19:27).
  if (settings.ha !== preset.ha || settings.upTo !== preset.upTo)
    words.push(containerWords(service, settings));
  if (settings.cpu !== preset.cpu) words.push(settings.cpu);
  if (settings.cores !== preset.cores) words.push(`up to ${cores(settings.cores)}`);
  if (settings.memory !== preset.memory) words.push(`up to ${gigabytes(settings.memory)}`);
  // A quantity keeps its unit on one line where the answer wraps: "8 cores", never "8 / cores".
  return words.map((word) => word.replace(/(\d) /g, "$1 ")).join(", ");
}

export function productionPlan(
  services: ReadonlyArray<PlanService>,
  shape: ProductionShape,
  edits: PlanEdits,
): ProductionPlan {
  // Standard runs every part on one container, whatever its line says.
  const unread = ({ managed, line }: PlanService) =>
    !managed && line === undefined && shape === "available";
  const rows = services.map((service): PlanRow => {
    const settings = settingsOf(service, shape, edits);
    const preset = settingsOf(service, shape, {});
    const containers = unread(service) ? undefined : containerWords(service, settings);
    const why =
      service.line?.kind === "one" ? becauseSaid("1 container", service.line.because) : undefined;
    return {
      service,
      settings,
      parts: planParts(service, settings, why === undefined ? containers : undefined),
      why,
      price: unread(service) ? undefined : priceOf(service, shape, settings),
      edited: KEYS.some((key) => settings[key] !== preset[key]),
    };
  });
  const core = { usd: shape === "available" ? PRICE_LIST.serious : 0 };
  const total = rows.reduce<Price>(
    (sum, row) => ({
      from: sum.from + (row.price?.from ?? 0),
      upTo: sum.upTo + (row.price?.upTo ?? 0),
    }),
    { from: core.usd, upTo: core.usd },
  );
  const edited = rows.filter((row) => row.edited);
  return {
    rows,
    total: services.some(unread) ? undefined : total,
    core,
    partial: rows.some((row) => row.price === undefined),
    changed: edited.length,
    edited:
      edited.length === 0
        ? undefined
        : `${[...Map.groupBy(edited, (row) => changeWords(row.service, shape, row.settings))].map(([words, rows]) => `${listWords(rows.map((row) => row.service.hostname))}: ${words}`).join("; ")}.`,
    // A part with no price is storage, which Zerops keeps by itself.
    alone: rows.flatMap((row) =>
      row.price === undefined || row.settings.ha ? [] : [row.service.hostname],
    ),
    // By the most a runtime grows to, HA or not: a non-HA worker growing to 4 runs its jobs four times.
    severalContainers: rows.some(
      (row) => row.service.line?.kind === "none" && row.settings.upTo > 1,
    ),
  };
}

/**
 * What an answer means for the people who use the app while a server is updated or fails: a part on
 * one server is offline for 3 to 10 minutes each time its server is updated, which a region can need
 * every week, and until it is back where it fails (docs.zerops.io help/maintenance, 2026-12-24).
 */
function onlineSaid({ alone, rows }: ProductionPlan): string {
  if (alone.length === 0) return "Stays online while servers are updated, and if one fails.";
  if (!rows.some(({ settings }) => settings.ha))
    return "Goes offline for 3 to 10 minutes when its server is updated, sometimes weekly. Longer if it fails.";
  if (ownStays(rows))
    return `Stays online while servers are updated, and if one fails, except ${listWords(alone)}.`;
  // The app's own parts run on one server either way: what it buys is only where the data is kept.
  const kept = dataNamed(
    kindsOf(rows.filter(({ settings }) => settings.ha).map(({ service }) => service)),
  );
  return `Only ${listWords(kept)} ${oneOrMany(kept.length, "stays", "stay")} online. The app runs on one server, so it still goes offline.`;
}

/** Whether the app's own parts stay online, or its services where it has none of its own. */
function ownStays(rows: ReadonlyArray<PlanRow>): boolean {
  const own = rows.filter(({ service }) => !service.managed);
  return (own.length === 0 ? rows : own).some(({ settings }) => settings.ha);
}

/** One line of an answer's picture: the app, or where it keeps its data, and whether it stays online. */
export interface OnlineLine {
  readonly name: "App" | "Database";
  /** `undefined` while it is not known yet. */
  readonly stays: boolean | undefined;
}

/** An answer's picture: its app, and its database where it has one. */
function onlineLines({ rows, total }: ProductionPlan): ReadonlyArray<OnlineLine> {
  const data = rows.filter(({ service }) => isDatabase(service.kind));
  return [
    { name: "App", stays: total === undefined ? undefined : ownStays(rows) },
    ...(data.length === 0
      ? []
      : [{ name: "Database" as const, stays: data.every(({ settings }) => settings.ha) }]),
  ];
}

const DATABASES = /^(?:PostgreSQL|MariaDB|ClickHouse)\b/u;
const isDatabase = (kind: string): boolean => DATABASES.test(kind);

/** Kinds as anyone names them: "the database" for PostgreSQL, a cache or a search by its own name. */
const dataNamed = (kinds: ReadonlyArray<string>): ReadonlyArray<string> => [
  ...new Set(kinds.map((kind) => (isDatabase(kind) ? "the database" : kind))),
];

/** What an answer costs a month, in whole dollars, and why it is a range where it is one. */
function priceSaid(total: Price): { readonly monthly: string; readonly range?: string } {
  const [from, upTo] = [Math.round(total.from), Math.round(total.upTo)];
  if (upTo <= from) return { monthly: `About $${String(from)} a month` };
  return {
    monthly: `About $${String(from)}\u2013${String(upTo)} a month`,
    range: `$${String(from)} a month at rest, up to $${String(upTo)} at its busiest.`,
  };
}

/**
 * What the answer decides for good, as anyone names it (`dataNamed`): a managed service's number of
 * servers can't be changed once it is made.
 */
export const keptForGood = (services: ReadonlyArray<PlanService>): ReadonlyArray<string> =>
  dataNamed(kindsOf(services.filter(({ managed, haOffered }) => managed && haOffered)));

/** Each kind once, without its version: "PostgreSQL". */
const kindsOf = (services: ReadonlyArray<PlanService>): ReadonlyArray<string> => [
  ...new Set(services.map(({ kind }) => kind.replace(/ [\d.]+$/u, ""))),
];

/** What High availability gives of its own: some part on several servers, or nobody could say. */
function availableGives(services: ReadonlyArray<PlanService>): boolean {
  const { rows, total } = productionPlan(services, "available", {});
  return total === undefined || rows.some(({ settings }) => settings.ha);
}

/**
 * What HQ's review says of the merged code (`of`): as kept from its first answer, else as the
 * review says it now, in the very render that answers. What was said of an older merge stands only
 * while the newer one is `checking`.
 */
export function linesStanding<T extends { readonly of: string }>(input: {
  readonly of: string;
  readonly kept: T | undefined;
  readonly read: T | undefined;
  readonly checking: boolean;
}): T | undefined {
  const { of, kept, read, checking } = input;
  if (kept?.of === of) return kept;
  return read ?? (checking ? kept : undefined);
}

/** Whether *Put live* has something to ask: how many answers there are, once that is known. */
export type AnswersKnown = "unknown" | "one" | "both";

/**
 * Two answers, once asked, stay for as long as the window is open; one may become two with a newer
 * merge. Until everything they stand on is `read` (`answersRead`) nothing new is known.
 */
export function answersKnown(
  before: AnswersKnown,
  read: boolean,
  services: ReadonlyArray<PlanService>,
): AnswersKnown {
  if (before === "both" || !read) return before;
  return services.length === 0 || availableGives(services) ? "both" : "one";
}

/** A part the person may still put on more servers themselves, whatever the answer. */
const growsByHand = ({ managed, haOffered, line }: PlanService): boolean =>
  !managed && haOffered && line?.kind === "none";

/**
 * The answers as the services stand under them: what each means, costs and keeps online. High
 * availability is no answer where it would keep nothing more online: the first stands alone. None
 * is said before it is known how many there are.
 */
export function shapesSaying<
  T extends {
    readonly shape: ProductionShape;
    readonly figures: string;
    readonly from?: number | undefined;
    readonly monthly?: string | undefined;
    readonly range?: string | undefined;
    readonly online?: ReadonlyArray<OnlineLine> | undefined;
    readonly grows?: boolean | undefined;
  },
>(
  shapes: ReadonlyArray<T> | undefined,
  services: ReadonlyArray<PlanService>,
  edits: PlanEdits,
  known: AnswersKnown,
): ReadonlyArray<T> | undefined {
  // No answers to give (no setup files) is known at once: nothing will be asked.
  if (known === "unknown" && shapes?.length !== 0) return undefined;
  const both = known !== "one";
  return shapes?.flatMap((choice) => {
    if (!both && choice.shape === "available") return [];
    const plan = productionPlan(services, choice.shape, edits);
    return {
      ...choice,
      from: plan.total?.from,
      ...(plan.total === undefined ? {} : priceSaid(plan.total)),
      online: onlineLines(plan),
      // Where some part's number could not be read, what holds of any plan.
      figures: plan.total === undefined ? choice.figures : onlineSaid(plan),
      ...(!both && plan.alone.length > 0 && services.some(growsByHand) ? { grows: true } : {}),
    };
  });
}

/**
 * The rows as the press sends them (HQ, production services): what each service is created with. A
 * runtime's containers go only where they are not what the answer and its line give: what is sent
 * is kept, and a kept 1 would hold a part on one after its setup says it can run several. An
 * organization's own limit goes too, or HQ would ask Zerops for more than it allows. `open` is each
 * part's public address as the sheet named it (`publicSent`).
 */
export function productionServicesOf(
  plan: ProductionPlan,
  shape: ProductionShape,
  open: Readonly<Record<string, boolean>> = {},
): ProductionServiceChoices {
  return Object.fromEntries(
    plan.rows.map(({ service, settings }) => {
      const given = presetOf(service, shape);
      const { ha, upTo } = settings;
      const isPublic = open[service.hostname];
      return [
        service.hostname,
        {
          ...(service.managed
            ? service.haOffered
              ? { ha }
              : {}
            : ha === given.ha && upTo === given.upTo
              ? {}
              : { ha, maxContainers: upTo }),
          cpuMode: settings.cpu === "shared" ? ("SHARED" as const) : ("DEDICATED" as const),
          maxCpu: settings.cores,
          maxRam: settings.memory,
          ...(isPublic === undefined ? {} : { public: isPublic }),
        },
      ];
    }),
  );
}
