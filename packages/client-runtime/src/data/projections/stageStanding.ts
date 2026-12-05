import type { HqChange } from "@t3tools/shared/hqChanges";

import { operationFailureWords } from "../../zerops/hq/operationFailure.ts";
import { stageMarks, stageStandings } from "../../zerops/stageMarks.ts";
import { sameCommit } from "../../zerops/versionName.ts";
import {
  gitStageForMerge,
  type GitStage,
  type StageStanding,
} from "../../zerops/work/stageLine.ts";
import { changeWorkKey, type AppWorkRead, type AppWorkRow } from "./appWork.ts";
import { hqOperationOf } from "./hqOperation.ts";
import type { CanonicalProjectFlow } from "./projectFlow.ts";

type Environment = CanonicalProjectFlow["environmentInputs"][number];
type Release = AppWorkRead["answer"];
type StageFlow = Pick<
  CanonicalProjectFlow,
  "ladder" | "environmentInputs" | "stageEnvironments" | "stageSetup" | "merged" | "repos"
> & { readonly release: Pick<CanonicalProjectFlow["release"], "entries" | "git" | "repositories"> };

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

/** The application's Stage standing is independent of the Board's selected person or Work. */
export function mergedStageStanding(
  flow: StageFlow | undefined,
  work: AppWorkRead | undefined,
): StageStanding | undefined {
  if (flow === undefined) return undefined;
  const { ladder } = flow;
  const carried = stageCarries(work);
  const count = carried?.length;
  const setup = hqOperationOf(flow.stageSetup, "environment");
  if (setup.kind === "going") return { kind: "setup" };
  if (setup.kind === "waiting") return { kind: "setup", waiting: setup.why };
  if (ladder.stageHeld === false) {
    if (setup.kind === "failed")
      return { kind: "setup-failed", reason: operationFailureWords(setup.failure), count };
    return { kind: "none", count };
  }
  const [stage] = ladder.mainStages;
  if (stage === undefined) {
    const other = flow.environmentInputs.find(({ tier }) => tier === "stage");
    if (other === undefined || other.sources === "release") return undefined;
    return { kind: "other-source", place: other.id, branches: other.sources };
  }
  return stageStanding(flow, stage, work);
}

/** An application's named place reads its own Stage evidence. */
export function stageStandingAt(
  flow: StageFlow | undefined,
  place: string,
  work?: AppWorkRead,
): StageStanding | undefined {
  const stage = flow?.environmentInputs.find(({ id, tier }) => id === place && tier === "stage");
  if (flow === undefined || stage === undefined) return undefined;
  if (!flow.ladder.mainStages.some(({ id }) => id === stage.id) && stage.sources !== "release")
    return { kind: "other-source", place: stage.id, branches: stage.sources };
  return stageStanding(flow, stage, work);
}

function stageStanding(
  flow: StageFlow,
  stage: Environment,
  work: AppWorkRead | undefined,
): StageStanding | undefined {
  const { ladder } = flow;
  const carried = stageCarries(work);
  const count = carried?.length;
  if (stage.target.kind === "git") return gitStage(flow, stage);
  if (stage.birth?.ended === false) return { kind: "setup" };
  const place = stage.id;
  const standing = stageStandings(stage);
  if (standing.failed.size > 0) {
    const job = stage.services.find(({ hostname }) => standing.failed.has(hostname))?.deploy
      ?.latest;
    return {
      kind: "failed",
      place,
      reason: job?.reason?.trim() || undefined,
      work: carried?.find((row) => row?.ask?.kind === "fix" && row.failed.includes("stage")),
      gitProduction: flow.release.git !== undefined,
    };
  }
  if (standing.deploying.size > 0) {
    const deploying = [...standing.deploying.values()];
    const merge = flow.merged.find(({ mergeCommitSha }) =>
      deploying.some((sha) => sameCommit(sha, mergeCommitSha)),
    );
    const title =
      merge === undefined
        ? undefined
        : work?.rows.get(changeWorkKey(merge.repository, merge.number))?.title;
    return {
      kind: "building",
      place,
      ...(title === undefined ? {} : { title }),
    };
  }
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

/** A Work card needs evidence of this merge on this Stage, independently of other merges. */
export function workStageStanding(
  flow: StageFlow | undefined,
  change: Pick<HqChange, "repo" | "mergedSha" | "work">,
  row: AppWorkRow | undefined,
  release: Release,
): StageStanding | undefined {
  if (flow === undefined || (row?.state ?? change.work?.state) !== "merged") return undefined;
  if (row?.failed.includes("stage")) return undefined;
  for (const stage of flow.ladder.mainStages) {
    if (stage.target.kind !== "git") continue;
    const jobs = flow.stageEnvironments.find(({ id }) => id === stage.id)?.jobs;
    if (jobs === undefined) continue;
    const git = gitStageForMerge(
      { place: stage.id, branch: stage.target.branch },
      jobs,
      change.repo,
      change.mergedSha,
    );
    if (git !== undefined) return git;
  }
  // HQ says that this work is on Stage, but does not name which Stage.
  const [stage] = flow.ladder.mainStages;
  if (stage?.target.kind !== "zerops" || flow.ladder.mainStages.length !== 1) return undefined;
  if (row?.busy.includes("stage")) return { kind: "building", place: stage.id };
  const stands = row === undefined ? change.work?.stands : row.stands;
  if (stands?.stage !== true) return undefined;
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
