/**
 * What people call an app: the name its repository gives its service in its file of pages (zcp
 * `docs/spec-mate.md` §2.8g), as a run reports it (`HqRun.pages`), else its part's name
 * (`partName`). Every list of apps reads its names here: a change's card (`linkOffers`), a Mate's own
 * app (`mateMainSites`), a Stage's and Production's (`placeSites`) and a turn's report (`turnParts`).
 * Only the name people read comes from here; keys, hosts and matching stay on the part.
 */
import type { HqRun } from "@t3tools/shared/hqChanges";

import { partName } from "./recipeTier.ts";

/** What a run's own pages call its service. */
const reportedName = (run: HqRun): string | undefined =>
  run.pages !== undefined && "pages" in run.pages ? run.pages.name : undefined;

/** Which run's name stands first: main's, then a dev copy's, then a preview's. */
const SLOT_RANK: Readonly<Record<HqRun["slot"], number>> = { main: 0, dev: 1, preview: 2 };

/**
 * The first name these runs report: those `first` picks, then main's before a dev copy's, then by
 * host, and runs alike in all of it in the order given, so a report that lists its runs in another
 * order names the same.
 */
function firstName(
  runs: ReadonlyArray<HqRun>,
  first: (run: HqRun) => boolean = () => false,
): string | undefined {
  const rank = (run: HqRun) => [first(run) ? 0 : 1, SLOT_RANK[run.slot]] as const;
  const [named] = runs
    .filter((run) => reportedName(run) !== undefined)
    .toSorted((left, right) => {
      const [a, b] = [rank(left), rank(right)];
      for (const at of [0, 1] as const) if (a[at] !== b[at]) return a[at] - b[at];
      return left.host < right.host ? -1 : left.host > right.host ? 1 : 0;
    });
  return named === undefined ? undefined : reportedName(named);
}

/**
 * What the service a run runs is called: the name its own run reports; else the name another run
 * of the same service (repository and part) reports, main's before a dev copy's, but on a change's
 * card (`change`) its own dev copy's newest name before main's, and no other dev copy's; else its
 * part's name.
 */
export function serviceName(
  run: HqRun,
  /** Its Mate's runs report. */
  runs: ReadonlyArray<HqRun> | undefined,
  /** The change whose card lists it, where one does. */
  change?: number,
): string {
  const alike = (runs ?? []).filter(
    (each) =>
      each.repo === run.repo &&
      each.part === run.part &&
      (change === undefined || each.slot === "main" || each.change === change),
  );
  return (
    reportedName(run) ??
    firstName(
      alike,
      change === undefined ? undefined : (each) => each.slot === "dev" && each.change === change,
    ) ??
    partName(run.part)
  );
}

/**
 * What a shared environment's service is called, a Stage's or Production's, which no run reports:
 * the name the application's Mates' runs of its part report (`partName` of their part is the
 * service), main's before the others'; else the service's own name.
 */
export function placeServiceName(
  service: string,
  /** The runs of the application's Mates, each Mate's in one order. */
  runs: ReadonlyArray<HqRun>,
): string {
  return firstName(runs.filter((run) => partName(run.part) === service)) ?? service;
}

/** One name of a list, with what can tell it from another that reads the same. */
export interface ListedName {
  readonly name: string;
  /** Its part (`HqRun.part`), or a shared environment's service. */
  readonly part: string;
  /** The run or service it is, unique in its list. */
  readonly key: string;
  /** The page it opens, where it opens one. */
  readonly path?: string | undefined;
}

/**
 * A list's names, each that would read as another does given the smallest distinction: the path,
 * else the part, else the run.
 */
export function distinctNames(names: ReadonlyArray<ListedName>): ReadonlyArray<string> {
  const byName = new Map<string, Array<ListedName>>();
  for (const listed of names) byName.set(listed.name, [...(byName.get(listed.name) ?? []), listed]);
  return names.map((listed) => {
    const alike = byName.get(listed.name)!;
    if (alike.length < 2) return listed.name;
    const paths = new Set(alike.map(({ path }) => path));
    if (paths.size === alike.length && listed.path !== undefined)
      return `${listed.name} ${listed.path}`;
    const parts = new Set(alike.map(({ part }) => part));
    return `${listed.name} · ${parts.size === alike.length ? partName(listed.part) : listed.key}`;
  });
}
