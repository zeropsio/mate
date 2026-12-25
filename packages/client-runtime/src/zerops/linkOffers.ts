/**
 * What a change's copy offers a person to open of the services it runs: the one answer its card's
 * tiles draw. A surface renders these offers and chooses nothing.
 *
 * A service's pages come from its repository's file at the tree the run serves (`ServicePages`,
 * zcp `docs/spec-mate.md` §2.8g); a service with no entry, or one not read, keeps its plain
 * address under its part's name. Every service a person opens is offered, changed or not, in the
 * order given (the change's card orders them, `changeCardLinks`). A service with no
 * public listener is a tile with its state and no press where the copy runs it, and nothing where
 * a main's preview runs it only beside. A press reads the service's name; a page other than its usual one,
 * "name · label"; a run whose pages nobody reports (a Preview's) is called as its service's other
 * runs call it (`PlacedService.known`); with no name, the part's logical name (`partName`). Two offers that would read
 * the same gain the smallest distinction: the path, else the part, else the run.
 *
 * The opened revision's Try (design §5) leads: each item a page of its service, or a literal path
 * on it, read "name · caption" (else the page's label, else the name), before every service's own
 * offers; an item whose service or page the copy does not run is left out, never guessed.
 */
import { type HqTryItem, isPagePath, type ServicePages } from "@t3tools/shared/hqChanges";

import { partName } from "./recipeTier.ts";

/** One service as a change's copy runs it. */
export interface PlacedService {
  /** The run it is, unique among the services given. */
  readonly key: string;
  /** Its part, by its setup's hostname (`medusastage`): the fallback name is `partName` of it. */
  readonly part: string;
  /** Its repository: a Try item names its service by repository and setup. */
  readonly repo?: string | undefined;
  /** Its part's `zeropsSetup`, where the runs report says it. */
  readonly setup?: string | undefined;
  /** Its listeners' ports, where known: a Try item's port picks among a setup's services. */
  readonly ports?: ReadonlyArray<number> | undefined;
  /** The change touched it, or it runs beside as on main. */
  readonly changed: boolean;
  /** It is no run of the change's copy, only a main's preview beside it: with no page, nothing. */
  readonly beside?: boolean | undefined;
  /** Its entry in the file at the tree it serves; none: not reported. */
  readonly pages?: ServicePages | undefined;
  /** The name another run of the same service reports, for a run whose own pages are not. */
  readonly known?: string | undefined;
  /** It has a public HTTP listener: only then is an undescribed service offered a press. */
  readonly http: boolean;
  /** The origin its listener is reached at now; none: nothing reaches it yet. */
  readonly origin?: string | undefined;
}

/** One thing a person may open, or one service's state where nothing opens. */
export interface LinkOffer {
  readonly key: string;
  /** The service it opens (`PlacedService.key`). */
  readonly service: string;
  /** What a person reads. */
  readonly name: string;
  /** The opened revision's Try, a declared page, an undescribed address, or a state-only tile. */
  readonly kind: "try" | "page" | "undescribed" | "state";
  /** The change touched its service: the small dot. */
  readonly changed: boolean;
  /** The relative path it opens; none on a state tile. */
  readonly path?: string | undefined;
  /** Where it opens, where its service has an origin and the path stays on it. */
  readonly url?: string | undefined;
}

/** A page path applied to an origin, only where it stays on that origin. */
function composed(origin: string, path: string): string | undefined {
  if (!isPagePath(path)) return undefined;
  try {
    const base = new URL(origin);
    const url = new URL(path, base);
    return url.origin === base.origin ? url.href : undefined;
  } catch {
    return undefined;
  }
}

type Candidate = Omit<LinkOffer, "url"> & { readonly origin?: string | undefined };

/** A service's own offers: its usual page, else each page a person opens, else its state. */
function serviceOffers(service: PlacedService): ReadonlyArray<Candidate> {
  const part = service.known ?? partName(service.part);
  const base = { service: service.key, changed: service.changed, origin: service.origin };
  const state = (name: string): Candidate => ({
    ...base,
    key: service.key,
    name,
    kind: "state",
  });
  const pages = service.pages;
  if (pages === undefined || !("pages" in pages)) {
    if (!service.http) return service.beside === true ? [] : [state(part)];
    return [{ ...base, key: service.key, name: part, kind: "undescribed", path: "/" }];
  }
  const name = pages.name ?? part;
  // Two rival choices are no choice: the pages stand equal (design I8).
  const usual = pages.state === "conflict" ? undefined : pages.usual;
  if (usual === null) return [state(name)];
  const shown = pages.pages.filter(({ purpose }) => purpose === "app" || purpose === "admin");
  // A tool stands in its place's Tools, never on a change's offers, unless the change touched it.
  const tool = pages.pages.length > 0 && pages.pages.every(({ purpose }) => purpose === "tool");
  if (tool && !service.changed) return [];
  if (shown.length === 0) return [state(name)];
  const usualPage = shown.find(({ key }) => key === usual);
  return (usualPage === undefined ? shown : [usualPage]).map((page) => ({
    ...base,
    key: `${service.key}:${page.key}`,
    name:
      page === usualPage || shown.length === 1 || page.label === undefined
        ? name
        : `${name} · ${page.label}`,
    kind: "page",
    path: page.path,
  }));
}

/** What a service is called: its file's name, else its part's. */
const serviceName = (service: PlacedService): string =>
  service.pages !== undefined && "pages" in service.pages && service.pages.name !== undefined
    ? service.pages.name
    : (service.known ?? partName(service.part));

/** The opened revision's Try, in its order: each item on the service it names, where that runs. */
function tryOffers(
  tries: ReadonlyArray<HqTryItem>,
  services: ReadonlyArray<PlacedService>,
): ReadonlyArray<Candidate> {
  return tries.flatMap((item, index): ReadonlyArray<Candidate> => {
    const service = services.find(
      (each) =>
        each.repo === item.repo &&
        each.setup === item.setup &&
        (item.port === undefined || each.ports === undefined || each.ports.includes(item.port)),
    );
    if (service === undefined) return [];
    const pages =
      service.pages !== undefined && "pages" in service.pages ? service.pages : undefined;
    const page =
      item.page === undefined ? undefined : pages?.pages.find(({ key }) => key === item.page);
    if (item.page !== undefined && page === undefined) return [];
    const path = page?.path ?? item.path;
    if (path === undefined || !isPagePath(path)) return [];
    const label =
      item.caption ??
      (page === undefined || page.key === (pages?.state === "described" ? pages.usual : undefined)
        ? undefined
        : page.label);
    const name = serviceName(service);
    return [
      {
        service: service.key,
        changed: service.changed,
        origin: service.origin,
        key: `${service.key}:try:${String(index)}`,
        name: label === undefined ? name : `${name} · ${label}`,
        kind: "try",
        path,
      },
    ];
  });
}

/** Names that would read the same gain the smallest distinction: the path, the part, the run. */
function distinguished(
  candidates: ReadonlyArray<Candidate>,
  services: ReadonlyMap<string, PlacedService>,
): ReadonlyArray<Candidate> {
  const byName = new Map<string, Array<Candidate>>();
  for (const candidate of candidates)
    byName.set(candidate.name, [...(byName.get(candidate.name) ?? []), candidate]);
  return candidates.map((candidate) => {
    const alike = byName.get(candidate.name)!;
    if (alike.length < 2) return candidate;
    const partOf = (each: Candidate) => services.get(each.service)?.part ?? each.service;
    const paths = new Set(alike.map(({ path }) => path));
    const parts = new Set(alike.map(partOf));
    if (paths.size === alike.length && candidate.path !== undefined)
      return { ...candidate, name: `${candidate.name} ${candidate.path}` };
    const by = parts.size === alike.length ? partName(partOf(candidate)) : candidate.service;
    return { ...candidate, name: `${candidate.name} · ${by}` };
  });
}

/**
 * What a change's copy offers: the opened revision's Try first, then every service a person opens,
 * in the order given, less a page the Try already offers and the bare state of a service it opens. A
 * page opens where its service has an origin and its path stays on it.
 */
export function linkOffers(
  services: ReadonlyArray<PlacedService>,
  tries: ReadonlyArray<HqTryItem> = [],
): ReadonlyArray<LinkOffer> {
  const byKey = new Map(services.map((service) => [service.key, service]));
  const tried = tryOffers(tries, services);
  const offered = new Set(tried.map(({ service, path }) => `${service} ${path ?? ""}`));
  // A service the Try opens is no service where nothing opens: its bare state says nothing more.
  const opened = new Set(tried.map(({ service }) => service));
  const own = services
    .flatMap(serviceOffers)
    .filter(({ service, path }) =>
      path === undefined ? !opened.has(service) : !offered.has(`${service} ${path}`),
    );
  return distinguished([...tried, ...own], byKey).map(({ origin, ...offer }): LinkOffer => {
    const url =
      origin === undefined || offer.path === undefined ? undefined : composed(origin, offer.path);
    return url === undefined ? offer : { ...offer, url };
  });
}
