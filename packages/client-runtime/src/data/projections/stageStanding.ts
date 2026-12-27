/**
 * A Stage's standing, the one owner: where one Stage place stands (setting up, building, ahead of
 * production, failed, following another source, or what its runtime says), where one Work's merge
 * stands on Stage, what each Stage service runs, and where each change a release carries stands
 * there. Every surface (Places, the Overview, the project's addresses, the release review) reads these
 * answers; `stageLine` only words them.
 *
 * Nothing here reads the network: the evidence is the application's flow (HQ's environments and
 * deploys) and its Work. Shas compare whole: a commit spelled short is first resolved to the one
 * listed commit it begins, and one that begins none, or two, places nothing.
 *
 * @module stageStanding
 */
import { changeLandings, type HqChange } from "@t3tools/shared/hqChanges";

import type { GroupFlowStop } from "../../zerops/groupFlow.ts";
import { flowLandings } from "../../zerops/projectFlow.ts";
import type { EnvironmentServiceState } from "../../zerops/groupRows.ts";
import { jobFailed, jobInFlight } from "../../zerops/hq/environments.ts";
import { operationFailureWords } from "../../zerops/hq/operationFailure.ts";
import { sameSha } from "../../zerops/stageMarks.ts";
import { resolveCommit, sameCommit } from "../../zerops/versionName.ts";
import {
  gitStageForMerge,
  type GitStage,
  type StageStanding,
} from "../../zerops/work/stageLine.ts";
import { workBuildFailed } from "../../zerops/work/workStep.ts";
import { changeWorkKey, type AppWorkRead, type AppWorkRow } from "./appWork.ts";
import { hqOperationOf } from "./hqOperation.ts";
import { unknownWords, type PlaceLineRead } from "./place/placeLine.ts";
import { placeCreation } from "./placeOperations.ts";
import type { CanonicalProjectFlow } from "./projectFlow.ts";

type Environment = CanonicalProjectFlow["environmentInputs"][number];
type Release = AppWorkRead["answer"];
type StageFlow = Pick<
  CanonicalProjectFlow,
  "ladder" | "environmentInputs" | "stageEnvironments" | "merged" | "repos"
> & {
  readonly release: Pick<CanonicalProjectFlow["release"], "entries" | "git" | "repositories">;
  /** Each Stage's own creation (`CanonicalProjectFlow.stageCreations`); absent: none. */
  readonly stageCreations?: CanonicalProjectFlow["stageCreations"] | undefined;
};

function gitStage(flow: Pick<StageFlow, "release">, stage: Environment): GitStage | undefined {
  if (stage.target.kind !== "git") return undefined;
  const base = { kind: "git", branch: stage.target.branch, place: stage.id } as const;
  const delivery = stage.git;
  if (delivery === undefined) return undefined;
  const pushes = delivery.repositories.flatMap(({ job }) => (job === undefined ? [] : [job]));
  const entries = flow.release.entries;
  return {
    ...base,
    pushes,
    complete: delivery.repositories.length > 0 && delivery.repositories.length === pushes.length,
    coversRelease:
      entries.length > 0 &&
      entries.every(({ service, commit }) => {
        const repo =
          flow.release.git === undefined ? flow.release.repositories?.get(service) : service;
        return pushes.some((push) => push.service === repo && sameCommit(push.sha, commit));
      }),
  };
}

function stageCarries(work: AppWorkRead | undefined) {
  return work?.answer?.release.carries?.map((key) => work.rows.get(key));
}

/** The place line holds the runtime evidence for each Stage by its stop id. */
export interface StageRuntime {
  readonly stop: GroupFlowStop;
  readonly lines: PlaceLineRead | undefined;
}

type Runtime = Extract<StageStanding, { kind: "runtime" }>;

declare const read: unique symbol;
type StageAtPlace = {
  [S in Runtime["state"]]: {
    readonly standing: StageStanding;
    readonly state: S;
    readonly [read]: S;
  };
}[Runtime["state"]];

function atPlace(runtime: Runtime, standing: StageStanding = runtime): StageAtPlace {
  return { standing, state: runtime.state } as StageAtPlace;
}

function namedStage(
  flow: StageFlow | undefined,
  work: AppWorkRead | undefined,
  { stop, lines }: StageRuntime,
): StageAtPlace {
  const chip = lines?.places[stop.id]?.chip;
  if (chip?.state === "stopped") return atPlace({ kind: "runtime", state: "stopped" });
  if (chip?.state === "down") return atPlace({ kind: "runtime", state: "down" });
  if (chip?.state === "unknown") {
    const reason = unknownWords(chip.platform);
    return atPlace({
      kind: "runtime",
      state: "unknown",
      line: reason.charAt(0).toUpperCase() + reason.slice(1),
    });
  }
  if (chip?.work !== undefined)
    return atPlace({ kind: "runtime", state: "moving", line: chip.work });

  const own = chip?.state === "unverified" ? undefined : placeStanding(flow, stop.id, work);
  const standing =
    stop.lacks !== undefined
      ? { kind: "lacking" as const, place: undefined, lacks: stop.lacks }
      : own !== undefined && stop.state === "deploying"
        ? underDeploy(own)
        : own;
  if (stop.git !== undefined)
    return atPlace({ kind: "runtime", state: "git", git: stop.git }, standing);
  if (chip?.state === "unverified" || stop.state === "checking")
    return atPlace(
      { kind: "runtime", state: "checking", line: chip?.readLine ?? stop.readLine },
      standing,
    );
  if (stop.state === "deployed")
    return atPlace({ kind: "runtime", state: "running", version: stop.served?.label }, standing);
  return atPlace({ kind: "runtime", state: stop.state }, standing);
}

/** A named Stage reads its own runtime. The main Stage reads the application's release and Work. */
export function stageStanding(
  flow: StageFlow | undefined,
  work: AppWorkRead | undefined,
  at: StageRuntime,
): StageAtPlace;
export function stageStanding(
  flow: StageFlow | undefined,
  work: AppWorkRead | undefined,
): StageStanding | undefined;
export function stageStanding(
  flow: StageFlow | undefined,
  work: AppWorkRead | undefined,
  at?: StageRuntime,
): StageStanding | StageAtPlace | undefined {
  if (at !== undefined) return namedStage(flow, work, at);
  if (flow === undefined) return undefined;
  const { ladder } = flow;
  const carried = stageCarries(work);
  const count = carried?.length;
  const [main] = ladder.mainStages;
  // The main Stage's own creation; with none held yet, the newest Stage being created. Another
  // Stage's creation never says this one is setting up (Stages are created side by side).
  const setup = hqOperationOf(
    main === undefined
      ? flow.stageCreations?.at(-1)?.operation
      : placeCreation({ places: flow.stageCreations }, main.environment),
    "environment",
  );
  if (setup.kind === "going") return { kind: "setup" };
  if (setup.kind === "waiting") return { kind: "setup", waiting: setup.why };
  if (ladder.stageHeld === false) {
    if (setup.kind === "failed")
      return {
        kind: "setup-failed",
        reason: operationFailureWords(setup.failure, "environment"),
        count,
      };
    return { kind: "none", count };
  }
  const [stage] = ladder.mainStages;
  if (stage === undefined) {
    const other = flow.environmentInputs.find(({ tier }) => tier === "stage");
    if (other === undefined || other.sources === "release") return undefined;
    return { kind: "other-source", place: other.id, branches: other.sources };
  }
  return standingOf(flow, stage, work);
}

/**
 * A deploy Zerops runs on the Stage comes before what HQ last recorded there: HQ's word of the
 * job follows it, and a deploy started in Zerops has none.
 */
function underDeploy(own: StageStanding): StageStanding {
  switch (own.kind) {
    case "other-source":
      return { kind: "building", place: own.place, branches: own.branches };
    case "ahead":
    case "same":
    case "failed":
      return { kind: "building", place: own.place };
    default:
      return own;
  }
}

/** An application's named place reads its own Stage evidence. */
function placeStanding(
  flow: StageFlow | undefined,
  place: string,
  work: AppWorkRead | undefined,
): StageStanding | undefined {
  const stage = flow?.environmentInputs.find(({ id, tier }) => id === place && tier === "stage");
  if (flow === undefined || stage === undefined) return undefined;
  if (!flow.ladder.mainStages.some(({ id }) => id === stage.id) && stage.sources !== "release") {
    if (stage.target.kind === "git")
      return { kind: "other-source", place: stage.id, branches: stage.sources };
    return standingOf(flow, stage, work, stage.sources);
  }
  return standingOf(flow, stage, work);
}

/**
 * `follows`: the branches of a Stage that does not follow `main`. Its set-up, what it lacks and its
 * deploys are said as any other's; what it runs is never compared with `main`.
 */
function standingOf(
  flow: StageFlow,
  stage: Environment,
  work: AppWorkRead | undefined,
  follows?: ReadonlyArray<string>,
): StageStanding | undefined {
  const { ladder } = flow;
  const carried = stageCarries(work);
  const count = carried?.length;
  if (stage.target.kind === "git") return gitStage(flow, stage);
  if (stage.birth?.ended === false) return { kind: "setup" };
  const place = stage.id;
  const standing = stageStandings(stage);
  // What it lacks comes before a failed deploy: the value is what a person can give.
  if (stage.lacks !== undefined && standing.deploying.size === 0)
    return { kind: "lacking", place, lacks: stage.lacks };
  if (standing.failed.size > 0) {
    const job = stage.services.find(({ hostname }) => standing.failed.has(hostname))?.deploy
      ?.latest;
    return {
      kind: "failed",
      place,
      reason: job?.reason?.trim() || undefined,
      work: carried?.find((row) => row?.ask?.kind === "fix" && workBuildFailed(row, "stage")),
      gitProduction: flow.release.git !== undefined,
    };
  }
  if (standing.deploying.size > 0) {
    if (follows !== undefined) return { kind: "building", place, branches: follows };
    const deploying = [...standing.deploying.values()];
    const merge = flow.merged.find((pull) =>
      flowLandings(pull).some((landing) => deploying.some((sha) => sameCommit(sha, landing.sha))),
    );
    const title =
      merge === undefined ? undefined : work?.rows.get(changeWorkKey(merge.number))?.title;
    return {
      kind: "building",
      place,
      ...(title === undefined ? {} : { title }),
    };
  }
  if (follows !== undefined) return { kind: "other-source", place, branches: follows };
  const liveTag = work?.answer?.live?.tag;
  const tracked = stage.services.filter(({ repository }) => repository !== undefined);
  const runsMain =
    tracked.length > 0 &&
    tracked.every(({ hostname, repository }) =>
      sameCommit(
        standing.runs.get(hostname),
        flow.repos?.find(({ name }) => name === repository)?.mainHead ?? undefined,
      ),
    );
  // A Work row can be on any of the application's Stage destinations. With several, it
  // doesn't by itself prove that the selected one runs the whole candidate.
  const together =
    carried !== undefined &&
    carried.length > 0 &&
    ((ladder.mainStages.length === 1 && ladder.mainStages[0]?.id === stage.id) || runsMain) &&
    carried.every((row) => row?.stands?.stage === true);
  if (!runsMain && !together) return undefined;
  if (runsMain && liveTag !== undefined && work?.answer?.release.reason === "nothing-new")
    return { kind: "same", place, tag: liveTag };
  return {
    kind: "ahead",
    place,
    count,
    liveTag,
    first: ladder.production === "none",
    together,
    runsMain,
  };
}

/** Does the main-following Stage run the candidate's commits? */
export function stageCoversRelease(
  flow:
    | (Pick<StageFlow, "ladder" | "repos"> & {
        readonly release: StageFlow["release"] & Pick<CanonicalProjectFlow["release"], "contents">;
      })
    | undefined,
): boolean | undefined {
  const stage = flow?.ladder.mainStages[0];
  if (flow === undefined || stage === undefined) return undefined;
  if (stage.target.kind === "git") {
    const standing = gitStage(flow, stage);
    if (standing === undefined) return undefined;
    return (
      standing.coversRelease === true &&
      standing.complete &&
      standing.pushes.every(
        (push) => push.state === "pushed" && push.evidence?.ci?.verdict === "passed",
      )
    );
  }
  const mainHeads = new Map(
    (flow.repos ?? []).flatMap(({ name, mainHead }) =>
      mainHead === null ? [] : [[name, mainHead] as const],
    ),
  );
  const marks = stageMarks({
    contents: flow.release.contents,
    stage: stageStandings(stage),
    mainHeads,
  });
  return marks.size === 0 ? undefined : [...marks.values()].every((mark) => mark === "on-stage");
}

/**
 * The landed release HQ's Work says brought a live change or task to Production (`stands.since`),
 * from the Work on its own record; `null` where HQ attributes it to none: it runs on Production
 * under no version.
 */
export function workLiveSince(change: {
  readonly work?: HqChange["work"] | undefined;
}): string | null {
  return change.work?.stands?.since ?? null;
}

/** A Work card needs evidence of this merge on this Stage, independently of other merges. */
export function workStageStanding(
  flow: StageFlow | undefined,
  change: Parameters<typeof changeLandings>[0] & Pick<HqChange, "work">,
  row: AppWorkRow | undefined,
  release: Release,
): StageStanding | undefined {
  if (flow === undefined || (row?.state ?? change.work?.state) !== "merged") return undefined;
  if (workBuildFailed(row, "stage")) return undefined;
  for (const stage of flow.ladder.mainStages) {
    if (stage.target.kind !== "git") continue;
    const jobs = flow.stageEnvironments.find(({ id }) => id === stage.id)?.jobs;
    if (jobs === undefined) continue;
    const git = gitStageForMerge(
      { place: stage.id, branch: stage.target.branch },
      jobs,
      changeLandings(change),
    );
    if (git !== undefined) return git;
  }
  // HQ says that this work is on Stage, but does not name which Stage.
  const [stage] = flow.ladder.mainStages;
  if (stage?.target.kind !== "zerops" || flow.ladder.mainStages.length !== 1) return undefined;
  if (row?.busy.includes("stage")) return { kind: "building", place: stage.id };
  const stands = row === undefined ? change.work?.stands : row.stands;
  if (stands?.stage !== true) return undefined;
  if (stage.lacks !== undefined) return { kind: "lacking", place: stage.id, lacks: stage.lacks };
  const carried = stands.release === "carried";
  return {
    kind: "ahead",
    place: stage.id,
    count: carried ? release?.release.carries?.length : undefined,
    releaseTag: carried ? (release?.release.tag ?? undefined) : undefined,
    liveTag: release?.live?.tag,
    first: flow.ladder.production === "none",
    together: carried,
  };
}

/** One commit `main` has and a stop does not run, in the words it was merged under. */
interface StopChange {
  /** The whole 40-hex commit. */
  readonly sha: string;
  readonly subject: string;
}

/** One comparison of what a release puts live (`Moved`), and the production services it moves. */
export interface ServiceChanges {
  /** The repository compared, where it is named: whose `main` head says the stage runs it all. */
  readonly repository?: string | undefined;
  /** The services' hostnames. */
  readonly services: ReadonlyArray<string>;
  /** Newest first, as HQ compares them. */
  readonly commits: ReadonlyArray<StopChange>;
}

/**
 * Where the main-following stage stands, as much as the marks under production need: per service,
 * from HQ's deploys — the same for everyone who sees the application, whatever their grant lets
 * them read of the stage's own project (F25, e2e 2026-10-03: the owner read "1 of 4", the
 * Developer, whose grant does not reach the stage, "0 of 4").
 */
export interface StageStandings {
  /** What each stage service runs: the commit HQ last put live there; `undefined` where none. */
  readonly runs: ReadonlyMap<string, string | undefined>;
  /** The commit HQ is putting on each service now, where it is. */
  readonly deploying: ReadonlyMap<string, string>;
  /**
   * The commit whose deploy failed on each service, where its newest deploy did. Per service: in a
   * monorepo one service failing says nothing of the commit another runs.
   */
  readonly failed: ReadonlyMap<string, string>;
}

/**
 * The stage's standings from its environment input (`ZeropsProjectFlow.environmentInputs`), whose
 * services carry HQ's deploys: what each runs is the commit HQ last put live there, never a
 * version name only some viewers can read; a service HQ never put live runs nothing this can place.
 */
export function stageStandings(environment: {
  readonly services: ReadonlyArray<EnvironmentServiceState>;
}): StageStandings {
  const deploying = new Map<string, string>();
  const failed = new Map<string, string>();
  for (const { hostname, deploy } of environment.services) {
    const latest = deploy?.latest;
    if (latest === undefined || latest.sha === null) continue;
    if (jobInFlight(latest)) deploying.set(hostname, latest.sha);
    if (jobFailed(latest)) failed.set(hostname, latest.sha);
  }
  return {
    runs: new Map(
      environment.services.map((service) => [
        service.hostname,
        service.deploy?.live?.sha ?? undefined,
      ]),
    ),
    deploying,
    failed,
  };
}

/**
 * Whether the stage says what any of its services runs: one HQ never put anything live on places
 * no change, and is no "0 of N".
 */
export function stageRead(stage: StageStandings): boolean {
  return [...stage.runs.values()].some((sha) => sha !== undefined);
}

/** Where one change production does not run stands on the stage. */
export type StageMark = "on-stage" | "deploying-on-stage" | "failed-on-stage" | "none";

/**
 * Where a work HQ's offer carries stands on Stage, as its Work row says: on Stage, its Stage build
 * failed or deploying, or none of these.
 */
export function workStageMark(row: Pick<AppWorkRow, "stands" | "busy" | "failed">): StageMark {
  if (row.stands?.stage === true) return "on-stage";
  if (workBuildFailed(row, "stage")) return "failed-on-stage";
  return row.busy.includes("stage") ? "deploying-on-stage" : "none";
}

/** One service's mark for one change of its list. */
function markOnService(input: {
  readonly change: StopChange;
  /** The list, newest first: a stage running one of them runs every one listed after it. */
  readonly commits: ReadonlyArray<StopChange>;
  /** The repository's `main` head, where known: a stage running it runs every change listed. */
  readonly head: string | undefined;
  /** What the service runs, deploys and failed to deploy, resolved to whole shas. */
  readonly runs: string | undefined;
  readonly deploying: string | undefined;
  readonly failed: string | undefined;
}): StageMark {
  const { change, commits, runs } = input;
  if (sameSha(input.failed, change.sha)) return "failed-on-stage";
  if (sameSha(input.deploying, change.sha)) return "deploying-on-stage";
  if (sameSha(runs, input.head)) return "on-stage";
  const at = commits.findIndex((listed) => sameSha(runs, listed.sha));
  return at !== -1 && commits.indexOf(change) >= at ? "on-stage" : "none";
}

/** A change several services carry: the worst of theirs, and on stage only where all have it. */
function worstMark(left: StageMark, right: StageMark): StageMark {
  for (const mark of ["failed-on-stage", "deploying-on-stage", "none"] as const)
    if (left === mark || right === mark) return mark;
  return "on-stage";
}

/**
 * Where each change production does not run stands on the first stage that
 * follows `main` — the question the list under production answers: has this
 * been seen running anywhere yet? Keyed by the lower-case sha. A stage running
 * a listed commit runs every change listed before it too, and one running its
 * repository's `main` head runs them all (main #177; F25, e2e 2026-10-03: a
 * stage on main's head read "Stage runs 1 of 4 changes"). With no such stage
 * every change is `none`: nothing says, and a release never waits on a stage
 * anyway (D28).
 */
export function stageMarks(input: {
  readonly contents: ReadonlyArray<ServiceChanges>;
  readonly stage: StageStandings | undefined;
  /** Each repository's `main` head, by name (`ZeropsProjectFlow.repos`). */
  readonly mainHeads?: ReadonlyMap<string, string> | undefined;
}): ReadonlyMap<string, StageMark> {
  const marks = new Map<string, StageMark>();
  for (const entry of input.contents) {
    const head =
      entry.repository === undefined ? undefined : input.mainHeads?.get(entry.repository);
    const known = [...(head === undefined ? [] : [head]), ...entry.commits.map(({ sha }) => sha)];
    for (const service of entry.services) {
      const runs = resolveCommit(input.stage?.runs.get(service), known);
      const deploying = resolveCommit(input.stage?.deploying.get(service), known);
      const failed = resolveCommit(input.stage?.failed.get(service), known);
      for (const change of entry.commits) {
        const mark =
          input.stage === undefined
            ? "none"
            : markOnService({ change, commits: entry.commits, head, runs, deploying, failed });
        const key = change.sha.toLowerCase();
        const seen = marks.get(key);
        marks.set(key, seen === undefined ? mark : worstMark(seen, mark));
      }
    }
  }
  return marks;
}
