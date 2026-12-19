/**
 * What a change's copy offers a person to open of the services it runs: the one answer its card's
 * tiles draw (the service-links design, docs at `notes/designs/2026-12-16-service-links`, §2 What
 * a page is, §7 What gets the press; Karel's decisions 1 and 4 of 2026-12-16). A surface renders
 * these offers and chooses nothing.
 *
 * A service's pages come from its repository's file at the tree the run serves (`ServicePages`,
 * zcp `docs/spec-mate.md` §2.8g); a service with no entry, or one not read, keeps its plain
 * address under its part's name. Every service a person opens is offered, changed or not: the
 * services the change touched first, then the rest, each in its given order. A service with no
 * public listener is a tile with its state and no press where the copy runs it, and nothing where
 * a main's preview runs it only beside. A press reads the service's name; a page other than its usual one,
 * "name · label"; with no name, the part's logical name (`partName`). Two offers that would read
 * the same gain the smallest distinction: the path, else the part, else the run.
 */
import { isPagePath, type ServicePages } from "@t3tools/shared/hqChanges";

import { partName } from "./recipeTier.ts";

/** One service as a change's copy runs it. */
export interface PlacedService {
  /** The run it is, unique among the services given. */
  readonly key: string;
  /** Its part, by its setup's hostname (`medusastage`): the fallback name is `partName` of it. */
  readonly part: string;
  /** The change touched it, or it runs beside as on main. */
  readonly changed: boolean;
  /** It is no run of the change's copy, only a main's preview beside it: with no page, nothing. */
  readonly beside?: boolean | undefined;
  /** Its entry in the file at the tree it serves; none: not reported. */
  readonly pages?: ServicePages | undefined;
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
  /** A declared page, an undescribed address, or a state-only tile with no press. */
  readonly kind: "page" | "undescribed" | "state";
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
  const part = partName(service.part);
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
 * What a change's copy offers: every service a person opens, those the change touched first, each
 * in the order given. A page opens where its service has an origin and its path stays on it.
 */
export function linkOffers(services: ReadonlyArray<PlacedService>): ReadonlyArray<LinkOffer> {
  const ordered = [
    ...services.filter(({ changed }) => changed),
    ...services.filter(({ changed }) => !changed),
  ];
  const byKey = new Map(services.map((service) => [service.key, service]));
  return distinguished(ordered.flatMap(serviceOffers), byKey).map(
    ({ origin, ...offer }): LinkOffer => {
      const url =
        origin === undefined || offer.path === undefined ? undefined : composed(origin, offer.path);
      return url === undefined ? offer : { ...offer, url };
    },
  );
}
