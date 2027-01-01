/**
 * Where a change runs right now, part by part. HQ's `open` names the copy that runs its code now:
 * its Draft's dev copies before Accept and after newer work, its preview after a passing Accept,
 * none once it is merged or closed (a merged one's card opens those copies while they answer, then
 * main's previews, `mergedCardLinks`), with every
 * affected part of it in order, the change's entry part first. Its card and its sheet show every
 * one with an address behind the same button (`changeCardLinks`); while its Accept builds, the copy
 * that still runs beside the build, and where that failed, the part that did not build. A part
 * opens only where it runs the change's code now: one that builds or did not build offers nothing
 * to open, so nothing points at something not built yet. The runs come from its Mate's runs report (zcp
 * `docs/spec-mate.md` §2.8e): those the change changed, and its callers that run as on main beside
 * them. Each opens where every address opens, where opening an asleep one wakes it. A Mate's own
 * main's previews are judged against main's head (`mateMainSites`): with a Stage's doors
 * (`placeSites`), what the next release's links open.
 */
import {
  changeLandings,
  type HqChange,
  type HqOpen,
  type HqOpenRun,
  type HqRun,
  type HqTryItem,
  mainLineOf,
  runsMainSince,
} from "@t3tools/shared/hqChanges";

import type { RunningLine } from "./activity/runningNow.ts";
import type { Answers } from "./placeAddresses.ts";
import { linkOffers, type LinkOffer } from "./linkOffers.ts";
import { PLACE_WORDS } from "./phaseWords.ts";
import { partName } from "./recipeTier.ts";
import { changeCheck } from "./work/checkWords.ts";
import { changeOutcome } from "./work/workStep.ts";

/**
 * How a part's run stands, as its mark draws it: serving, asleep (opening it wakes it), stopped
 * (nothing to open wakes it: a press starts it), starting up, or not built.
 */
export type ChangePartMark = "running" | "asleep" | "stopped" | "busy" | "failed" | "unknown";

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
  /** The part as people read it (`partName`): what its line reads. */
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
  /**
   * The change whose wake starts it, while it is stopped (`copyRunStanding`): HQ's wake of a
   * change's copy starts its stopped processes and wakes its pool (zcp `docs/spec-mate.md` §2.8f).
   */
  readonly start?: { readonly appId: string; readonly number: number };
  /**
   * A Stage's or Production's part: every address its service answers at over the web there, the
   * one it opens first (a part may have several domains), and the place's project, whose Addresses
   * page lists them all.
   */
  readonly addresses?: PartAddresses;
}

/** Where a place's part answers, and the page that lists it (`ChangePart.addresses`). */
export interface PartAddresses {
  /** Its addresses, the one opened first. */
  readonly all: ReadonlyArray<{ readonly url: string; readonly host: string }>;
  /** The Zerops project of its place, whose Addresses page lists them all. */
  readonly projectId: string;
}

/**
 * The place a part runs in: a Draft's dev copy, a change's preview, a Mate's main's preview, Stage
 * or Production. Infrastructure, never a part's word: a part names its service.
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

export const CHANGE_SITES_WORDS = {
  building: "Building",
  /** A Draft's dev copy whose dev server starts, woken or fresh: nothing of it is built. */
  starting: "Starting",
  running: "Running",
  /** A part that runs with no address of its own while its public address is on its way. */
  noAddress: "No public address yet",
  /** A service a release creates in production, while HQ creates it. */
  creating: "Creating",
  /** A service a release was to create, where HQ's creation of it failed. */
  notCreated: "Not created",
  /**
   * A main's preview that runs another commit than the one asked of it (main's head, or its held
   * stage's Update) with nothing building: the gap is no activity, so never "Building".
   */
  behindMain: "Out of date",
  /** A main's preview that builds while the version it ran before still serves, open (#1194). */
  updating: "Serving the previous version · Updating",
  /** A change's copy part stopped with nothing to open that would wake it. */
  stopped: "Stopped",
  /** A part stopped that wakes on use: opening it, or a Draft taking its pool. */
  asleep: "Asleep",
  /** Over the parts a change changed, in the list behind its Open. */
  changedHere: "Changed here",
  /** Over the parts a change brings along unchanged, under them. */
  beside: "Runs beside it",
  /** A place's page that lists every address it answers at. */
  addressesHome: "Domains and addresses",
  /** The way there, on a place's row and at the end of its apps' list. */
  manage: "Manage domains",
} as const;

const MARK: Readonly<
  Record<HqRun["state"], { readonly mark: ChangePartMark; readonly words?: string }>
> = {
  running: { mark: "running", words: CHANGE_SITES_WORDS.running },
  unknown: { mark: "unknown" },
  asleep: { mark: "asleep", words: CHANGE_SITES_WORDS.asleep },
  waking: { mark: "busy", words: "Waking" },
  building: { mark: "busy", words: CHANGE_SITES_WORDS.building },
  failed: { mark: "failed", words: "Didn't build" },
};

/** An address a browser opens: a web page, never a database's or another service's port. */
const opensInBrowser = (url: string): boolean => /^https?:\/\//iu.test(url);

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
  /** Not while it builds with nothing served before, or did not build. */
  readonly serves: boolean;
}

/**
 * How a run of a change's copy stands: as any run, except that one asleep with no address has
 * nothing a person opens to wake it (a worker-only copy, or a dev server stopped), so it reads
 * stopped and a press starts it. zcp's runs say `asleep` for a stopped pool and for stopped
 * processes alike; the press that starts it does both, so the word holds for both.
 */
function copyRunStanding(run: HqRun): RunStanding {
  const standing = runStanding(run);
  return run.state === "asleep" && run.address === undefined
    ? { ...standing, mark: "stopped", words: CHANGE_SITES_WORDS.stopped }
    : standing;
}

/**
 * How a run stands, by its own state alone. No dev copy is ever built: zcp says `building` of one
 * whose dev server starts (zcp `docs/spec-mate.md` §2.8e), so it reads starting.
 */
function runStanding(run: HqRun): RunStanding {
  return {
    ...MARK[run.state],
    ...(run.slot === "dev" && run.state === "building"
      ? { words: CHANGE_SITES_WORDS.starting }
      : {}),
    serves: run.state !== "building" && run.state !== "failed",
  };
}

/**
 * How a main's preview that holds a merged change stands on that change's card: the version it
 * serves holds the change while it builds a later merge, and where that one did not build.
 */
function servedStanding(run: HqRun): RunStanding {
  return run.commit !== null && (run.state === "building" || run.state === "failed")
    ? { ...MARK.running, serves: true }
    : runStanding(run);
}

/**
 * How a main's preview stands against the commit asked of it (`stageHeads`): its activity is its
 * run's own state, never the gap (state synthesis 12-19, #1194). One that builds while a version it
 * ran before still serves keeps that version open and says so; one that runs another commit with
 * nothing building is behind main. The one verdict a Mate's main preview's parts read.
 */
function mainRunStanding(run: HqRun, heads: ReadonlyMap<string, string>): RunStanding {
  const standing = runStanding(run);
  if (run.state === "building" && run.commit !== null)
    return { ...standing, words: CHANGE_SITES_WORDS.updating, serves: true };
  if (
    (run.state === "running" || run.state === "asleep") &&
    runsMainSince(run, heads.get(run.repo), mainLineOf([], heads.get(run.repo))) === false
  )
    return { ...standing, words: CHANGE_SITES_WORDS.behindMain };
  return standing;
}

/**
 * Whether a part's service has a public address on its way: a door in its project that serves
 * nothing yet (`pending` in `placeDoors`, the one address rule: routed, or its zerops.app switch
 * on with a web port). False for a live door, for none, and while its project is unread.
 */
export type AwaitsAddress = (host: string) => boolean;

const AWAITS_NONE: AwaitsAddress = () => false;

/**
 * A Mate's runs, each its report gives no address of (it runs, or zcp cannot tell: a server started
 * by hand is none of zcp's) at its service's own public address, where its project serves one
 * (`doorOf`, the one address rule). A run asleep keeps none: nothing answers there until it starts.
 */
export const runsAtDoors = (
  runs: ReadonlyArray<HqRun> | undefined,
  doorOf: (host: string) => string | undefined,
): ReadonlyArray<HqRun> | undefined =>
  runs?.map((run) => {
    if (run.address !== undefined || (run.state !== "running" && run.state !== "unknown"))
      return run;
    const address = doorOf(run.host);
    return address === undefined ? run : { ...run, address };
  });

/**
 * A Mate's main's previews: its main runs whose stage the Mate tier on `main` declares
 * (`declared`, by hostname), every main run while that tier is unread. zcp reports a main run for
 * every stage service with code in the Mate's project; one main no longer declares (a part a merged
 * change took out, its services waiting for the person's word to delete them) is none of main's
 * parts, and judged against main's head it would read as building main forever. The one answer of
 * which parts main's preview has, which its next release's parts and its building mark read.
 */
export function mainPreviewRuns(
  runs: ReadonlyArray<HqRun> | undefined,
  declared: ReadonlySet<string> | undefined,
): ReadonlyArray<HqRun> {
  return (runs ?? []).filter(
    (run) => run.slot === "main" && (declared === undefined || declared.has(run.host)),
  );
}

/** One of a Mate's previews as its runs report says it stands: its service and its mark. */
export interface PreviewHost {
  readonly host: string;
  /** The change it previews; none for its main's. */
  readonly change: number | undefined;
  readonly mark: ChangePartMark;
  readonly words: string | undefined;
}

/**
 * The services a Mate's previews run in, its main's and each change's own, with how each run stands
 * (`runStanding`): what a list of the Mate's services names them by. A Draft's copy runs in a pool,
 * which the list names by itself.
 */
export function previewHosts(runs: ReadonlyArray<HqRun> | undefined): ReadonlyArray<PreviewHost> {
  return (runs ?? []).flatMap((run) => {
    const change = run.slot === "preview" ? run.change : undefined;
    if (run.slot !== "main" && change === undefined) return [];
    const { mark, words } = runStanding(run);
    return [{ host: run.host, change, mark, words }];
  });
}

/**
 * Whether one of a Mate's main's previews builds now, by its run's own state: after a merge a
 * Preview build waits queued until they build the moved main (zcp B1). A commit gap is no build.
 */
export function mainPreviewBuilds(runs: ReadonlyArray<HqRun> | undefined): boolean {
  return (runs ?? []).some((run) => run.slot === "main" && run.state === "building");
}

/**
 * One run as its part is drawn, opening only while it serves what is asked of it (`RunStanding`).
 * One that runs with no address of its own keeps its part: a change's part never leaves its card
 * for having nothing to open. It says it has no public address yet only while its service's
 * public address is on its way (`awaitsAddress`); a worker or an internal API serves none by
 * design, and says it runs. One zcp cannot tell of (`unknown`) keeps its part,
 * quiet, and opens only where it has an address: zcp reports every run so while one of its own
 * reads fails, and a list whose parts all left for that gap would empty and fill again with each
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
 * The runs of the copy HQ's `open` stands on, in HQ's order (the change's entry part first), each
 * with what HQ says of it (`role`) and the run its Mate's runs report holds for it, where it holds
 * one: a main's preview never, which no change stands on.
 */
function openCopyRuns(
  open: HqOpen,
  runs: ReadonlyArray<HqRun> | undefined,
): ReadonlyArray<{ readonly said: HqOpenRun; readonly run: HqRun }> {
  return (open.runs ?? []).flatMap((said) => {
    const run = runs?.find(
      (candidate) =>
        candidate.slot !== "main" &&
        candidate.repo === said.repo &&
        candidate.part === said.part &&
        candidate.host === said.host &&
        (said.branch === undefined || candidate.branch === said.branch) &&
        (said.change === undefined || candidate.change === said.change),
    );
    return run === undefined ? [] : [{ said, run }];
  });
}

/**
 * Whether a change stands on a run of it, by what HQ's `open` names: not on a preview a push past
 * its accepted version stopped, whose wake starts the Draft's dev copies instead. Undefined while
 * HQ's word on the change is not read.
 */
export function standsOnRun(open: HqOpen | null | undefined, run: HqRun): boolean | undefined {
  if (open === null) return false;
  return open?.runs === undefined ? undefined : openCopyRuns(open, [run]).length > 0;
}

/**
 * Where the copy HQ's `open` stands on runs, by its runs' own slot in its Mate's runs report: a
 * Draft's dev copy, or its preview; unknown while the report holds none of them. The one answer the
 * card, the sheet and the change's status read, never `open.slot`, which HQ leaves null while no
 * run has an address.
 */
export function openCopyAt(
  open: HqOpen | null | undefined,
  runs: ReadonlyArray<HqRun> | undefined,
): "draft" | "preview" | undefined {
  return open == null ? undefined : copyPlace(openCopyRuns(open, runs));
}

/** Whether HQ names a run of a change's copy one the change changed, not a caller. */
const changesIt = (said: HqOpenRun, run: HqRun): boolean => (said.role ?? run.role) !== "caller";

/** The place the runs of a change's copy run in, by their own slot: a Draft's dev copies, or its preview. */
const copyPlace = (
  matched: ReadonlyArray<{ readonly run: HqRun }>,
): "draft" | "preview" | undefined => {
  const slot = matched[0]?.run.slot;
  return slot === undefined ? undefined : slot === "dev" ? "draft" : "preview";
};

/**
 * A stopped Mate's parts (`matesStopped`): its runs report is what it last told HQ before it
 * stopped, so none of its parts runs, opens or wakes until the Mate starts, and each says it is
 * stopped. A part that did not build keeps saying so: that is its build's record, not its run's.
 */
export function stoppedMateParts<Part extends ChangePart>(
  parts: ReadonlyArray<Part>,
): ReadonlyArray<Omit<Part, "address" | "start" | "build">> {
  return parts.map(({ address: _address, start: _start, build: _build, ...part }) =>
    part.mark === "failed"
      ? part
      : { ...part, mark: "stopped" as const, words: CHANGE_SITES_WORDS.stopped },
  );
}

/** A part on a change's card: whether the change changed it, or it runs as on main (a caller). */
export interface CardPart extends ChangePart {
  readonly changed: boolean;
}

/**
 * What a change's card and its sheet show of where it runs (HQ's protocol, Change standing:
 * `open`), one per affected part in one order whatever its state (`inPartOrder`), each
 * changed or a caller:
 * every part of the copy HQ's `open` offers that has an address, or where none has one, each part
 * of the copy that runs, in its state, and of a Preview each part its build names besides
 * (`buildParts`); while its Accept or a Rebuild builds (HQ stands its Draft accepting, or its build
 * is queued or building), each part of the copy that still serves or stopped as the copy draws it,
 * opening the copy that runs (HQ keeps a Draft's dev copy, and a Rebuild's previews, until the new
 * Preview is up), and each other part of the copy and of the build in its build's state, nothing to
 * open; where its build failed, each part of it, the one that did not build saying so. Once it is
 * merged, main's own previews, or its copies until main runs it (`mergedCardLinks`); none once closed.
 */
export type ChangeCardLinks =
  | {
      readonly kind: "copy" | "building" | "failed";
      /** `main`: a merged change's Mate's main's previews, at the addresses that stay. */
      readonly place: "draft" | "preview" | "main";
      /**
       * Merged, and main does not run it yet: main builds, or did not build. Its parts are its own
       * copies while they answer, else none.
       */
      readonly main?: "building" | "failed" | undefined;
      readonly parts: ReadonlyArray<CardPart>;
    }
  | { readonly kind: "none" };

const NO_LINKS: ChangeCardLinks = { kind: "none" };
const OFF = { mark: "unknown" } as const;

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
 * The parts a Preview build says another part of its set calls (`calls`), by part name (`partName`)
 * so a Stage's and a Production's services match them: the entry part is the one nothing calls.
 */
export function calledParts(
  builds: ReadonlyArray<Pick<PreviewBuild, "parts"> | undefined>,
): ReadonlySet<string> {
  return new Set(
    builds.flatMap((build) =>
      (build?.parts ?? []).flatMap(({ calls }) => (calls ?? []).map(partName)),
    ),
  );
}

/** Parts in their order, each one another part calls (`calledParts`) after its callers. */
function callersFirst<Part>(
  parts: ReadonlyArray<Part>,
  called: ReadonlySet<string>,
  name: (part: Part) => string,
): ReadonlyArray<Part> {
  const isCalled = (part: Part) => Number(called.has(partName(name(part))));
  return [...parts].sort((left, right) => isCalled(left) - isCalled(right));
}

/**
 * What orders a change's parts (`changeCardLinks`): the application's front door (HQ's
 * `frontDoor`, a part's name), and the parts another part calls (`calledParts`).
 */
export interface PartOrder {
  readonly frontDoor?: string | undefined;
  readonly called: ReadonlySet<string>;
}

/**
 * A part as a change's card lists it, with the part it is of (`HqRun.part`, the hostname of the part's
 * main's preview).
 */
interface Seat {
  readonly tile: CardPart;
  readonly part: string;
}

/**
 * A change's parts in their one order, whatever its state: its copy's runs, its check's steps
 * and results, and its Preview's runs each come in their own order (HQ's report's, the order the
 * Mate built them in), so a row drawn in theirs reorders as its change moves. The order rests only
 * on what no state changes: the application's front door, then each part before the parts it
 * calls, then by name. Whether the change changed a part is no part of it: a Draft's copy says so
 * of its own runs (a part of the same repository it runs as on main reads unchanged), its check of
 * every part of each repository it covers. Nor is the revision's Try, which its copy offers and its
 * check does not: a Try item stands at its part's place, before that part's own page.
 */
function inPartOrder(seats: ReadonlyArray<Seat>, order: PartOrder): ReadonlyArray<CardPart> {
  const byPart = partOrder(order);
  return [...seats].sort((left, right) => byPart(left.part, right.part)).map(({ tile }) => tile);
}

/** Two parts (`HqRun.part`) in their one order (`inPartOrder`): the entry part leads. */
function partOrder(order: PartOrder): (left: string, right: string) => number {
  const rank = (part: string) => {
    const name = partName(part);
    return [
      order.frontDoor !== undefined && name === partName(order.frontDoor) ? 0 : 1,
      order.called.has(name) ? 1 : 0,
    ] as const;
  };
  return (left, right) => {
    const [a, b] = [rank(left), rank(right)];
    for (const at of [0, 1] as const) if (a[at] !== b[at]) return a[at] - b[at];
    const [l, r] = [partName(left), partName(right)];
    return l < r ? -1 : l > r ? 1 : 0;
  };
}

/**
 * Every part a build names, each once, the first saying wins: until it records what it built,
 * those it builds as changed, as its Mate stated them (`selection`), else every part of each
 * repository it covers that its Mate runs a main's preview of; then the parts its results name (a
 * caller among them), then its steps'. A part its build names before its preview reports a run
 * keeps its place from the build's start. Once its results name what it built, those are its parts:
 * a part of the same repository it did not touch has no preview of the change to open.
 */
function buildParts(
  build: PreviewBuild | undefined,
  runs: ReadonlyArray<HqRun> | undefined,
): ReadonlyArray<{ readonly part: string; readonly changed: boolean }> {
  if (build === undefined) return [];
  const covered = new Set(build.repos.map(({ repo }) => repo));
  const built = (build.parts?.length ?? 0) > 0;
  const selected = built
    ? []
    : (build.selection ??
      (runs ?? []).filter((run) => run.slot === "main" && covered.has(run.repo)));
  const named = new Map<string, { readonly part: string; readonly changed: boolean }>();
  const name = (part: string, changed: boolean) => {
    if (!named.has(partName(part))) named.set(partName(part), { part, changed });
  };
  for (const { part } of selected) name(part, true);
  for (const said of build.parts ?? []) name(said.part, said.role !== "caller");
  for (const step of build.steps ?? []) name(step.part, true);
  return [...named.values()];
}

/**
 * The parts of a build, each once: the copy's parts it keeps the seats of (`seats`), then each
 * part the build names (`buildParts`). While the build runs, a part whose copy still serves or
 * stopped keeps the copy's part, which opens or starts it, and a part nothing says of yet builds;
 * once it failed, every part but the one that did not build is off.
 */
function buildTiles(
  build: PreviewBuild | undefined,
  seats: ReadonlyArray<Seat>,
  running: boolean,
  runs: ReadonlyArray<HqRun> | undefined,
  order: PartOrder,
  moving = false,
): ReadonlyArray<CardPart> {
  const placed = new Map<string, Seat>();
  const place = (name: string, part: string, changed: boolean) => {
    if (!placed.has(name))
      placed.set(name, { tile: { key: name, name, changed, mark: "busy" }, part });
  };
  for (const seat of seats) place(seat.tile.name, seat.part, seat.tile.changed);
  // The copy that runs stays until the new Preview is up (zcp releases a Draft's dev copies only at
  // the take): its part keeps opening it, the card's step telling the build beside it.
  const kept = new Map(
    running
      ? seats.flatMap(({ tile }) =>
          tile.address !== undefined || tile.start !== undefined
            ? [[tile.name, tile] as const]
            : [],
        )
      : [],
  );
  const seated = new Set(seats.map(({ part }) => partName(part)));
  for (const { part, changed } of buildParts(build, runs))
    if (!seated.has(partName(part))) place(partName(part), part, changed);
  // Nothing names a part yet: the build stands as its preview.
  if (placed.size === 0)
    return [
      {
        key: PLACE_WORDS.preview,
        name: PLACE_WORDS.preview,
        changed: true,
        ...(running ? (moving ? MARK.building : OFF) : MARK.failed),
      },
    ];
  const standings = new Map(
    [...placed.values()].map(({ tile, part }) => [
      tile.key,
      build === undefined ? undefined : buildPartStanding(build, part),
    ]),
  );
  return inPartOrder([...placed.values()], order).map((tile) => {
    const standing = standings.get(tile.key);
    if (!running) return { ...tile, ...(standing?.mark === "failed" ? standing : OFF) };
    return kept.get(tile.name) ?? { ...tile, ...(standing ?? (moving ? { mark: "busy" } : OFF)) };
  });
}

/** What a run's own pages call its service. */
const reportedName = (run: HqRun): string | undefined =>
  run.pages !== undefined && "pages" in run.pages ? run.pages.name : undefined;

/** A run a change's card lists as a part: whether the change changed it, or it stands beside its copy. */
interface CardService {
  readonly run: HqRun;
  readonly changed: boolean;
  readonly beside: boolean;
}

/**
 * A change's parts over the runs it stands on: one per offer (`linkOffers`), its name and page, each
 * in its run's state (`standingOf`). What a press selects first is the revision's own Try (`tries`).
 */
function offerSeats(
  { appId, mateProjectId, number }: Pick<HqChange, "appId" | "mateProjectId" | "number">,
  services: ReadonlyArray<CardService>,
  tries: ReadonlyArray<HqTryItem>,
  standingOf: (run: HqRun) => RunStanding,
  awaitsAddress: AwaitsAddress,
  /** Its Mate's runs report: what a Preview's service is called, where its own run says no pages. */
  runs: ReadonlyArray<HqRun> | undefined,
): ReadonlyArray<Seat> {
  const place = { groupId: appId, mateProjectId };
  // A dev copy of the change says its newest name, main's preview the one that is merged.
  const named = (run: HqRun): string | undefined => {
    const alike = (runs ?? []).filter(
      (each) =>
        each.repo === run.repo && each.part === run.part && reportedName(each) !== undefined,
    );
    const said =
      alike.find((each) => each.slot === "dev" && each.change === number) ??
      alike.find((each) => each.slot === "main");
    return said === undefined ? undefined : reportedName(said);
  };
  const byKey = new Map(services.map((service) => [service.run.host, service]));
  const offers = linkOffers(
    services.map(({ run, changed, beside }) => ({
      key: run.host,
      part: run.part,
      repo: run.repo,
      setup: run.setup,
      ports: run.listeners?.map(({ port }) => port),
      changed,
      beside,
      pages: run.pages,
      known: named(run),
      http: run.address !== undefined || (run.listeners?.length ?? 0) > 0,
      origin: run.address,
    })),
    tries,
  );
  return offers.flatMap((offer: LinkOffer): ReadonlyArray<Seat> => {
    const service = byKey.get(offer.service);
    if (service === undefined) return [];
    const { run, changed } = service;
    const { address, ...bare } = runPart(run, standingOf(run), place, awaitsAddress);
    return [
      {
        tile: {
          ...bare,
          key: offer.key,
          name: offer.name,
          ...(address === undefined || offer.url === undefined
            ? {}
            : { address: { ...address, url: offer.url } }),
          // A main's preview beside a Draft is the Mate's: it never starts with the change's copy.
          ...(run.slot !== "main" && bare.mark === "stopped" ? { start: { appId, number } } : {}),
          changed,
        },
        part: run.part,
      },
    ];
  });
}

/** What an open change's card shows of where it runs (`ChangeCardLinks`), from HQ's record and its Mate's runs. */
export function changeCardLinks(
  change: Pick<
    HqChange,
    "appId" | "mateProjectId" | "number" | "state" | "open" | "previewBuild" | "said"
  > & {
    readonly acceptedVersion?:
      | { readonly number: number; readonly try?: ReadonlyArray<HqTryItem> | undefined }
      | undefined;
    readonly standing?: HqChange["standing"] | undefined;
    /** The Draft's revision, where HQ admits the reader to it: its Try leads a Draft's offers. */
    readonly revision?: { readonly try?: ReadonlyArray<HqTryItem> | undefined } | undefined;
  },
  /** Its Mate's runs report. */
  runs: ReadonlyArray<HqRun> | undefined,
  /** Which of its Mate's services have a public address on its way. */
  awaitsAddress: AwaitsAddress,
  /** What orders its parts, the same in every state (`inPartOrder`). */
  order: PartOrder,
): ChangeCardLinks {
  const build = change.previewBuild;
  // The copy that runs now (HQ's `open`), every service a person opens of it:
  // a Draft's beside the main's previews of the parts it did not change.
  const copy = (() => {
    const matched = change.open == null ? [] : openCopyRuns(change.open, runs);
    const at = copyPlace(matched);
    if (at === undefined) return undefined;
    const own = matched.map(({ said, run }) => ({
      // The setup HQ's open copy names, where the run's own report does not.
      run:
        run.setup === undefined && said.setup !== undefined ? { ...run, setup: said.setup } : run,
      changed: changesIt(said, run),
      beside: false,
    }));
    const ownParts = new Set(own.map(({ run }) => run.part));
    const beside =
      at === "draft"
        ? (runs ?? [])
            .filter((run) => run.slot === "main" && !ownParts.has(run.part))
            .map((run) => ({ run, changed: false, beside: true }))
        : [];
    const services = [...own, ...beside];
    // A press selects by the revision it opens (design §5): a Draft's its working revision's Try,
    // a Preview's the accepted version's.
    const tries = (at === "draft" ? change.revision?.try : change.acceptedVersion?.try) ?? [];
    const seats = offerSeats(
      change,
      services,
      tries,
      (run) => (run.slot === "main" ? runStanding(run) : copyRunStanding(run)),
      awaitsAddress,
      runs,
    );
    // A Preview keeps a place for each part its build names (`buildParts`) that its Mate's runs
    // report holds no run of, quiet, with nothing to open: the row never drops a part it built.
    const seated = new Set(seats.map(({ part }) => partName(part)));
    const unreported =
      at === "preview"
        ? buildParts(build, runs).flatMap(({ part, changed }): ReadonlyArray<Seat> =>
            seated.has(partName(part))
              ? []
              : [
                  {
                    tile: { key: part, name: partName(part), changed, ...OFF },
                    part,
                  },
                ],
          )
        : [];
    const all = [...seats, ...unreported];
    return {
      place: at,
      // HQ's `open` has an address where one of its runs has one.
      addressed: change.open?.address != null,
      seats: all,
      parts: inPartOrder(all, order),
    };
  })();
  const check = changeCheck(change);
  if (check?.active) {
    const parts = buildTiles(build, copy?.seats ?? [], true, runs, order, check.says.moving);
    const opensCopy = parts.some((part) => part.address !== undefined || part.start !== undefined);
    return {
      kind: "building",
      place: opensCopy && copy !== undefined ? copy.place : "preview",
      parts,
    };
  }
  // A failed build whose Accept HQ keeps outranks every copy, the Mate's repair in a new dev copy
  // included: its parts are the build's own.
  const failed = (): ChangeCardLinks => ({
    kind: "failed",
    place: "preview",
    parts: buildTiles(build, [], false, runs, order),
  });
  if (check?.failure && change.said?.now.word.endsWith("failed-mate")) return failed();
  // Once HQ hands the Draft back, a copy with an address outranks the failed build; the failed
  // build, a copy with none.
  if (copy?.addressed === true) return { kind: "copy", place: copy.place, parts: copy.parts };
  if (check?.failure) return failed();
  if (copy === undefined || copy.parts.length === 0) return NO_LINKS;
  return { kind: "copy", place: copy.place, parts: copy.parts };
}

/** A merged change's Mate's main as its card reads it: its main runs, and how the merge stands there. */
export interface MergedCardMain {
  /** Its main runs the Mate tier on main declares (`mainPreviewRuns`). */
  readonly runs: ReadonlyArray<HqRun>;
  /** Each repository's `main` as known, oldest first and its head last (`mainLineOf`), by name. */
  readonly lines: ReadonlyMap<string, ReadonlyArray<string>>;
  /** Where the merge stands on them (`mergedMainStanding`). */
  readonly standing: "includes" | "failed" | "updating" | "held" | "behind" | undefined;
}

/**
 * What a merged change's card shows of where it runs. Once every main's preview of the repositories
 * it merged into runs main at or after its merge, those previews, at the addresses that stay: also
 * while main builds or failed a later merge, since what they serve still holds it. Until then its own
 * copies, which its Mate keeps answering until main runs it (zcp `docs/spec-mate.md` §2.8), beside
 * whether main builds or did not build, and also while nobody can tell whether main's preview runs.
 * The copies are proof enough that main is on its way; without
 * one only a run that builds is, never a gap between commits (#1194). None while its stage is held,
 * and none where main's previews open nothing.
 */
export function mergedCardLinks(
  change: Pick<HqChange, "appId" | "mateProjectId" | "number"> & {
    readonly repos: ReadonlyArray<
      Pick<HqChange["repos"][number], "repo" | "head" | "mergedSha" | "landedHead">
    >;
    readonly acceptedVersion?: { readonly try?: ReadonlyArray<HqTryItem> | undefined } | undefined;
    readonly revision?: { readonly try?: ReadonlyArray<HqTryItem> | undefined } | undefined;
  },
  /** Its Mate's runs report. */
  runs: ReadonlyArray<HqRun> | undefined,
  main: MergedCardMain,
  awaitsAddress: AwaitsAddress,
  order: PartOrder,
): ChangeCardLinks {
  const merges = new Map(changeLandings(change).map(({ repo, sha }) => [repo, sha]));
  const tries = change.acceptedVersion?.try ?? change.revision?.try ?? [];
  const tiles = (
    of: ReadonlyArray<HqRun>,
    changes: (run: HqRun) => boolean,
    standingOf: (run: HqRun) => RunStanding,
  ): ReadonlyArray<CardPart> =>
    inPartOrder(
      offerSeats(
        change,
        of.map((run) => ({ run, changed: changes(run), beside: false })),
        tries,
        standingOf,
        awaitsAddress,
        runs,
      ),
      order,
      // A settled change's copy is nobody's to start.
    ).map(({ start: _start, ...tile }) => tile);
  const mains = main.runs.filter((run) => merges.has(run.repo));
  const since = (run: HqRun) =>
    runsMainSince(run, merges.get(run.repo), main.lines.get(run.repo) ?? []);
  const landed = mains.length > 0 && mains.every((run) => since(run) === true);
  // A main preview nobody can tell runs never takes the place of a copy that works.
  const told = mains.every((run) => run.state !== "unknown");
  const atMain = landed ? tiles(main.runs, (run) => merges.has(run.repo), servedStanding) : [];
  const opensMain = atMain.some(({ address }) => address !== undefined);
  if (landed && told) {
    if (opensMain) return { kind: "copy", place: "main", parts: atMain };
    // It runs before its address is there: main is still on its way.
    if (!mains.some((run) => run.state === "running" && awaitsAddress(run.host))) return NO_LINKS;
  }
  // Only a missing service holds a merge no main runs, and a run that awaits one says so.
  const needsService =
    main.standing === "held" && mains.every((run) => (run.awaits?.length ?? 0) > 0);
  if (main.standing === "held" && !needsService && (told || !landed)) return NO_LINKS;
  // Its copies by their change's number, else a dev copy that still runs the head that merged.
  const heads = new Map(
    change.repos.map(({ repo, head, landedHead }) => [repo, landedHead ?? head]),
  );
  const copies = (runs ?? []).filter(
    (run) =>
      run.slot !== "main" &&
      (run.change === undefined
        ? run.slot === "dev" && run.commit !== null && run.commit === heads.get(run.repo)
        : run.change === change.number),
  );
  const slot = copies.some((run) => run.slot === "preview") ? "preview" : "dev";
  const kept = tiles(
    copies.filter((run) => run.slot === slot),
    (run) => run.role !== "caller",
    copyRunStanding,
  );
  const answers = kept.some(({ address }) => address !== undefined);
  const copy = {
    kind: "copy",
    place: slot === "dev" ? "draft" : "preview",
    parts: answers ? kept : [],
  } as const;
  if (landed && !told) {
    if (kept.some(({ address, mark }) => address !== undefined && mark === "running")) return copy;
    return opensMain ? { kind: "copy", place: "main", parts: atMain } : NO_LINKS;
  }
  // Nothing builds until the person allows it: its copy opens, without a word on main's build.
  if (needsService) return answers ? copy : NO_LINKS;
  if (main.standing === "failed") return { ...copy, main: "failed" };
  const builds = mains.some(
    (run) => run.state === "building" && (run.commit === null || since(run) === false),
  );
  return landed || answers || builds ? { ...copy, main: "building" } : NO_LINKS;
}

/**
 * Where a browser opened on a change's Draft copy (`AddressCopy`) goes once that copy no longer
 * serves it: the address its part opens at now, as its card and its sheet offer it (`links`), its
 * Draft's next copy or its Preview, and once merged its Mate's main preview of that part while it
 * runs the merge (`mergedMain`); else why nothing of it runs to show. A part none names follows
 * the change's entry part.
 */
export type CopyFollow =
  | { readonly kind: "runs"; readonly url: string }
  | { readonly kind: "checking" | "failed" | "merged" | "closed" | "gone" };

export function copyFollow(input: {
  readonly change: Pick<HqChange, "open"> & Parameters<typeof changeOutcome>[0];
  /** Its Mate's runs report. */
  readonly runs: ReadonlyArray<HqRun> | undefined;
  /** What its card and its sheet offer to open now (`changeCardLinks`). */
  readonly links: ChangeCardLinks;
  /** The part the copy served (`HqRun.part`); none where its run did not say. */
  readonly part: string | undefined;
  /** Its Mate's main previews, once they run its merge (`mergedMainStanding` `includes`). */
  readonly mergedMain: ReadonlyArray<HqRun> | undefined;
  /** What orders its card's parts (`PartOrder`): a copy of no known part follows the first. */
  readonly order: PartOrder;
}): CopyFollow {
  const { change, runs, links, part } = input;
  const ofPart = (run: HqRun) => part === undefined || run.part === part;
  const ending = changeOutcome(change);
  if (ending === "ended") return { kind: "closed" };
  if (ending === "merged") {
    const byPart = partOrder(input.order);
    const url = [...(input.mergedMain ?? [])]
      .sort((left, right) => byPart(left.part, right.part))
      .find((run) => ofPart(run) && run.address !== undefined)?.address;
    return url === undefined ? { kind: "merged" } : { kind: "runs", url };
  }
  if (links.kind === "failed") return { kind: "failed" };
  if (links.kind === "none") return { kind: "gone" };
  // The run of its part in the copy that runs now; it opens only while it serves.
  const hosts = new Set(
    (change.open == null ? [] : openCopyRuns(change.open, runs)).flatMap(({ run }) =>
      ofPart(run) && run.address !== undefined ? [hostOf(run.address)] : [],
    ),
  );
  const tile = links.parts.find(({ address }) => address !== undefined && hosts.has(address.host));
  if (tile?.address !== undefined) return { kind: "runs", url: tile.address.url };
  return { kind: links.kind === "building" ? "checking" : "gone" };
}

/**
 * A Mate's main preview's parts: one per part, each judged against main's head as a change's part
 * is against its copy, so it opens only while it runs main, the entry part before the parts it
 * calls (`calledParts`), as a place's doors stand. Its Drafts' dev copies, its crewmates' copies
 * and its changes' previews are work in progress, each its change's card's to open. None where its
 * runs report names no main's preview.
 */
export function mateMainSites(
  runs: ReadonlyArray<HqRun> | undefined,
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string>,
  place: PartPlace,
  /** The parts another part calls (`calledParts`): each stands after its callers. */
  called: ReadonlySet<string>,
  /** Its stage, where HQ names it: a held one is judged against its Update and says Behind main. */
  stage?: StageHold | undefined,
  services?: "needs" | "creating",
): ChangeSites | undefined {
  const parts: Array<ChangePart> = [];
  const heads = services ? new Map<string, string>() : stageHeads(mainHeads, stage);
  const behind = services ? [] : stageBehindRepos(stage);
  for (const run of runs ?? []) {
    if (run.slot !== "main") continue;
    const standing = services === "needs" ? servedStanding(run) : mainRunStanding(run, heads);
    const part = runPart(
      run,
      standing.mark === "running" && behind.includes(run.repo)
        ? { ...standing, words: CHANGE_SITES_WORDS.behindMain }
        : standing,
      place,
      AWAITS_NONE,
    );
    // Its parts are what it opens: one that runs with no address opens nothing, but one behind
    // main or updating keeps its part to say so.
    const held =
      part.words === CHANGE_SITES_WORDS.behindMain || part.words === CHANGE_SITES_WORDS.updating;
    if (part.address !== undefined || part.mark !== "running" || held) parts.push(part);
  }
  if (parts.length === 0) return undefined;
  return { place: "main", changed: callersFirst(parts, called, ({ name }) => name), unchanged: [] };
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
export function partsWithBuilds<Part extends ChangePart>(
  parts: ReadonlyArray<Part>,
  builds: ReadonlyMap<string, PartBuild>,
): ReadonlyArray<Part> {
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
 * own). The front door leads, then the entry part before the parts it calls, as a change's build
 * parts stand: never the order of the services' names. Each part carries every address its service
 * answers at (`every`), its door's first.
 */
export function placeSites(
  place: "stage" | "production",
  doors: ReadonlyArray<{
    readonly serviceId: string;
    readonly service: string;
    readonly url: string;
    readonly host: string;
    readonly answers: Answers;
    readonly frontDoor?: boolean;
  }>,
  at: PartPlace,
  /** The parts another part calls (`calledParts`): each stands after its callers. */
  called: ReadonlySet<string>,
  /**
   * Every address the place answers at (`placePage`'s open ones), and its project: each part
   * carries its own (`ChangePart.addresses`).
   */
  every?: {
    readonly projectId: string;
    readonly addresses: ReadonlyArray<{
      readonly serviceId: string;
      readonly url: string;
      readonly host: string;
    }>;
  },
): ChangeSites | undefined {
  if (doors.length === 0) return undefined;
  const ordered = callersFirst(doors, called, ({ service }) => service);
  const led = [
    ...ordered.filter(({ frontDoor }) => frontDoor === true),
    ...ordered.filter(({ frontDoor }) => frontDoor !== true),
  ];
  const parts = led.map(({ serviceId, service, url, host, answers }): ChangePart => {
    // Only what a browser opens: a door's address first, then its service's others.
    const others = (every?.addresses ?? []).filter(
      (other) => other.serviceId === serviceId && other.url !== url && opensInBrowser(other.url),
    );
    return {
      key: serviceId,
      name: service,
      ...(answers === "serves" ? MARK.running : MARK.unknown),
      address: { url, host, ...at },
      ...(every === undefined
        ? {}
        : {
            addresses: {
              all: [
                { url, host },
                ...others.map((other) => ({ url: other.url, host: other.host })),
              ],
              projectId: every.projectId,
            },
          }),
    };
  });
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
  /** The turn's setup stood it up running main. */
  readonly main?: true;
}

/** A part a turn's report draws: main's own (`mateMainSites`), under the word **Main**, or the turn's. */
export interface TurnPart extends ChangePart {
  readonly main?: true;
}

/**
 * The parts a turn left running outside any change, as its report draws them: a part a change's
 * card in the conversation draws (`drawn`, by service) or a service whose run the Mate's runs
 * report ties to a change is that card's alone, and is left out; the rest stand with their run's
 * state where the report names one (a dev server since asleep says so), opening only while that
 * run serves, as a change's part does (`runStanding`), else with what the turn saw, whose words a
 * running part keeps; one whose run zcp cannot tell of (`unknown`) says nothing, as a change's
 * part does. A service that runs main is main's part, as **Open app** draws it (`mains`), and the one
 * the turn's setup stood up on main stands nowhere once main's preview no longer draws it.
 */
export function turnParts(
  services: ReadonlyArray<TurnService>,
  runs: ReadonlyArray<HqRun> | undefined,
  /** The Mate and application it ran for; unknown, its parts offer nothing to open. */
  place: PartPlace | undefined,
  /** The services the conversation's change cards draw as their parts (`changeCardLinks`). */
  drawn: ReadonlySet<string>,
  /** The Mate's main preview's parts (`mateMainSites`); none while they are unread. */
  mains?: ReadonlyArray<ChangePart> | undefined,
): ReadonlyArray<TurnPart> {
  return services.flatMap((service): ReadonlyArray<TurnPart> => {
    if (drawn.has(service.hostname)) return [];
    const onMain = mains?.find(({ key }) => key === service.hostname);
    if (onMain !== undefined) return [{ ...onMain, main: true }];
    if (service.main === true && mains !== undefined) return [];
    const run = runs?.find((candidate) => candidate.host === service.hostname);
    if (run?.change !== undefined) return [];
    const now =
      run !== undefined
        ? runStanding(run)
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
        ...(service.main === true ? { main: true as const } : {}),
        ...(url === undefined || host === undefined || place === undefined || !now.serves
          ? {}
          : { address: { url, host, ...place } }),
      },
    ];
  });
}
