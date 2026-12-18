/**
 * What a release carries and what a roll back takes off and brings back, said from what HQ already
 * stores: the changes it recorded for a release (`releaseChanges`, `Release.history`) joined with
 * the application's change list for their Mate and merge. No repository is compared: a fact HQ
 * has not recorded reads "not known yet", never a box read on view.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module releaseRecorded
 */

import type { HqChange } from "@t3tools/shared/hqChanges";
import type { Release } from "@t3tools/shared/hqRelease";

import type { Moved, MovedCommits } from "./releaseCompare.ts";

/** A change a release carries, as HQ records it: once, however many repositories it touched. */
export interface CarriedChange {
  readonly number: number;
  readonly title: string;
}

type ChangeFacts = Pick<HqChange, "repos" | "number" | "mateProjectId" | "mergedAt">;

/**
 * The changes as the comparison's commits would list them, one commit per change in each repository
 * it merged into, newest merge first: the merge commit where the change list holds it, else a
 * stand-in no stage can sit on, under no repository. The services of a repository are the
 * production runtimes built from it.
 */
export function carriedMoved(input: {
  readonly changes: ReadonlyArray<CarriedChange>;
  /** The application's change list; a carried change it lacks has no Mate and no merge time. */
  readonly known: ReadonlyArray<ChangeFacts>;
  /** `hostname → repository` of the production runtimes. */
  readonly repositories: ReadonlyMap<string, string> | undefined;
}): ReadonlyArray<Moved> {
  const facts = new Map(input.known.map((change) => [change.number, change]));
  const byRepository = new Map<string, Moved["commits"][number][]>();
  const seen = new Set<number>();
  for (const { number, title } of input.changes) {
    if (seen.has(number)) continue;
    seen.add(number);
    const change = facts.get(number);
    const landings: ReadonlyArray<{ readonly repo: string; readonly sha: string | null }> =
      change?.repos.map(({ repo, mergedSha }) => ({ repo, sha: mergedSha })) ?? [
        { repo: "", sha: null },
      ];
    for (const { repo, sha } of landings) {
      const commits = byRepository.get(repo) ?? [];
      commits.push({
        sha: sha ?? `#${String(number)}`,
        subject: title,
        authorName: "",
        at: change?.mergedAt ?? "",
        change: { number, title, mateProjectId: change?.mateProjectId ?? "" },
      });
      byRepository.set(repo, commits);
    }
  }
  return [...byRepository].map(([repository, commits]) => ({
    repository,
    services: [...(input.repositories ?? [])].flatMap(([hostname, repo]) =>
      repo === repository ? [hostname] : [],
    ),
    commits: [...commits].sort((a, b) => b.at.localeCompare(a.at)),
    total: commits.length,
    truncated: false,
  }));
}

/** What a change's parts are named from: production's runtimes, as the recipe says. */
export interface ProductionParts {
  /** `hostname → repository` of the production runtimes. */
  readonly repositories: ReadonlyMap<string, string> | undefined;
  /** `hostname → setup` of the same runtimes. */
  readonly setups: ReadonlyMap<string, string> | undefined;
}

/**
 * The production services a change moves, by name, from its build: each runtime built from a
 * repository where the build lists a part it `changed` with that runtime's setup. A part that only
 * calls a changed one (`caller`) is no change of its own, so it names none. `undefined` where the
 * change has no build record, or the runtimes' setups are not read: then only its repositories say.
 */
export function builtServices(
  change: Pick<HqChange, "previewBuild"> | undefined,
  production: ProductionParts,
): ReadonlyArray<string> | undefined {
  const parts = change?.previewBuild?.parts;
  const { repositories, setups } = production;
  if (parts === undefined || parts.length === 0 || setups === undefined) return undefined;
  const changed = parts.filter((part) => part.role === "changed");
  return [...(repositories ?? [])].flatMap(([hostname, repository]) =>
    changed.some((part) => part.repo === repository && part.setup === setups.get(hostname))
      ? [hostname]
      : [],
  );
}

/**
 * The production services a change moves: those its build changed (`builtServices`), else, with no
 * build recorded, every one built from a repository it merged into.
 */
export function changeServices(
  change: Pick<HqChange, "repos" | "previewBuild">,
  production: ProductionParts,
): ReadonlyArray<string> {
  const built = builtServices(change, production);
  if (built !== undefined) return built;
  const merged = new Set(change.repos.map(({ repo }) => repo));
  return [...(production.repositories ?? [])].flatMap(([hostname, repository]) =>
    merged.has(repository) ? [hostname] : [],
  );
}

/** A change's services from its build (`builtServices`) by number, read from the change list. */
export function builtServicesOf(
  known: ReadonlyArray<Pick<HqChange, "number" | "previewBuild">> | undefined,
  production: ProductionParts,
): (number: number) => ReadonlyArray<string> | undefined {
  return (number) =>
    builtServices(
      known?.find((change) => change.number === number),
      production,
    );
}

/** A commit a release carries that no change landed, as HQ stores it. */
interface OutsideCommit {
  readonly repo: string;
  readonly sha: string;
  readonly subject: string;
  readonly authorName: string;
  readonly at: string;
}

/** HQ's stored commits outside changes as the comparison would list them: no change on a commit. */
export function outsideMoved(input: {
  readonly commits: ReadonlyArray<OutsideCommit>;
  readonly repositories: ReadonlyMap<string, string> | undefined;
}): ReadonlyArray<Moved> {
  const byRepository = new Map<string, Moved["commits"][number][]>();
  for (const { repo, sha, subject, authorName, at } of input.commits) {
    byRepository.set(repo, [
      ...(byRepository.get(repo) ?? []),
      { sha, subject, authorName, at, change: null },
    ]);
  }
  return [...byRepository].map(([repository, commits]) => ({
    repository,
    services: [...(input.repositories ?? [])].flatMap(([hostname, repo]) =>
      repo === repository ? [hostname] : [],
    ),
    commits: [...commits].sort((a, b) => b.at.localeCompare(a.at)),
    total: commits.length,
    truncated: false,
  }));
}

/** What a release would put live from HQ's records: `reading` until HQ recorded the changes. */
export function carriedByRecords(input: {
  readonly carried:
    | { readonly state: "pending" }
    | { readonly state: "known"; readonly changes: ReadonlyArray<CarriedChange> }
    | undefined;
  readonly known: ReadonlyArray<ChangeFacts> | undefined;
  readonly repositories?: ReadonlyMap<string, string> | undefined;
}): MovedCommits {
  return input.carried?.state === "known"
    ? {
        state: "known",
        moved: carriedMoved({
          changes: input.carried.changes,
          known: input.known ?? [],
          repositories: input.repositories,
        }),
      }
    : { state: "reading" };
}

/** One side of a roll back as HQ's release histories say it. */
type RecordedSide =
  | {
      readonly state: "known";
      readonly changes: ReadonlyArray<CarriedChange>;
    }
  /** A release in between has no recorded membership (made before HQ recorded it). */
  | { readonly state: "unrecorded" };

const NOTHING: RecordedSide = { state: "known", changes: [] };
const UNRECORDED: RecordedSide = { state: "unrecorded" };

/**
 * What a roll back from the release production runs to `target` takes off production and brings
 * back, from the releases' recorded histories: each moved production from the one before it,
 * putting on what it carried and taking off what it removed (a roll back's reversed membership).
 * Walked from the older of the two to the newer, what the newer runs and the older did not is
 * what it put on, and what the older ran and the newer does not is what it took off; a change put
 * on and taken off again in between moved nothing. Going to the older one, what was put on leaves
 * and what was taken off comes back; to the newer one, the reverse. A release in between with no
 * recorded membership leaves both sides untold. Once production runs the roll back to `target`,
 * its own history says both sides.
 */
export function rollbackFromHistories(input: {
  /** Newest first, as HQ lists them. */
  readonly releases: ReadonlyArray<Pick<Release, "tag" | "state" | "rollbackOf" | "history">>;
  readonly live: string | undefined;
  readonly target: string;
}): { readonly leaving: RecordedSide; readonly comingBack: RecordedSide } {
  const deployed = input.releases.filter((release) => release.state === "approved");
  // Production runs the roll back to `target` itself: what it took out and brought back is its own
  // record, HQ's history of it (`removed` left production, `changes` came back).
  const made = deployed.find(
    (release) => release.tag === input.live && release.rollbackOf === input.target,
  );
  if (made !== undefined)
    return made.history === undefined
      ? { leaving: UNRECORDED, comingBack: UNRECORDED }
      : {
          leaving: { state: "known", changes: made.history.removed ?? [] },
          comingBack: { state: "known", changes: made.history.changes },
        };
  const liveAt = deployed.findIndex((release) => release.tag === input.live);
  const targetAt = deployed.findIndex((release) => release.tag === input.target);
  if (liveAt < 0 || targetAt < 0) return { leaving: UNRECORDED, comingBack: UNRECORDED };
  if (liveAt === targetAt) return { leaving: NOTHING, comingBack: NOTHING };
  const older = targetAt > liveAt;
  // Newest first, the newer of the two included, the older one not: each moved production from
  // the release before it.
  const between = deployed.slice(Math.min(liveAt, targetAt), Math.max(liveAt, targetAt));
  const histories = between.flatMap((release) =>
    release.history === undefined ? [] : [release.history],
  );
  if (histories.length < between.length) return { leaving: UNRECORDED, comingBack: UNRECORDED };
  // By change, whether the walk put it on or took it off; one moved both ways moved nothing.
  const moved = new Map<number, { readonly change: CarriedChange; readonly on: boolean }>();
  const move = (change: CarriedChange, on: boolean) => {
    const was = moved.get(change.number);
    if (was !== undefined && was.on !== on) moved.delete(change.number);
    else moved.set(change.number, { change, on });
  };
  for (const history of [...histories].reverse()) {
    for (const change of history.removed ?? []) move(change, false);
    for (const change of history.changes) move(change, true);
  }
  const side = (on: boolean): RecordedSide => ({
    state: "known",
    changes: [...moved.values()].flatMap((entry) => (entry.on === on ? [entry.change] : [])),
  });
  return older
    ? { leaving: side(true), comingBack: side(false) }
    : { leaving: side(false), comingBack: side(true) };
}
