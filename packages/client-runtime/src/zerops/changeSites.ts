/**
 * Where a change runs right now, part by part: the one answer its card's tiles read. Its Draft's
 * dev copies before Accept and after newer work, its preview after a passing Accept (whichever
 * HQ's `open` says, never both; from an HQ that names no `open`, its dev copies until it has an
 * Accepted version); while its Accept's Preview build runs, the previews that build makes, though
 * HQ still offers the Draft's copy (one copy of a monorepo runs one part; the build makes them
 * all); once merged its main's previews, never its deleted preview, and once released
 * Production (`placeSites`). A part opens only where it runs the change's code now: one that
 * builds, did not build, or (a main's preview) still runs an older main, offers nothing to open,
 * so no tile points at something not built yet. The parts come from its Mate's runs report (zcp
 * `docs/spec-mate.md` §2.8e); a preview's are those the change changed and those that run as on
 * main beside them (`caller`). Its card and its sheet list them by service, each opening where
 * every address opens, where opening an asleep one wakes it. A Mate's own main's previews are
 * judged the same way, against main's head (`mateMainSites`): with a Stage's doors
 * (`placeSites`), what the next release's links open.
 */
import { type HqChange, type HqRun, runsMainSince } from "@t3tools/shared/hqChanges";

import type { RunningLine } from "./activity/runningNow.ts";
import type { Answers } from "./placeAddresses.ts";
import { COPY_WORDS, LINK_WORDS } from "./phaseWords.ts";
import { copyStanding } from "./work/workStep.ts";
import { partName } from "./recipeTier.ts";

/** How a part's run stands, as its mark draws it: serving, asleep, starting up, or not built. */
export type ChangePartMark = "running" | "asleep" | "busy" | "failed" | "unknown";

/** A part's build as the platform runs it now: since when, and which of its steps it is on. */
export interface PartBuild {
  /** When it began, ISO. */
  readonly since: string;
  /** The step it is on, from 0, of `steps`: its build container, the build, the deploy. */
  readonly at: number;
  readonly steps: number;
  /** How long such a build usually takes (`previewCheckUsualMs`); none unmeasured. */
  readonly usualMs?: number | undefined;
}

/** One part a change runs on: its name, how it stands and where. */
export interface ChangePart {
  readonly key: string;
  /** The part as people read it (`partName`): what its tile reads. */
  readonly name: string;
  readonly mark: ChangePartMark;
  /** How it stands, in words beside its mark; none where nothing reports it. */
  readonly words?: string;
  /** Its build, while it has nothing to open yet and the platform runs one (`withBuilds`). */
  readonly build?: PartBuild;
  /**
   * Where it serves, while it serves what is asked of it: in its application, and the Mate whose
   * conversation opens it beside, where one runs it (a Stage's or Production's has none).
   */
  readonly address?: {
    readonly url: string;
    readonly host: string;
    readonly groupId: string;
    readonly mateProjectId?: string | undefined;
  };
}

/**
 * The place a part runs in: a Draft's dev copy, a change's preview, a Mate's main's preview, Stage
 * or Production. Infrastructure, never a tile's word: a tile names its service.
 */
export type ChangePlace = "draft" | "preview" | "main" | "stage" | "production";

/**
 * The parts a change runs on, in the place it runs: those it changed, and those it leaves as on
 * main that run beside them (`caller`), which a card offers only on asking.
 */
export interface ChangeSites {
  readonly place: ChangePlace;
  readonly changed: ReadonlyArray<ChangePart>;
  readonly unchanged: ReadonlyArray<ChangePart>;
  /**
   * Beside an accepted change's Preview, its Draft's dev copy, which HQ names (`draftCopy`): its
   * Mate's current work, `ahead` where that is newer than the accepted version; `none` where no
   * dev copy runs now. Absent before Accept, once merged, and from an HQ that names none.
   */
  readonly draft?: DraftCopySites;
  /**
   * The accepted version its Preview runs, as the Browser's address menu names it (Preview #14 v1):
   * only where the place is an accepted change's Preview.
   */
  readonly accepted?: { readonly change: number; readonly version: number };
  /**
   * Beside an unmerged change's copy on a Mate whose stage is held behind main: the repositories
   * it does not touch whose parts it reaches at that stage, which runs an older main
   * (`stageBehindOf`). Absent while none.
   */
  readonly stageBehind?: ReadonlyArray<string>;
}

/** A Mate's stage as its main's previews are judged by (`HqMateStage`): what it is held at. */
export interface StageHold {
  readonly follows: boolean;
  readonly repos: ReadonlyArray<{
    readonly repo: string;
    readonly target: string | null;
    readonly behind: boolean;
  }>;
}

/**
 * The commit each of a Mate's main's previews is asked to run: main's head, unless its stage is
 * held, where it is the Update's commit HQ names, and none where it names none (the stage stays on
 * what it runs, which is then never an older main being built).
 */
export function stageHeads(
  mainHeads: ReadonlyMap<string, string>,
  stage: StageHold | undefined,
): ReadonlyMap<string, string> {
  if (stage === undefined || stage.follows) return mainHeads;
  const heads = new Map(mainHeads);
  for (const { repo, target } of stage.repos) {
    if (target === null) heads.delete(repo);
    else heads.set(repo, target);
  }
  return heads;
}

/** The repositories whose held main's preview runs other than main's head (HQ's `behind`). */
export function stageBehindRepos(stage: StageHold | undefined): ReadonlyArray<string> {
  if (stage === undefined || stage.follows) return [];
  return stage.repos.flatMap(({ repo, behind }) => (behind ? [repo] : []));
}

export interface DraftCopySites {
  readonly changed: ReadonlyArray<ChangePart>;
  readonly unchanged: ReadonlyArray<ChangePart>;
  readonly ahead: boolean;
  /** Its parts sleep. */
  readonly asleep: boolean;
  /**
   * Opening an asleep part wakes this copy by name (HQ names no `wakeDraftRefusal`); without it
   * a wake would reach the Preview instead, so its asleep parts open nothing.
   */
  readonly wakes: boolean;
  readonly version: number;
  /** The repository whose main moved since the Preview was built (`main-moved`). */
  readonly behind?: string | undefined;
}

/**
 * What each copy of an accepted change shows, the lead before its tiles: the Preview the accepted
 * version on today's main, what main becomes when it merges, or on main as it was where main moved
 * since; the Draft its Mate's current work. The Browser's address menu says the same.
 */
export function changeCopyLeads(
  sites: ChangeSites,
  mate: string,
): { readonly preview: string; readonly draft: string } | undefined {
  const draft = sites.draft;
  if (draft === undefined || sites.place !== "preview") return undefined;
  return {
    preview:
      draft.behind === undefined
        ? `${COPY_WORDS.preview} · version ${draft.version} ${COPY_WORDS.onTodaysMain}`
        : `${COPY_WORDS.preview} · version ${draft.version} ${COPY_WORDS.onMainBefore(draft.behind)}`,
    draft: [
      `${COPY_WORDS.draft} · ${mate}’s current work`,
      draft.ahead ? `, ${COPY_WORDS.newerThan(draft.version)}` : "",
      !draft.asleep
        ? ""
        : draft.wakes
          ? "; asleep, opening it wakes it"
          : `; asleep, it wakes when ${mate} works on it again`,
    ].join(""),
  };
}

/**
 * The word before an accepted change's Preview parts on its sheet's line: the copy by its change and
 * version, as the address menu names it, so the Preview stays named while newer work builds in its
 * Draft. None where its place is no accepted Preview.
 */
export function previewCopyLead(sites: ChangeSites | undefined): string | undefined {
  return sites?.place !== "preview" || sites.accepted === undefined
    ? undefined
    : COPY_WORDS.previewOf(sites.accepted.change, sites.accepted.version);
}

export const CHANGE_SITES_WORDS = {
  wakeAndOpen: "Wakes and opens beside the chat",
  building: "Building",
  running: "Running",
  /** A part that runs with no address of its own while its public address is on its way. */
  noAddress: "No public address yet",
  unchanged: (count: number) => `+${count} unchanged`,
  /** Before its parts' names on a sheet's line under the title, where no place is named: what it changes. */
  changes: "Changes",
  /** A service a release creates in production, while HQ creates it. */
  creating: "Creating",
  /** A service a release was to create, where HQ's creation of it failed. */
  notCreated: "Not created",
  /** A held main's preview that runs an older main than main's head. */
  behindMain: "Behind main",
  /** Under an unmerged change's tiles while its Mate's main's preview is held behind main. */
  stageBehind: (repos: ReadonlyArray<string>) =>
    `Parts outside this change run on the main's preview, which is behind main for ${repos.join(", ")}.`,
} as const;

/**
 * The word before a change's parts on its sheet's line that names where they run (its card's own
 * line says it): none for its Draft or its preview, which its lit stop already names; once merged, the next
 * release (main's previews or Stage, never named as such: `LINK_WORDS.next`); once released, Live on
 * Production.
 */
export function placeLead(place: ChangePlace): string | undefined {
  switch (place) {
    case "draft":
    case "preview":
      return undefined;
    case "main":
    case "stage":
      return LINK_WORDS.next;
    case "production":
      return "Live on";
  }
}

/**
 * How a part stands, said after its name on a line of words: nothing while it serves or while
 * nothing reports it, else its state ("asleep", "building", "didn't build").
 */
export function partStandingWords(part: ChangePart): string | undefined {
  if (part.mark === "running" || part.mark === "unknown") return undefined;
  return part.words?.toLowerCase();
}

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

/** Where a part's address belongs: its application, and the Mate whose conversation opens it. */
interface PartPlace {
  readonly groupId: string;
  readonly mateProjectId?: string | undefined;
}

/** How a run stands, as its mark draws it, and whether it serves what is asked of it now. */
export interface RunStanding {
  readonly mark: ChangePartMark;
  readonly words?: string;
  /** Not while it builds, did not build, or still runs an older main. */
  readonly serves: boolean;
  /** It builds what is asked of it: a build, or still on an older main (the building mark). */
  readonly builds: boolean;
}

/** How a run stands; one still on an older main (`olderMain`) is building what is asked of it. */
function runStanding(run: HqRun, olderMain: boolean): RunStanding {
  const behind = run.state !== "failed" && olderMain;
  // Building, not built, or an older main: what it serves is not what is asked of it.
  const serves = !behind && run.state !== "building" && run.state !== "failed";
  return {
    ...MARK[behind ? "building" : run.state],
    serves,
    builds: behind || run.state === "building",
  };
}

/**
 * How a main's preview stands against main's head: the one verdict of whether it runs main, which
 * a Mate's part of the next release (`mateMainSites`) reads.
 */
function mainRunStanding(run: HqRun, mainHeads: ReadonlyMap<string, string>): RunStanding {
  return runStanding(run, runsMainSince(run, [mainHeads.get(run.repo)]) === false);
}

/**
 * Whether a part's service has a public address on its way: a door in its project that serves
 * nothing yet (`pending` in `placeDoors`, the one address rule: routed, or its zerops.app switch
 * on with a web port). False for a live door, for none, and while its project is unread.
 */
export type AwaitsAddress = (host: string) => boolean;

const AWAITS_NONE: AwaitsAddress = () => false;

/**
 * Whether one of a Mate's main's previews builds main now, as its tile's building mark says
 * (`mainRunStanding`): a build, or one still on an older main than main's head, which zcp builds.
 * After a merge, a Preview build waits queued until they run the moved main (zcp B1).
 */
export function mainPreviewBuilds(
  runs: ReadonlyArray<HqRun> | undefined,
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string>,
  /** Its stage, where HQ names it: a held one builds only toward its Update (`stageHeads`). */
  stage?: StageHold | undefined,
): boolean {
  const heads = stageHeads(mainHeads, stage);
  return (runs ?? []).some((run) => run.slot === "main" && mainRunStanding(run, heads).builds);
}

/**
 * One run as its tile draws it, opening only while it serves what is asked of it (`RunStanding`).
 * One that runs with no address of its own keeps its tile: a change's part never leaves its card
 * for having nothing to open. It says it has no public address yet only while its service's
 * public address is on its way (`awaitsAddress`); a worker or an internal API serves none by
 * design, and one whose door is live already (an own domain, the subdomain zcp has yet to report)
 * opens nothing from here: each says it runs. One zcp cannot tell of (`unknown`) keeps its tile,
 * quiet, and opens only where it has an address: zcp reports every run so while one of its own
 * reads fails, and a row whose tiles all left for that gap would empty and fill again with each
 * report.
 */
function runPart(
  run: HqRun,
  standing: RunStanding,
  place: PartPlace,
  awaitsAddress: AwaitsAddress,
): ChangePart {
  const host = run.address === undefined ? undefined : hostOf(run.address);
  const { mark, serves } = standing;
  const words =
    host === undefined && mark === "running" && awaitsAddress(run.host)
      ? CHANGE_SITES_WORDS.noAddress
      : standing.words;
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
  change: Pick<HqChange, "appId" | "mateProjectId" | "number" | "open" | "previewBuild"> & {
    readonly draftCopy?: HqChange["draftCopy"];
    readonly wakeDraftRefusal?: HqChange["wakeDraftRefusal"];
    readonly standing?: HqChange["standing"] | undefined;
    readonly acceptedVersion?: { readonly number: number } | undefined;
    readonly mergedAt?: HqChange["mergedAt"] | undefined;
    readonly repos?:
      | ReadonlyArray<{ readonly repo: string; readonly mergedSha?: string | null }>
      | undefined;
  },
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string> | undefined,
  /** Which of its Mate's services have a public address on its way. */
  awaitsAddress: AwaitsAddress,
  /** Its Mate's stage, where HQ names it: held, its main's previews run what an Update named. */
  stage?: StageHold | undefined,
): ChangeSites | undefined {
  // Main took it (`mergedAt`): it runs where main runs.
  const merged = change.mergedAt != null;
  const heads = mainHeads === undefined ? undefined : stageHeads(mainHeads, stage);
  // Neither the change's landing nor main's head since is an older main, which zcp builds again.
  const olderMain = (run: HqRun): boolean =>
    merged &&
    runsMainSince(run, [
      change.repos?.find(({ repo }) => repo === run.repo)?.mergedSha,
      heads?.get(run.repo),
    ]) === false;
  if (!merged && (change.open === null || change.open?.slot === "main")) return undefined;
  const offered = merged
    ? "main"
    : (change.open?.slot ?? (change.acceptedVersion === undefined ? "dev" : "preview"));
  // An Accept's Preview build runs while HQ still offers the Draft's copy: the parts that build
  // makes stand in its place, each as its preview stands, and open nothing until HQ offers them.
  const previewing =
    offered === "dev" &&
    change.previewBuild?.state === "building" &&
    change.previewBuild.origin !== "describe";
  const slot = previewing ? "preview" : offered;
  const ours = (run: HqRun) =>
    merged
      ? change.repos?.some(({ repo }) => repo === run.repo) === true
      : run.change === change.number;
  const place = { groupId: change.appId, mateProjectId: change.mateProjectId };
  const changed: Array<ChangePart> = [];
  const unchanged: Array<ChangePart> = [];
  for (const run of runs ?? []) {
    if (run.slot !== slot || !ours(run)) continue;
    const standing = runStanding(run, olderMain(run));
    const part = runPart(
      run,
      previewing ? { ...standing, serves: false } : standing,
      place,
      awaitsAddress,
    );
    (run.role === "caller" ? unchanged : changed).push(part);
  }
  if (changed.length + unchanged.length === 0) return undefined;
  const draft =
    slot === "preview" && !previewing && change.acceptedVersion !== undefined
      ? draftCopySites(runs, change, place, awaitsAddress, change.acceptedVersion.number)
      : undefined;
  const accepted =
    slot === "preview" && !previewing && change.acceptedVersion !== undefined
      ? { change: change.number, version: change.acceptedVersion.number }
      : undefined;
  // Unmerged, it reaches every part it does not touch at its Mate's main's preview.
  const touched = new Set((runs ?? []).flatMap((run) => (ours(run) ? [run.repo] : [])));
  const stageBehind = merged ? [] : stageBehindRepos(stage).filter((repo) => !touched.has(repo));
  return {
    place: slot === "dev" ? "draft" : slot,
    changed,
    unchanged,
    ...(draft === undefined ? {} : { draft }),
    ...(accepted === undefined ? {} : { accepted }),
    ...(stageBehind.length === 0 ? {} : { stageBehind }),
  };
}

/**
 * An accepted change's Draft copy beside its Preview, from HQ's `draftCopy`: its dev runs, each
 * opening while it serves. An asleep one opens nothing: opening wakes the Preview, not the Draft
 * copy, until zcp wakes a copy by its slot.
 */
function draftCopySites(
  runs: ReadonlyArray<HqRun> | undefined,
  change: Pick<HqChange, "number"> & {
    readonly draftCopy?: HqChange["draftCopy"];
    readonly wakeDraftRefusal?: HqChange["wakeDraftRefusal"];
    readonly standing?: HqChange["standing"] | undefined;
  },
  place: PartPlace,
  awaitsAddress: AwaitsAddress,
  version: number,
): ChangeSites["draft"] {
  if (change.draftCopy == null) return undefined;
  const wakes = change.wakeDraftRefusal === undefined;
  const changed: Array<ChangePart> = [];
  const unchanged: Array<ChangePart> = [];
  for (const run of runs ?? []) {
    if (run.slot !== "dev" || run.change !== change.number) continue;
    const standing = runStanding(run, false);
    const part = runPart(
      run,
      standing.mark === "asleep" && !wakes ? { ...standing, serves: false } : standing,
      place,
      awaitsAddress,
    );
    const row = run.role === "caller" ? unchanged : changed;
    row.push(part);
  }
  if (changed.length + unchanged.length === 0) return undefined;
  const { ahead, behind } = copyStanding(change);
  return {
    changed,
    unchanged,
    ahead,
    asleep: change.draftCopy.state === "asleep",
    wakes,
    version,
    ...(behind === undefined ? {} : { behind }),
  };
}

/**
 * A Mate's main's previews, where the next release runs in a project with no Stage: one tile per
 * part, each judged as a merged change's is (`changeSites`) against main's head, so it opens only
 * while it runs main. Its Drafts' dev copies, its crewmates' copies and its changes' previews are
 * work in progress, each its change's card's to open. None where its runs report names no main's
 * preview.
 */
export function mateMainSites(
  runs: ReadonlyArray<HqRun> | undefined,
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string>,
  place: PartPlace,
  /** Its stage, where HQ names it: a held one is judged against its Update and says Behind main. */
  stage?: StageHold | undefined,
): ChangeSites | undefined {
  const parts: Array<ChangePart> = [];
  const heads = stageHeads(mainHeads, stage);
  const behind = stageBehindRepos(stage);
  for (const run of runs ?? []) {
    if (run.slot !== "main") continue;
    const standing = mainRunStanding(run, heads);
    const part = runPart(
      run,
      standing.mark === "running" && behind.includes(run.repo)
        ? { ...standing, words: CHANGE_SITES_WORDS.behindMain }
        : standing,
      place,
      AWAITS_NONE,
    );
    // The next release's links are what it opens: one that runs with no address opens nothing, but
    // one held behind main keeps its tile to say so.
    const held = part.words === CHANGE_SITES_WORDS.behindMain;
    if (part.address !== undefined || part.mark !== "running" || held) parts.push(part);
  }
  return parts.length === 0 ? undefined : { place: "main", changed: parts, unchanged: [] };
}

/**
 * The builds the platform runs now, by the service each is on (`runningLines`), as the part that
 * service runs draws its own: one that only waits has not begun, and says nothing yet.
 */
export function partBuilds(
  lines: ReadonlyArray<RunningLine>,
  usualMs: (service: string) => number | undefined,
): ReadonlyMap<string, PartBuild> {
  const builds = new Map<string, PartBuild>();
  for (const { service, trail, waiting, since } of lines) {
    if (service === undefined || trail === undefined || waiting) continue;
    const first = trail.findIndex(({ state }) => state !== "done");
    builds.set(service, {
      since,
      at: first === -1 ? trail.length - 1 : first,
      steps: trail.length,
      usualMs: usualMs(service),
    });
  }
  return builds;
}

/** The parts with each that builds what it has yet to serve carrying its own build. */
export function partsWithBuilds(
  parts: ReadonlyArray<ChangePart>,
  builds: ReadonlyMap<string, PartBuild>,
): ReadonlyArray<ChangePart> {
  if (builds.size === 0) return parts;
  return parts.map((part) => {
    const build = part.mark === "busy" && part.address === undefined && builds.get(part.key);
    return build ? { ...part, build } : part;
  });
}

/** The sites with each part that builds what it has yet to serve carrying its own build. */
export function withBuilds(
  sites: ChangeSites | undefined,
  builds: ReadonlyMap<string, PartBuild>,
): ChangeSites | undefined {
  if (sites === undefined || builds.size === 0) return sites;
  return {
    ...sites,
    changed: partsWithBuilds(sites.changed, builds),
    unchanged: partsWithBuilds(sites.unchanged, builds),
  };
}

/**
 * A shared environment's doors, Stage's or Production's: one per service, each open to the public
 * (`placeDoors` of its open addresses), opened beside the conversation of the Mate it is shown
 * for, where there is one. Each stands as the platform answers for its service: running where it
 * serves, quiet where the platform cannot tell (a service starting, one running a process of its
 * own).
 */
export function placeSites(
  place: "stage" | "production",
  doors: ReadonlyArray<{
    readonly serviceId: string;
    readonly service: string;
    readonly url: string;
    readonly host: string;
    readonly answers: Answers;
  }>,
  at: PartPlace,
): ChangeSites | undefined {
  if (doors.length === 0) return undefined;
  const parts = doors.map(({ serviceId, service, url, host, answers }): ChangePart => ({
    key: serviceId,
    name: service,
    ...(answers === "serves" ? MARK.running : MARK.unknown),
    address: { url, host, ...at },
  }));
  return { place, changed: parts, unchanged: [] };
}

/**
 * The parts a release touches in Production besides its deploys (`releaseEffectParts`): the
 * services it creates, and the services Production runs whose settings it changes.
 */
export interface ReleaseEffectParts {
  readonly created: ReadonlyArray<ChangePart>;
  readonly changed: ReadonlyArray<ChangePart>;
}

/**
 * Each service a release creates or whose settings it changes (`Release.effects`), once, in the
 * effects' order, as a part. A creation stands as HQ says it went (`state`): "Creating" while it is
 * pending, "Not created" once it failed; once done, where HQ does not say, and for a service whose
 * settings it changes, the part stands as the platform answers for it, running where it is active
 * and quiet where it is not or is not read, as a door is (`placeSites`). None opens: a managed
 * service has no page of its own to open.
 */
export function releaseEffectParts(input: {
  readonly effects:
    | ReadonlyArray<{ readonly kind: string; readonly service: string; readonly state?: string }>
    | undefined;
  /** Whether the platform runs each Production service, by hostname; absent while unread. */
  readonly active: ReadonlyMap<string, boolean>;
}): ReleaseEffectParts {
  const platform = (service: string) =>
    input.active.get(service) === true ? MARK.running : MARK.unknown;
  const part = (
    service: string,
    standing: { readonly mark: ChangePartMark; readonly words?: string },
  ) => ({
    key: `effect:${service}`,
    name: service,
    ...standing,
  });
  const created = new Map<string, ChangePart>();
  const changed = new Map<string, ChangePart>();
  for (const { kind, service, state } of input.effects ?? []) {
    if (kind === "create" && !created.has(service))
      created.set(
        service,
        part(
          service,
          state === "pending"
            ? { mark: "busy", words: CHANGE_SITES_WORDS.creating }
            : state === "failed"
              ? { mark: "failed", words: CHANGE_SITES_WORDS.notCreated }
              : platform(service),
        ),
      );
    if (kind === "settings" && !changed.has(service))
      changed.set(service, part(service, platform(service)));
  }
  return { created: [...created.values()], changed: [...changed.values()] };
}

/**
 * Production's doors with the parts a release touches besides them (`releaseEffectParts`), so a
 * service it created or changed stands beside what users open: one a door already shows is the
 * door's.
 */
export function withEffectParts(
  sites: ChangeSites | undefined,
  parts: ReadonlyArray<ChangePart>,
): ChangeSites | undefined {
  const shown = new Set(
    [...(sites?.changed ?? []), ...(sites?.unchanged ?? [])].map(({ name }) => name),
  );
  const added = parts.filter(({ name }) => !shown.has(name));
  if (added.length === 0) return sites;
  if (sites === undefined) return { place: "production", changed: added, unchanged: [] };
  return { ...sites, changed: [...sites.changed, ...added] };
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
 * The parts a turn left running outside any change, as its report draws them: a part a change's
 * card in the conversation draws (`drawn`, by service) or a service whose run the Mate's runs
 * report ties to a change is that card's alone, and is left out; the rest stand with their run's
 * state where the report names one (a dev server since asleep says so), opening only while that
 * run serves, as a change's part does (`runStanding`), else with what the turn saw, whose words a
 * running part keeps; one whose run zcp cannot tell of (`unknown`) says nothing, as a change's
 * part does.
 */
export function turnParts(
  services: ReadonlyArray<TurnService>,
  runs: ReadonlyArray<HqRun> | undefined,
  /** The Mate and application it ran for; unknown, its parts offer nothing to open. */
  place: PartPlace | undefined,
  /** The services the conversation's change cards draw as their parts (`changeSites`). */
  drawn: ReadonlySet<string>,
): ReadonlyArray<ChangePart> {
  return services.flatMap((service): ReadonlyArray<ChangePart> => {
    if (drawn.has(service.hostname)) return [];
    const run = runs?.find((candidate) => candidate.host === service.hostname);
    if (run?.change !== undefined) return [];
    const now =
      run !== undefined
        ? runStanding(run, false)
        : service.asleep
          ? { ...MARK.asleep, serves: true }
          : { mark: service.busy ? ("busy" as const) : ("running" as const), serves: true };
    const url = service.url ?? run?.address;
    const host = url === undefined ? undefined : hostOf(url);
    return [
      {
        key: service.hostname,
        name: run === undefined ? service.hostname : partName(run.part),
        mark: now.mark,
        // One zcp cannot tell of stands quiet: what the turn saw of it may be long past.
        ...(now.mark === "unknown"
          ? {}
          : { words: now.mark === "running" ? service.words : (now.words ?? service.words) }),
        ...(url === undefined || host === undefined || place === undefined || !now.serves
          ? {}
          : { address: { url, host, ...place } }),
      },
    ];
  });
}
