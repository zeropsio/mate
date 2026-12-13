/**
 * Where a change runs right now, part by part: the one answer its card's line and its tiles read.
 * Its Draft's dev copies before Accept and after newer work, its preview after a passing Accept
 * (whichever HQ's `open` says, never both; from an HQ that names no `open`, its dev copies until
 * it has an Accepted version), once merged its main's previews, never its deleted preview, and once
 * released Production (`productionSites`). A part opens only where it runs the change's code now:
 * one that builds, did not build, or (a main's preview) still runs an older main, offers nothing
 * to open, so no tile points at something not built yet. The parts come from its Mate's runs
 * report (zcp `docs/spec-mate.md` §2.8e); a preview's are those the change changed and those that
 * run as on main beside them (`caller`). Its card and its sheet list them, each opening where
 * every address opens, where opening an asleep one wakes it. A Mate's own main's previews are
 * judged the same way, against main's head (`mateMainSites`).
 */
import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";

import { PLACE_WORDS } from "./phaseWords.ts";
import { partName } from "./recipeTier.ts";

/** How a part's run stands, as its mark draws it: serving, asleep, starting up, or not built. */
export type ChangePartMark = "running" | "asleep" | "busy" | "failed" | "unknown";

/** One part a change runs on: its name, how it stands and where. */
export interface ChangePart {
  readonly key: string;
  /** The part as people read it (`partName`). */
  readonly name: string;
  /** What its tile reads, where that is not its name: the place, where it is the change's one part. */
  readonly label?: string;
  readonly mark: ChangePartMark;
  /** How it stands, in words beside its mark; none where nothing reports it. */
  readonly words?: string;
  /** Where it serves, while it serves the change's code: its Mate's, in its application. */
  readonly address?: {
    readonly url: string;
    readonly host: string;
    readonly groupId: string;
    readonly mateProjectId: string;
  };
}

/** The place a change runs in: its Draft's dev copy, its preview, main's preview, Production. */
export type ChangePlace = "draft" | "preview" | "main" | "production";

/**
 * The parts a change runs on, in the place it runs: those it changed, and those it leaves as on
 * main that run beside them (`caller`), which a card offers only on asking. One changed part reads
 * as the place itself; several read by name after the place's word (`lead`).
 */
export interface ChangeSites {
  readonly place: ChangePlace;
  /** The place's word before several parts' tiles; none where the one part's tile says it. */
  readonly lead?: string;
  readonly changed: ReadonlyArray<ChangePart>;
  readonly unchanged: ReadonlyArray<ChangePart>;
}

/** The place's word on its tiles: the one changed part's own tile, or a word before several. */
export function placedSites(
  place: ChangePlace,
  changed: ReadonlyArray<ChangePart>,
  unchanged: ReadonlyArray<ChangePart>,
): ChangeSites {
  const word = PLACE_WORDS[place];
  const [only] = changed;
  return changed.length === 1 && only !== undefined
    ? { place, changed: [{ ...only, label: word }], unchanged }
    : { place, lead: word, changed, unchanged };
}

export const CHANGE_SITES_WORDS = {
  wakeAndOpen: "Wakes and opens beside the chat",
  building: "Building",
  running: "Running",
  unchanged: (count: number) => `+${count} unchanged`,
} as const;

const MARK: Readonly<
  Record<HqRun["state"], { readonly mark: ChangePartMark; readonly words?: string }>
> = {
  running: { mark: "running", words: CHANGE_SITES_WORDS.running },
  unknown: { mark: "unknown" },
  asleep: { mark: "asleep", words: "Asleep" },
  waking: { mark: "busy", words: "Waking" },
  building: { mark: "busy", words: CHANGE_SITES_WORDS.building },
  failed: { mark: "failed", words: "Didn't build" },
};

const hostOf = (url: string): string | undefined => {
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
};

/** Where a part's address belongs: its Mate's, in its application. */
interface PartPlace {
  readonly groupId: string;
  readonly mateProjectId: string;
}

/**
 * Whether a main's preview still runs an older main: it runs the commit its active version was
 * deployed from (zcp `spec-mate.md` §2.8e), and main has stood at each of `shas` since. A commit zcp
 * cannot tell, or nothing to tell it by, leaves its state alone.
 */
function runsOlderMain(run: HqRun, shas: ReadonlyArray<string | null | undefined>): boolean {
  if (run.commit === null) return false;
  const known = shas.filter((sha): sha is string => typeof sha === "string");
  return known.length > 0 && !known.includes(run.commit);
}

/** How a run stands, as its mark draws it, and whether it serves what is asked of it now. */
export interface RunStanding {
  readonly mark: ChangePartMark;
  readonly words?: string;
  /** Not while it builds, did not build, or still runs an older main. */
  readonly serves: boolean;
}

/** How a run stands; one still on an older main (`olderMain`) is building what is asked of it. */
function runStanding(run: HqRun, olderMain: boolean): RunStanding {
  const behind = run.state !== "failed" && olderMain;
  // Building, not built, or an older main: what it serves is not what is asked of it.
  const serves = !behind && run.state !== "building" && run.state !== "failed";
  return { ...MARK[behind ? "building" : run.state], serves };
}

/**
 * How a main's preview stands against main's head: the one verdict of whether it runs main, which
 * a Mate's own links (`mateMainSites`) and a project's Stage row stand-in (`mainPreviewSites`) read.
 */
export function mainRunStanding(run: HqRun, mainHeads: ReadonlyMap<string, string>): RunStanding {
  return runStanding(run, runsOlderMain(run, [mainHeads.get(run.repo)]));
}

/**
 * One run as its tile draws it, opening only while it serves what is asked of it (`RunStanding`).
 * None where it has no address and is not on its way to one: it offers nothing to try.
 */
function runPart(
  run: HqRun,
  { mark, words, serves }: RunStanding,
  place: PartPlace,
): ChangePart | undefined {
  const host = run.address === undefined ? undefined : hostOf(run.address);
  if (host === undefined && (mark === "running" || mark === "unknown")) return undefined;
  return {
    key: run.host,
    name: partName(run.part),
    mark,
    ...(words === undefined ? {} : { words }),
    ...(run.address === undefined || host === undefined || !serves
      ? {}
      : { address: { url: run.address, host, ...place } }),
  };
}

/** The parts a change runs on, those it changed apart from the rest; none where HQ offers no address. */
export function changeSites(
  runs: ReadonlyArray<HqRun> | undefined,
  change: Pick<HqChange, "appId" | "mateProjectId" | "number" | "open"> & {
    readonly acceptedVersion?: { readonly number: number } | undefined;
    readonly mergedAt?: HqChange["mergedAt"] | undefined;
    readonly repos?:
      | ReadonlyArray<{ readonly repo: string; readonly mergedSha?: string | null }>
      | undefined;
  },
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads?: ReadonlyMap<string, string>,
): ChangeSites | undefined {
  // Main took it (`mergedAt`): it runs where main runs.
  const merged = change.mergedAt != null;
  // Neither the change's landing nor main's head since is an older main, which zcp builds again.
  const olderMain = (run: HqRun): boolean =>
    merged &&
    runsOlderMain(run, [
      change.repos?.find(({ repo }) => repo === run.repo)?.mergedSha,
      mainHeads?.get(run.repo),
    ]);
  if (!merged && (change.open === null || change.open?.slot === "main")) return undefined;
  const slot = merged
    ? "main"
    : (change.open?.slot ?? (change.acceptedVersion === undefined ? "dev" : "preview"));
  const ours = (run: HqRun) =>
    merged
      ? change.repos?.some(({ repo }) => repo === run.repo) === true
      : run.change === change.number;
  const place = { groupId: change.appId, mateProjectId: change.mateProjectId };
  const changed: Array<ChangePart> = [];
  const unchanged: Array<ChangePart> = [];
  for (const run of runs ?? []) {
    if (run.slot !== slot || !ours(run)) continue;
    const part = runPart(run, runStanding(run, olderMain(run)), place);
    if (part !== undefined) (run.role === "caller" ? unchanged : changed).push(part);
  }
  if (changed.length + unchanged.length === 0) return undefined;
  return placedSites(slot === "dev" ? "draft" : slot, changed, unchanged);
}

/**
 * A Mate's own stable place, its main's previews: one tile per part, each judged as a merged
 * change's is (`changeSites`) against main's head, so it opens only while it runs main. Its Drafts'
 * dev copies, its crewmates' copies and its changes' previews are work in progress, each its
 * change's card's to open. None where its runs report names no main's preview.
 */
export function mateMainSites(
  runs: ReadonlyArray<HqRun> | undefined,
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string>,
  place: PartPlace,
): ChangeSites | undefined {
  const parts: Array<ChangePart> = [];
  for (const run of runs ?? []) {
    if (run.slot !== "main") continue;
    const part = runPart(run, mainRunStanding(run, mainHeads), place);
    if (part !== undefined) parts.push(part);
  }
  return parts.length === 0 ? undefined : placedSites("main", parts, []);
}

/**
 * Production's doors, where a released change runs: one per service, each serving and open to the
 * public (`placeDoors` of its open addresses), opened from its Mate's conversation.
 */
export function productionSites(
  doors: ReadonlyArray<{
    readonly serviceId: string;
    readonly service: string;
    readonly url: string;
    readonly host: string;
  }>,
  change: { readonly appId: string; readonly mateProjectId: string },
): ChangeSites | undefined {
  if (doors.length === 0) return undefined;
  const parts = doors.map(({ serviceId, service, url, host }): ChangePart => ({
    key: serviceId,
    name: service,
    mark: "running",
    words: CHANGE_SITES_WORDS.running,
    address: { url, host, groupId: change.appId, mateProjectId: change.mateProjectId },
  }));
  return placedSites("production", parts, []);
}

/** A service a turn left running, as its report hands it over. */
export interface TurnService {
  readonly hostname: string;
  /** Where the turn left it serving; none where it serves no address. */
  readonly url: string | null;
  /** What the turn saw of it: "Dev server running", "Deployed · 227b804". */
  readonly words: string;
  /** Still starting when the turn ended. */
  readonly busy: boolean;
  /** A dev pool asleep now: it wakes on use. */
  readonly asleep: boolean;
}

/**
 * The parts a turn left running outside any change, as its report draws them: a service whose run
 * the Mate's runs report ties to a change is that change card's to draw, and is left out; the rest
 * stand with their run's state where the report names one (a dev server since asleep says so),
 * else with what the turn saw, whose words a running part keeps.
 */
export function turnParts(
  services: ReadonlyArray<TurnService>,
  runs: ReadonlyArray<HqRun> | undefined,
  /** The Mate and application it ran for; unknown, its parts offer nothing to open. */
  place: { readonly groupId: string; readonly mateProjectId: string } | undefined,
): ReadonlyArray<ChangePart> {
  return services.flatMap((service): ReadonlyArray<ChangePart> => {
    const run = runs?.find((candidate) => candidate.host === service.hostname);
    if (run?.change !== undefined) return [];
    const now =
      run !== undefined
        ? MARK[run.state]
        : service.asleep
          ? MARK.asleep
          : { mark: service.busy ? ("busy" as const) : ("running" as const) };
    const url = service.url ?? run?.address;
    const host = url === undefined ? undefined : hostOf(url);
    return [
      {
        key: service.hostname,
        name: run === undefined ? service.hostname : partName(run.part),
        mark: now.mark,
        words: now.mark === "running" ? service.words : (now.words ?? service.words),
        ...(url === undefined || host === undefined || place === undefined
          ? {}
          : { address: { url, host, ...place } }),
      },
    ];
  });
}
