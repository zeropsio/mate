import {
  hqOperationOf,
  operationFailureWords,
  type AppWorkRead,
  type AppWorkRow,
} from "@t3tools/client-runtime/data";
import {
  changeOnStage,
  sameCommit,
  stageStandings,
  WORK_PLACE_WORDS,
  WORK_PRESS_WORDS,
} from "@t3tools/client-runtime/zerops";
import { changeTitle } from "@t3tools/client-runtime/zerops/projectFlow";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqPushNavigationJob } from "@t3tools/shared/hqStream";

import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

type Environment = ZeropsProjectFlow["environmentInputs"][number];
type Release = AppWorkRead["answer"];
type StagePlace = { readonly place: Environment["id"] };

type GitStage = StagePlace & {
  readonly kind: "git";
  readonly branch: string;
  readonly pushes: ReadonlyArray<HqPushNavigationJob>;
  readonly complete: boolean;
  readonly coversRelease?: boolean;
};

type Building = StagePlace & { readonly kind: "building"; readonly title?: string };
type Ahead = StagePlace & {
  readonly kind: "ahead";
  readonly count: number | undefined;
  readonly liveTag: string | undefined;
  readonly releaseTag?: string | undefined;
  readonly first: boolean;
  readonly together: boolean;
  readonly runsMain?: boolean;
};

export type StageStanding =
  | { readonly kind: "none"; readonly count: number | undefined }
  | { readonly kind: "setup"; readonly waiting?: string }
  | { readonly kind: "setup-failed"; readonly reason: string; readonly count: number | undefined }
  | Building
  | Ahead
  | (StagePlace & { readonly kind: "same"; readonly tag: string })
  | GitStage
  | (StagePlace & {
      readonly kind: "failed";
      readonly reason?: string | undefined;
      readonly work?: AppWorkRow | undefined;
      readonly gitProduction: boolean;
    })
  | (StagePlace & { readonly kind: "other-source"; readonly branches: ReadonlyArray<string> });

type StageFlow = Pick<
  ZeropsProjectFlow,
  "ladder" | "environmentInputs" | "stageEnvironments" | "stageSetup" | "merged" | "repos"
> & { readonly release: Pick<ZeropsProjectFlow["release"], "entries" | "git" | "repositories"> };

function gitStage(
  flow: StageFlow,
  stage: Environment,
  change?: Pick<HqChange, "repo" | "mergedSha">,
): GitStage | undefined {
  if (stage.target.kind !== "git") return undefined;
  const base = { kind: "git", branch: stage.target.branch, place: stage.id } as const;
  if (change !== undefined) {
    const environment = flow.stageEnvironments.find(({ id }) => id === stage.id);
    const job = environment?.jobs.find(
      (job): job is HqPushNavigationJob =>
        job.kind === "push" &&
        job.state !== "superseded" &&
        job.service === change.repo &&
        sameCommit(job.sha, change.mergedSha ?? undefined),
    );
    return job === undefined ? undefined : { ...base, pushes: [job], complete: true };
  }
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
    return {
      kind: "building",
      place,
      ...(merge === undefined ? {} : { title: changeTitle(merge.title) }),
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
    (ladder.mainStages.length === 1 || runsMain) &&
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

/** A Work card needs evidence of this merge on this Stage, independently of other merges. */
export function workStageStanding(
  flow: StageFlow | undefined,
  change: Pick<HqChange, "repo" | "mergedSha" | "work">,
  row: AppWorkRow | undefined,
  release: Release,
): StageStanding | undefined {
  if (flow === undefined || (row?.state ?? change.work?.state) !== "merged") return undefined;
  const stands = row?.stands ?? change.work?.stands;
  if (row?.failed.includes("stage")) return undefined;
  for (const stage of flow.ladder.mainStages) {
    if (stage.target.kind === "git") {
      const git = gitStage(flow, stage, change);
      if (git !== undefined) return git;
      continue;
    }
    const environment = flow.stageEnvironments.find(({ id }) => id === stage.id);
    const deployed = changeOnStage(
      change,
      environment === undefined ? undefined : [environment],
      "current-merge",
    );
    if (deployed?.kind === "building" || deployed?.kind === "waiting")
      return { kind: "building", place: stage.id };
    if (stands?.stage !== true || (flow.ladder.mainStages.length > 1 && deployed?.kind !== "live"))
      continue;
    const carries = release?.release.carries;
    const carried = row !== undefined && carries?.includes(row.key) === true;
    if (!carried && flow.ladder.production !== "none") continue;
    return {
      kind: "ahead",
      place: stage.id,
      count: carried ? carries?.length : undefined,
      releaseTag: carried ? (release?.release.tag ?? undefined) : undefined,
      liveTag: release?.live?.tag,
      first: flow.ladder.production === "none",
      together: carried,
    };
  }
  return undefined;
}

type StageReader =
  | { readonly kind: "board" | "release"; readonly canAdd: boolean }
  | { readonly kind: "work" };

export type StageLine = {
  readonly text: string;
  readonly tone?: "busy" | "failed" | undefined;
  readonly word?: string | undefined;
  readonly place?: Environment["id"];
  readonly branch?: string;
  readonly link?: "add" | "open" | "details" | undefined;
  readonly retryRepo?: string;
  readonly check?: { readonly label: string; readonly url: string };
};

const NOT_LIVE = "merged · not live yet";
const GOING = "going to Stage";
const ON_STAGE = "merged · on Stage";
const workCount = (count: number) => `${count} merged ${count === 1 ? "work" : "works"}`;

function gitLine(stage: GitStage, reader: StageReader): StageLine {
  const { pushes, branch, place } = stage;
  const onBranch = reader.kind === "board" ? "" : ` on ${branch}`;
  const base = { place, branch };
  const refused = pushes.find(({ state }) => state === "refused");
  const unresolved = pushes.find(({ state }) => state === "unresolved");
  const pushing = pushes.some(({ state }) => state === "queued" || state === "submitting");
  const ci = pushes.flatMap((job) =>
    job.state === "pushed" && job.evidence?.ci !== undefined ? [job.evidence.ci] : [],
  );
  const failed = ci.find(({ verdict }) => verdict === "failed");
  const unreadable = ci.find(({ verdict }) => verdict === "unreadable");
  const running = ci.filter(({ verdict }) => verdict === "running");
  const waitingForChecks = ci.some(
    ({ verdict, watch }) => verdict === "none" && watch === "watching",
  );
  const word = (verdict: string) =>
    `${reader.kind === "work" ? "in main" : "merged"} · CI on ${branch} ${verdict}`;
  if (refused !== undefined) {
    const reason = refused.reason?.trim();
    return {
      ...base,
      tone: "failed",
      text: `The push to ${branch} was refused${reason ? `: ${reason}` : ""}.`,
      word: `in main · push to ${branch} refused`,
      ...(reader.kind === "board" ? { retryRepo: refused.service } : {}),
    };
  }
  if (failed !== undefined) {
    const failure = failed.failed[0];
    const end = failure === undefined ? "." : `: ${failure.name}.`;
    const text = `CI failed${onBranch}${end}`;
    return {
      ...base,
      tone: "failed",
      text:
        reader.kind === "work"
          ? `${text} Main has it.`
          : reader.kind === "release" && stage.coversRelease
            ? `${text} The release uses the same commits.`
            : text,
      word: word("failed"),
      ...(failure?.url == null
        ? {}
        : {
            check: {
              label: reader.kind === "work" ? "Open the failed check" : failure.name,
              url: failure.url,
            },
          }),
    };
  }
  if (unresolved !== undefined)
    return { ...base, text: `HQ couldn’t confirm the push to ${branch}.`, link: "details" };
  if (pushing)
    return {
      ...base,
      tone: "busy",
      text: `Pushing main to ${branch}.`,
      word: `in main · pushing to ${branch}`,
    };
  if (unreadable !== undefined)
    return {
      ...base,
      text: `CI unreadable${onBranch}${unreadable.reason ? `: ${unreadable.reason}` : ""}.`,
      word: word("unreadable"),
    };
  if (running.length > 0) {
    const done = running.reduce((total, record) => total + record.done, 0);
    const total = running.reduce((count, record) => count + record.total, 0);
    const progress = total === 0 ? "" : ` · ${done} of ${total} checks done`;
    const watching = running.some(({ watch }) => watch === "watching");
    const text = watching
      ? `CI running${onBranch}${progress}.`
      : `CI stopped reporting${onBranch}${progress}.`;
    return {
      ...base,
      tone: watching ? "busy" : undefined,
      text: reader.kind === "work" ? `In main. ${text}` : text,
      word: word(watching ? "running" : "unconfirmed"),
    };
  }
  if (waitingForChecks)
    return {
      ...base,
      tone: "busy",
      text: `CI hasn’t reported checks${onBranch} yet.`,
      word: word("pending"),
    };
  if (
    stage.complete &&
    ci.length === pushes.length &&
    ci.every(({ verdict }) => verdict === "passed")
  )
    return {
      ...base,
      text:
        reader.kind === "work"
          ? `Pushed to ${branch}. CI passed.`
          : reader.kind === "release" && stage.coversRelease
            ? `Main passed CI${onBranch}.`
            : `CI passed${onBranch}.`,
      word: word("passed"),
    };
  return {
    ...base,
    text: !stage.complete
      ? `Waiting for main on ${branch}.`
      : `Pushed to ${branch}. No CI reported.`,
    word: stage.complete ? word("not reported") : undefined,
  };
}

/** Word the same Stage evidence for the project, a release, or one attributed Work. */
export function stageLine(
  state: StageStanding | undefined,
  reader: StageReader,
): StageLine | undefined {
  if (state === undefined) return undefined;
  const board = reader.kind === "board";
  const work = reader.kind === "work";
  const notTried = (count: number | undefined) =>
    count === undefined || count === 0
      ? "There’s no Stage for this release yet."
      : count === 1
        ? "This work hasn’t run on Stage yet."
        : `These ${count} haven’t run together anywhere yet.`;
  switch (state.kind) {
    case "none":
      if (work || (board && !reader.canAdd)) return undefined;
      return {
        text: board ? "not added" : notTried(state.count),
        word: NOT_LIVE,
        ...(reader.canAdd ? { link: "add" } : {}),
      };
    case "setup":
      if (work) return undefined;
      return {
        text:
          state.waiting ??
          (board ? "being set up" : "Stage is being set up. It builds main once it’s ready."),
        tone: state.waiting === undefined ? "busy" : undefined,
        word: NOT_LIVE,
      };
    case "setup-failed":
      if (work) return undefined;
      return {
        text: board ? `couldn’t be set up: ${state.reason}` : notTried(state.count),
        tone: board ? "failed" : undefined,
        word: NOT_LIVE,
        ...(board ? { link: "details" } : {}),
      };
    case "building":
      return {
        place: state.place,
        tone: "busy",
        word: work ? `in main · ${GOING}` : `merged · ${GOING}`,
        text: work
          ? "In main. Stage is building it, and you can close this while it runs."
          : board
            ? state.title === undefined
              ? "building main"
              : `takes the merge of ${state.title}`
            : "Stage is building main. You can wait for it or release.",
      };
    case "ahead": {
      const count = state.count;
      const more = count === undefined ? 0 : count - 1;
      const companions =
        more > 0 && state.liveTag !== undefined
          ? ` with ${more} more merged since ${state.liveTag}`
          : "";
      const next =
        state.releaseTag === undefined
          ? undefined
          : `Release ${state.releaseTag} takes ${more > 0 ? "them" : "it"} live.`;
      return {
        place: state.place,
        word: ON_STAGE,
        link: "open",
        text: work
          ? state.first
            ? "On Stage. The app has no Production yet."
            : `On Stage${companions}.${next === undefined ? "" : ` ${next}`}`
          : board
            ? !state.runsMain
              ? `${workCount(count ?? 1)} on Stage`
              : count === undefined || state.liveTag === undefined || count === 0
                ? state.first
                  ? "runs main. The app has no Production yet."
                  : "runs main"
                : `runs main, ${count} ahead of production`
            : state.together && count !== undefined
              ? `${workCount(count)} ${count === 1 ? "runs" : "run together"} on Stage.`
              : "Stage runs main.",
      };
    }
    case "same":
      return board
        ? { place: state.place, text: WORK_PLACE_WORDS.same(state.tag), link: "open" }
        : undefined;
    case "git":
      return gitLine(state, reader);
    case "failed":
      if (work) return undefined;
      return {
        place: state.place,
        tone: "failed",
        link: board ? "details" : undefined,
        word: "merged · Stage didn’t build",
        text: board
          ? `build didn’t pass${state.reason === undefined ? "" : `: ${state.reason}`}`
          : `Stage couldn’t build main.${state.gitProduction ? "" : " The release builds main for production."}`,
      };
    case "other-source": {
      if (work) return undefined;
      const sources = state.branches.join(", ");
      return {
        place: state.place,
        word: NOT_LIVE,
        text:
          sources === ""
            ? board
              ? "follows another source"
              : "These changes haven’t run together on Stage."
            : board
              ? `follows ${sources}`
              : `Stage follows ${sources}. These changes haven’t run on it.`,
      };
    }
  }
}

export const ADD_STAGE_LABEL = `${WORK_PRESS_WORDS.stage}…`;
