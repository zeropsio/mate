/**
 * Where a change runs, part by part, as its Mate's runs report says (zcp `docs/spec-mate.md`
 * §2.8e): its Draft's dev copies, or its previews, whichever HQ's `open` says the change offers
 * (one, never both), and none where it offers none (merged, closed, nothing running); from an HQ
 * that names no `open`, its dev copies until it has an Accepted version; once merged, the main's
 * previews of its repositories, which carry it only once they run main as it stands since: one
 * that still runs an older main is building it. A preview names the parts
 * the change changed and those that run as on main beside them (`caller`). Its card and its sheet
 * list them, each opening where every address opens, where opening an asleep one wakes it.
 */
import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";

import { partName } from "./recipeTier.ts";

/** How a part's run stands, as its mark draws it: serving, asleep, starting up, or not built. */
export type ChangePartMark = "running" | "asleep" | "busy" | "failed" | "unknown";

/** One part a change runs on: its name, how it stands and where. */
export interface ChangePart {
  readonly key: string;
  /** The part as people read it (`partName`). */
  readonly name: string;
  readonly mark: ChangePartMark;
  /** How it stands, in words beside its mark; none where nothing reports it. */
  readonly words?: string;
  /** Where it serves, while it serves one: its Mate's, in its application. */
  readonly address?: {
    readonly url: string;
    readonly host: string;
    readonly groupId: string;
    readonly mateProjectId: string;
  };
}

/**
 * The parts a change runs on: those it changed, and those it leaves as on main that run beside
 * them (`caller`), which a card offers only on asking.
 */
export interface ChangeSites {
  readonly changed: ReadonlyArray<ChangePart>;
  readonly unchanged: ReadonlyArray<ChangePart>;
}

export const CHANGE_SITES_WORDS = {
  wakeAndOpen: "Wakes and opens beside the chat",
  building: "Building",
  unchanged: (count: number) => `+${count} unchanged`,
} as const;

const MARK: Readonly<
  Record<HqRun["state"], { readonly mark: ChangePartMark; readonly words?: string }>
> = {
  running: { mark: "running", words: "Running" },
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
  // A main's preview runs the commit its active version was deployed from (zcp `spec-mate.md`
  // §2.8e): neither the change's landing nor main's head since is an older main, which zcp builds
  // again from main. A commit zcp cannot tell, or nothing to tell it by, leaves its state alone.
  const olderMain = (run: HqRun): boolean => {
    if (!merged || run.commit === null) return false;
    const known = [
      change.repos?.find(({ repo }) => repo === run.repo)?.mergedSha,
      mainHeads?.get(run.repo),
    ].filter((sha): sha is string => typeof sha === "string");
    return known.length > 0 && !known.includes(run.commit);
  };
  if (!merged && (change.open === null || change.open?.slot === "main")) return undefined;
  const slot = merged
    ? "main"
    : (change.open?.slot ?? (change.acceptedVersion === undefined ? "dev" : "preview"));
  const ours = (run: HqRun) =>
    merged
      ? change.repos?.some(({ repo }) => repo === run.repo) === true
      : run.change === change.number;
  const changed: Array<ChangePart> = [];
  const unchanged: Array<ChangePart> = [];
  for (const run of runs ?? []) {
    if (run.slot !== slot || !ours(run)) continue;
    const host = run.address === undefined ? undefined : hostOf(run.address);
    const { mark, words } =
      MARK[
        run.state === "failed" || run.state === "building" || !olderMain(run)
          ? run.state
          : "building"
      ];
    // A run with no address that is not on its way to one offers nothing to try.
    if (host === undefined && (mark === "running" || mark === "unknown")) continue;
    (run.role === "caller" ? unchanged : changed).push({
      key: run.host,
      name: partName(run.part),
      mark,
      ...(words === undefined ? {} : { words }),
      ...(run.address === undefined || host === undefined
        ? {}
        : {
            address: {
              url: run.address,
              host,
              groupId: change.appId,
              mateProjectId: change.mateProjectId,
            },
          }),
    });
  }
  if (changed.length + unchanged.length === 0) return undefined;
  return { changed, unchanged };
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
