/**
 * Where a change runs right now, part by part. HQ's `open` names the copy that runs its code now:
 * its Draft's dev copies before Accept and after newer work, its preview after a passing Accept,
 * none once it is merged or closed (main's previews are the Mate's, `mateMainSites`), with every
 * affected part of it in order, the change's entry part first. Its sheet lists every one
 * (`changeSites`); its card shows every one with an address (`changeCardLinks`), else, while its
 * Accept builds, the build, and where that failed, the part that did not build. A part opens only
 * where it runs the change's code now: one that builds or did not build offers nothing to open, so
 * no tile points at something not built yet. The runs come from its Mate's runs report (zcp
 * `docs/spec-mate.md` §2.8e): those the change changed, and its callers that run as on main beside
 * them. Each opens where every address opens, where opening an asleep one wakes it. A Mate's own
 * main's previews are judged against main's head (`mateMainSites`): with a Stage's doors
 * (`placeSites`), what the next release's links open.
 */
import {
  type HqChange,
  type HqOpen,
  type HqOpenRun,
  type HqRun,
  runsMainSince,
} from "@t3tools/shared/hqChanges";

import type { RunningLine } from "./activity/runningNow.ts";
import type { Answers } from "./placeAddresses.ts";
import { COPY_WORDS, PLACE_WORDS } from "./phaseWords.ts";
import { partName } from "./recipeTier.ts";
import { copyStanding } from "./work/workStep.ts";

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
   * The accepted version its Preview runs, as the Browser's address menu names it (Preview #14 v1):
   * only where the place is an accepted change's Preview.
   */
  readonly accepted?: { readonly change: number; readonly version: number };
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
} as const;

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

/**
 * The runs of the copy HQ's `open` offers, in HQ's order (the change's entry part first), each
 * with what HQ says of it (`role`) and the run its Mate's runs report holds for it, where it holds
 * one.
 */
function openCopyRuns(
  open: HqOpen,
  runs: ReadonlyArray<HqRun> | undefined,
): ReadonlyArray<{ readonly said: HqOpenRun; readonly run: HqRun }> {
  return (open.runs ?? []).flatMap((said) => {
    const run = runs?.find(
      (candidate) =>
        candidate.slot === open.slot &&
        candidate.repo === said.repo &&
        candidate.part === said.part &&
        candidate.host === said.host &&
        (said.branch === undefined || candidate.branch === said.branch) &&
        (said.change === undefined || candidate.change === said.change),
    );
    return run === undefined ? [] : [{ said, run }];
  });
}

/** Whether HQ names a run of a change's copy one the change changed, not a caller. */
const changesIt = (said: HqOpenRun, run: HqRun): boolean => (said.role ?? run.role) !== "caller";

/** The place a copy HQ's `open` offers runs in. */
const copyPlace = (open: HqOpen): "draft" | "preview" =>
  open.slot === "dev" ? "draft" : "preview";

/**
 * Every affected part of the copy that runs a change's code now, as its sheet lists them: those
 * it changed apart from its callers; none where HQ offers no address.
 */
export function changeSites(
  runs: ReadonlyArray<HqRun> | undefined,
  change: Pick<HqChange, "appId" | "mateProjectId" | "number" | "open"> & {
    readonly acceptedVersion?: { readonly number: number } | undefined;
  },
  /** Which of its Mate's services have a public address on its way. */
  awaitsAddress: AwaitsAddress,
): ChangeSites | undefined {
  const open = change.open;
  if (open == null || open.slot === "main") return undefined;
  const place = { groupId: change.appId, mateProjectId: change.mateProjectId };
  const changed: Array<ChangePart> = [];
  const unchanged: Array<ChangePart> = [];
  for (const { said, run } of openCopyRuns(open, runs)) {
    const part = runPart(run, runStanding(run, false), place, awaitsAddress);
    (changesIt(said, run) ? changed : unchanged).push(part);
  }
  if (changed.length + unchanged.length === 0) return undefined;
  const accepted =
    open.slot === "preview" && change.acceptedVersion !== undefined
      ? { change: change.number, version: change.acceptedVersion.number }
      : undefined;
  return {
    place: copyPlace(open),
    changed,
    unchanged,
    ...(accepted === undefined ? {} : { accepted }),
  };
}

/** A part on a change's card: whether the change changed it, or it runs as on main (a caller). */
export interface CardPart extends ChangePart {
  readonly changed: boolean;
}

/**
 * What a change's card shows of where it runs (HQ's protocol, Change standing: `open`), as tiles,
 * one per affected part in HQ's order (the change's entry part first), each changed or a caller:
 * every part of the copy HQ's `open` offers that has an address, or where none has one, each part
 * of the copy that runs, in its state; while its Accept or a Rebuild builds (HQ stands its Draft
 * accepting, or its build is queued or building), each part of the build in its build's state,
 * nothing to open; where its build failed, each part of it, the one that did not build saying so;
 * none once it is merged or closed. `version`: the version its copy runs, or the one its Draft
 * makes after an accepted one.
 */
export type ChangeCardLinks =
  | {
      readonly kind: "copy" | "building" | "failed";
      readonly place: "draft" | "preview";
      readonly parts: ReadonlyArray<CardPart>;
      readonly version?: number | undefined;
    }
  | { readonly kind: "none" };

const NO_LINKS: ChangeCardLinks = { kind: "none" };

type PreviewBuild = NonNullable<HqChange["previewBuild"]>;

/** How one part of a build stands, by its recorded result, else by the steps it reported. */
function buildPartStanding(
  build: PreviewBuild,
  part: string,
): { readonly mark: ChangePartMark; readonly words?: string } | undefined {
  const outcome = build.parts?.find((said) => said.part === part)?.outcome;
  if (outcome === "failed") return MARK.failed;
  if (outcome === "ok") return { mark: "running" };
  if (outcome !== undefined) return { mark: "unknown" };
  const steps = (build.steps ?? []).filter((step) => step.part === part);
  if (steps.some(({ state }) => state === "failed")) return MARK.failed;
  if (steps.some(({ phase, state }) => phase === "health" && state === "passed"))
    return { mark: "running" };
  return undefined;
}

/**
 * The parts of a build, each once in order: the copy's tiles it keeps the seats of (`seats`), then
 * each part its result or its steps name. A part nothing says of yet builds while the build runs,
 * and rests where it ended.
 */
function buildTiles(
  build: PreviewBuild | undefined,
  seats: ReadonlyArray<CardPart>,
  running: boolean,
): ReadonlyArray<CardPart> {
  const tiles = new Map<string, CardPart>();
  const place = (name: string, changed: boolean) => {
    if (!tiles.has(name)) tiles.set(name, { key: name, name, changed, mark: "busy" });
  };
  for (const seat of seats) place(seat.name, seat.changed);
  for (const said of build?.parts ?? []) place(partName(said.part), said.role !== "caller");
  for (const step of build?.steps ?? []) place(partName(step.part), true);
  // Nothing names a part yet: the build stands as its preview.
  if (tiles.size === 0)
    return [
      {
        key: PLACE_WORDS.preview,
        name: PLACE_WORDS.preview,
        changed: true,
        ...(running ? MARK.building : MARK.failed),
      },
    ];
  const hostOf = (name: string) =>
    [...(build?.parts ?? []), ...(build?.steps ?? [])].find(({ part }) => partName(part) === name)
      ?.part;
  return [...tiles.values()].map((tile) => {
    const host = hostOf(tile.name);
    const standing =
      build === undefined || host === undefined ? undefined : buildPartStanding(build, host);
    const { words: _words, ...bare } = tile;
    return { ...bare, ...(standing ?? { mark: running ? "busy" : "unknown" }) };
  });
}

/**
 * The runs of an open change while HQ offers no address (`open` null): its preview's while HQ
 * runs them (its current revision is its latest Accepted version's: an Accepted version and no
 * Draft standing beside it), else its Draft's dev copies, each part that runs, in its state.
 */
function runsWithoutAddress(
  change: Pick<HqChange, "number" | "state"> & {
    readonly acceptedVersion?: { readonly number: number } | undefined;
    readonly standing?: HqChange["standing"] | undefined;
  },
  runs: ReadonlyArray<HqRun> | undefined,
): { readonly slot: "dev" | "preview"; readonly runs: ReadonlyArray<HqRun> } {
  const standing = copyStanding(change);
  const slot = change.acceptedVersion !== undefined && !standing.ahead ? "preview" : "dev";
  return {
    slot,
    runs: standing.settled
      ? []
      : (runs ?? []).filter((run) => run.slot === slot && run.change === change.number),
  };
}

/** What a change's card shows of where it runs (`ChangeCardLinks`), from HQ's record and its Mate's runs. */
export function changeCardLinks(
  change: Pick<
    HqChange,
    "appId" | "mateProjectId" | "number" | "state" | "open" | "previewBuild"
  > & {
    readonly acceptedVersion?: { readonly number: number } | undefined;
    readonly standing?: HqChange["standing"] | undefined;
  },
  /** Its Mate's runs report. */
  runs: ReadonlyArray<HqRun> | undefined,
  /** Which of its Mate's services have a public address on its way. */
  awaitsAddress: AwaitsAddress,
): ChangeCardLinks {
  const build = change.previewBuild;
  const accepted = change.acceptedVersion?.number;
  const place = { groupId: change.appId, mateProjectId: change.mateProjectId };
  const tile = (run: HqRun, changed: boolean): CardPart => ({
    ...runPart(run, runStanding(run, false), place, awaitsAddress),
    changed,
  });
  const open = change.open;
  // The copy that runs now, every part of it: those with an address where any has one.
  const copy = (() => {
    if (open != null && open.slot !== "main") {
      const matched = openCopyRuns(open, runs);
      const linked = matched.filter(({ run }) => run.address !== undefined);
      return {
        place: copyPlace(open),
        parts: (linked.length > 0 ? linked : matched).map(({ said, run }) =>
          tile(run, changesIt(said, run)),
        ),
      };
    }
    if (open != null) return undefined;
    const quiet = runsWithoutAddress(change, runs);
    return {
      place: quiet.slot === "dev" ? ("draft" as const) : ("preview" as const),
      parts: quiet.runs.map((run) => tile(run, run.role !== "caller")),
    };
  })();
  const buildVersion = build?.version ?? accepted;
  if (copyStanding(change).accepting || build?.state === "queued" || build?.state === "building")
    return {
      kind: "building",
      place: "preview",
      parts: buildTiles(build, copy?.parts ?? [], true),
      ...(build?.origin === "rebuild" && buildVersion !== undefined
        ? { version: buildVersion }
        : accepted === undefined
          ? { version: 1 }
          : { version: accepted + 1 }),
    };
  const version = (at: "draft" | "preview") =>
    at === "preview"
      ? accepted === undefined
        ? {}
        : { version: accepted }
      : accepted === undefined
        ? {}
        : { version: accepted + 1 };
  if (copy !== undefined && copy.parts.length > 0 && open != null)
    return { kind: "copy", place: copy.place, parts: copy.parts, ...version(copy.place) };
  if (build?.state === "failed")
    return {
      kind: "failed",
      place: "preview",
      parts: buildTiles(build, copy?.parts ?? [], false),
      ...(buildVersion === undefined ? {} : { version: buildVersion }),
    };
  if (open != null || copy === undefined || copy.parts.length === 0) return NO_LINKS;
  return { kind: "copy", place: copy.place, parts: copy.parts, ...version(copy.place) };
}

/**
 * The words above a card's tiles: which copy they open and whose work it is, by its version where
 * an earlier one was accepted (a Draft's dev copy, "Draft · Lark's work"), or which version its
 * preview builds or runs ("Preview · version 1").
 */
export function cardLinksLead(
  links: Exclude<ChangeCardLinks, { readonly kind: "none" }>,
  mate: string,
): string {
  if (links.place === "draft") {
    const draft = `${PLACE_WORDS.draft} · ${mate}’s work`;
    return links.version === undefined || links.version < 2
      ? draft
      : `${draft} · version ${String(links.version)}`;
  }
  return links.version === undefined
    ? PLACE_WORDS.preview
    : `${PLACE_WORDS.preview} · version ${String(links.version)}`;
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
