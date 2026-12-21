/**
 * Production's plan before it is created, service by service: what each part runs on as the tile
 * the person picked sets it (*Trying it out*, *For real customers*), the few settings a person may
 * change over it, and what that costs by Zerops' price list (Karel 12-21 14:07, #1545).
 *
 * A prototype: HQ owns the plan when this is built (it reads the reviewed commit, knows which
 * runtime takes traffic and prices it); here the web stands in for it over fixtures, so the dialog
 * can be tried. Edits are kept per hostname over the tile's preset: a value equal to the preset is
 * no edit, so switching the tile keeps what the person changed and drops nothing silently.
 */
import type { PutLiveShapeChoice } from "./putLive.logic";

type ProductionShape = PutLiveShapeChoice["shape"];
import { oneOrMany } from "@t3tools/shared/listWords";

/**
 * What a service is, by what a person may set on it: a runtime that takes traffic (it has ports),
 * a worker (no ports: each copy runs every job), a managed database, cache or search, and storage.
 */
export type PlanRole = "web" | "worker" | "managed" | "storage";

export interface PlanService {
  readonly hostname: string;
  /** "PostgreSQL 18", "Bun 1.4". */
  readonly kind: string;
  readonly role: PlanRole;
  /** A managed type with a highly available variant (`:ha`): only then is it a choice. */
  readonly haOffered: boolean;
}

export type CpuMode = "shared" | "dedicated";

/** The ceilings offered: a short closed set, never a free number. */
export const CEILINGS = [1, 2, 4, 8] as const;
export type Ceiling = (typeof CEILINGS)[number];

export interface ServiceSettings {
  /** Copies always running. */
  readonly always: number;
  /** Copies it may grow to when busy (a web runtime's only). */
  readonly upTo: number;
  readonly cpu: CpuMode;
  readonly cores: Ceiling;
  /** Memory a copy may grow to, in GB. */
  readonly memory: Ceiling;
  readonly highlyAvailable: boolean;
}

export const COPIES_MAX = 6;
export const GROWS_MAX = 10;

export type PlanEdits = Readonly<Record<string, Partial<ServiceSettings>>>;

/** What a tile sets: shared processors everywhere, 2 cores and 2 GB a copy may grow to. */
export function presetOf(service: PlanService, shape: ProductionShape): ServiceSettings {
  const customers = shape === "available";
  return {
    always: service.role === "web" && customers ? 2 : 1,
    upTo: service.role === "web" && customers ? 3 : 1,
    cpu: "shared",
    cores: 2,
    memory: 2,
    highlyAvailable: service.haOffered && customers,
  };
}

const KEYS = ["always", "upTo", "cpu", "cores", "memory", "highlyAvailable"] as const;

/** The settings a service runs with: the tile's preset under the person's edits. */
export function settingsOf(
  service: PlanService,
  shape: ProductionShape,
  edits: PlanEdits,
): ServiceSettings {
  const merged = { ...presetOf(service, shape), ...edits[service.hostname] };
  // Growth never stands below what always runs; a worker never grows by load.
  const upTo = service.role === "web" ? Math.max(merged.upTo, merged.always) : merged.always;
  return { ...merged, upTo, highlyAvailable: service.haOffered && merged.highlyAvailable };
}

/** The edits after one change: a value back at the preset is no edit any more. */
export function editPlan(
  edits: PlanEdits,
  service: PlanService,
  shape: ProductionShape,
  change: Partial<ServiceSettings>,
): PlanEdits {
  const preset = presetOf(service, shape);
  const next: Record<string, unknown> = { ...edits[service.hostname], ...change };
  if (change.always !== undefined && service.role === "web") {
    const upTo = (next["upTo"] as number | undefined) ?? preset.upTo;
    if (upTo < change.always) next["upTo"] = change.always;
  }
  for (const key of KEYS) if (next[key] === preset[key]) delete next[key];
  const rest = Object.fromEntries(
    Object.entries(edits).filter(([hostname]) => hostname !== service.hostname),
  );
  return Object.keys(next).length === 0
    ? rest
    : { ...rest, [service.hostname]: next as Partial<ServiceSettings> };
}

/**
 * Zerops' price list (docs, billing/pricing, read 2026-12-21), per 30 days: a core $0.60 shared or
 * $6 dedicated, RAM $3 per GB, disk $0.10 per GB, the Serious core $10. A copy at rest is taken as 1
 * core, 0.5 GB and 1 GB of disk; storage is billed by what it holds and is not priced here.
 */
export const PRICE_LIST = {
  date: "21 Dec 2026",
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
  settings: ServiceSettings,
): { readonly rest: number; readonly grown: number } {
  switch (service.role) {
    case "web":
      return { rest: settings.always, grown: settings.upTo };
    case "worker":
      return { rest: settings.always, grown: settings.always };
    case "managed":
      return settings.highlyAvailable ? { rest: 3, grown: 3 } : { rest: 1, grown: 1 };
    case "storage":
      return { rest: 0, grown: 0 };
  }
}

export interface Price {
  readonly from: number;
  readonly upTo: number;
}

export function priceOf(service: PlanService, settings: ServiceSettings): Price | undefined {
  if (service.role === "storage") return undefined;
  const { rest, grown } = containersOf(service, settings);
  const core = PRICE_LIST.core[settings.cpu];
  const copy = (cores: number, memoryGb: number) =>
    cores * core + memoryGb * PRICE_LIST.ramPerGb + PRICE_LIST.rest.diskGb * PRICE_LIST.diskPerGb;
  return {
    from: rest * copy(PRICE_LIST.rest.cores, PRICE_LIST.rest.memoryGb),
    upTo: grown * copy(settings.cores, settings.memory),
  };
}

const copies = (count: number) => `${count} ${oneOrMany(count, "copy", "copies")}`;

/** A row's plan in words: "2 copies, grows to 3", "Highly available", "One server". */
export function planWords(service: PlanService, settings: ServiceSettings): string {
  const dedicated = settings.cpu === "dedicated" ? ", dedicated" : "";
  switch (service.role) {
    case "web":
      return settings.upTo > settings.always
        ? `${copies(settings.always)}, grows to ${settings.upTo}${dedicated}`
        : `${copies(settings.always)}${dedicated}`;
    case "worker":
      return `${copies(settings.always)}${dedicated}`;
    case "managed":
      return `${settings.highlyAvailable ? "Highly available" : "One server"}${dedicated}`;
    case "storage":
      return "Billed by what it stores";
  }
}

export interface PlanRow {
  readonly service: PlanService;
  readonly settings: ServiceSettings;
  readonly words: string;
  readonly price: Price | undefined;
  readonly edited: boolean;
}

export interface ProductionPlan {
  readonly rows: ReadonlyArray<PlanRow>;
  /** The services together with the core the tile sets, a month. */
  readonly total: Price;
  readonly core: { readonly name: "Lightweight" | "Serious"; readonly usd: number };
  /** Some row has no price (storage): the total is a floor. */
  readonly partial: boolean;
  /** How many services the person changed from the tile. */
  readonly changed: number;
  /** What the picked tile no longer promises, said on it: "Changed: app to 1 copy." */
  readonly edited: string | undefined;
  /** Some runtime runs as several copies: what the app must handle stands under the rows. */
  readonly severalCopies: boolean;
}

/** Only what differs from the tile: "2 copies, dedicated", "one server". */
function changeWords(
  service: PlanService,
  shape: ProductionShape,
  settings: ServiceSettings,
): string {
  const preset = presetOf(service, shape);
  const words: string[] = [];
  if (settings.highlyAvailable !== preset.highlyAvailable)
    words.push(settings.highlyAvailable ? "highly available" : "one server");
  if (settings.always !== preset.always) words.push(copies(settings.always));
  if (service.role === "web" && settings.upTo !== preset.upTo)
    words.push(`grows to ${settings.upTo}`);
  if (settings.cpu !== preset.cpu) words.push(settings.cpu);
  if (settings.cores !== preset.cores)
    words.push(`up to ${settings.cores} ${oneOrMany(settings.cores, "core", "cores")}`);
  if (settings.memory !== preset.memory) words.push(`up to ${settings.memory} GB`);
  return words.join(", ");
}

export function productionPlan(
  services: ReadonlyArray<PlanService>,
  shape: ProductionShape,
  edits: PlanEdits,
): ProductionPlan {
  const rows = services.map((service) => {
    const settings = settingsOf(service, shape, edits);
    return {
      service,
      settings,
      words: planWords(service, settings),
      price: priceOf(service, settings),
      edited: KEYS.some((key) => {
        const value = edits[service.hostname]?.[key];
        return value !== undefined && value !== presetOf(service, shape)[key];
      }),
    };
  });
  const core =
    shape === "available"
      ? ({ name: "Serious", usd: PRICE_LIST.serious } as const)
      : ({ name: "Lightweight", usd: 0 } as const);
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
    total,
    core,
    partial: rows.some((row) => row.price === undefined),
    changed: edited.length,
    edited:
      edited.length === 0
        ? undefined
        : `Changed: ${edited.map((row) => `${row.service.hostname} ${changeWords(row.service, shape, row.settings)}`).join("; ")}.`,
    severalCopies: rows.some(
      (row) =>
        row.service.role !== "managed" && row.service.role !== "storage" && row.settings.always > 1,
    ),
  };
}
