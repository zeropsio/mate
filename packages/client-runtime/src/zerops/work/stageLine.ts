import { oneOrMany } from "@t3tools/shared/listWords";
import type { EnvironmentId, HqEnvironmentId } from "@t3tools/contracts";
import type { HqDeliveryNavigationJob, HqPushNavigationJob } from "@t3tools/shared/hqStream";
import type { HqWorkRow } from "@t3tools/shared/hqWork";

import type { GitDelivery } from "../gitDelivery.ts";
import { WORK_PLACE_WORDS } from "../phaseWords.ts";
import { otherVersionWords, type OtherVersion } from "../serviceRun.ts";
import { stageLacksSentence, stageLacksWords, type StageLacks } from "../stageLacks.ts";
import { sameCommit } from "../versionName.ts";

type StagePlace = { readonly place: HqEnvironmentId };

export type GitStage = StagePlace & {
  readonly kind: "git";
  readonly branch: string;
  readonly pushes: ReadonlyArray<HqPushNavigationJob>;
  readonly complete: boolean;
  readonly coversRelease?: boolean;
};

/** A Git stage's pushes of a merged change: each of its repositories' landings pushed there. */
export function gitStageForMerge(
  { place, branch }: Pick<GitStage, "place" | "branch">,
  jobs: ReadonlyArray<HqDeliveryNavigationJob>,
  landings: ReadonlyArray<{ readonly repo: string; readonly sha: string }>,
): GitStage | undefined {
  const pushes = jobs.filter(
    (job): job is HqPushNavigationJob =>
      job.kind === "push" &&
      job.state !== "superseded" &&
      landings.some(({ repo, sha }) => job.service === repo && sameCommit(job.sha, sha)),
  );
  return pushes.length === 0 ? undefined : { kind: "git", place, branch, pushes, complete: true };
}

type Building = StagePlace & {
  readonly kind: "building";
  readonly title?: string;
  /** The branches it builds, where it does not follow `main`. */
  readonly branches?: ReadonlyArray<string>;
};
type Ahead = StagePlace & {
  readonly kind: "ahead";
  readonly count: number | undefined;
  readonly liveTag: string | undefined;
  readonly releaseTag?: string | undefined;
  readonly first: boolean;
  readonly together: boolean;
  readonly runsMain?: boolean;
  /** Zerops is not read as running it (`runsLastLive`): HQ's record says what went there. */
  readonly recorded?: boolean;
};

type StageRecoveryWork = Pick<HqWorkRow, "ask" | "change" | "failed" | "mate" | "title"> & {
  readonly key: string;
  readonly holderName?: string;
  readonly conversationId?: string;
  readonly conversationEnvironmentId?: EnvironmentId;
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
      readonly work?: StageRecoveryWork | undefined;
      readonly gitProduction: boolean;
    })
  | {
      readonly kind: "lacking";
      readonly place: HqEnvironmentId | undefined;
      readonly lacks: StageLacks;
    }
  | (StagePlace & {
      /** Its services run other versions than HQ last put live there. */
      readonly kind: "by-hand";
      /** Never empty. */
      readonly services: ReadonlyArray<OtherVersion>;
      /** The branches it follows, where not `main`. */
      readonly branches?: ReadonlyArray<string>;
    })
  | (StagePlace & { readonly kind: "other-source"; readonly branches: ReadonlyArray<string> })
  | {
      readonly kind: "runtime";
      readonly state: "down" | "stopped" | "empty" | "deploying" | "failed";
    }
  | { readonly kind: "runtime"; readonly state: "moving" | "unknown"; readonly line: string }
  | { readonly kind: "runtime"; readonly state: "checking"; readonly line: string | undefined }
  | { readonly kind: "runtime"; readonly state: "running"; readonly version: string | undefined }
  | {
      readonly kind: "runtime";
      readonly state: "git";
      readonly git: GitDelivery;
    };

export type StageReader =
  | { readonly kind: "board" | "release"; readonly canAdd: boolean }
  | { readonly kind: "work" };

export type StageLine = {
  readonly text: string;
  readonly tone?: "busy" | "failed" | "attention" | undefined;
  readonly word?: string | undefined;
  readonly place?: HqEnvironmentId;
  readonly branch?: string;
  readonly link?: "add" | "open" | "details" | undefined;
  readonly retryRepo?: string;
  readonly checkFailed?: true;
  readonly check?: { readonly label: string; readonly url: string };
};

const NOT_LIVE = "merged · not live yet";
const GOING = "going to Stage";
const workCount = (count: number) => `${count} merged ${oneOrMany(count, "work", "works")}`;

function gitLine(stage: GitStage, reader: StageReader): StageLine {
  const { pushes, branch, place } = stage;
  const onBranch = reader.kind === "board" ? "" : ` on ${branch}`;
  const base = { place, branch };
  if (reader.kind === "release" && !stage.coversRelease)
    return { ...base, text: `Stage on ${branch} doesn’t carry this release’s commits.` };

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
  const word = (verdict: string) => `merged · CI on ${branch} ${verdict}`;
  if (refused !== undefined) {
    const reason = refused.reason?.trim();
    return {
      ...base,
      tone: "failed",
      text: `The push to ${branch} was refused${reason ? `: ${reason}` : ""}.`,
      word: `merged · push to ${branch} refused`,
      ...(reader.kind === "board" ? { retryRepo: refused.service } : {}),
    };
  }
  if (failed !== undefined) {
    const failure = failed.failed[0];
    const end = failure === undefined ? "." : `: ${failure.name}.`;
    const text = `CI failed${onBranch}${end}`;
    return {
      ...base,
      checkFailed: true,
      tone: "failed",
      text:
        reader.kind === "work"
          ? `${text} It is merged.`
          : reader.kind === "release"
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
    return {
      ...base,
      text: `It isn’t known whether ${branch} took the push.`,
      link: "details",
      ...(reader.kind === "board" ? { retryRepo: unresolved.service } : {}),
    };
  if (pushing)
    return {
      ...base,
      tone: "busy",
      text: `Pushing main to ${branch}.`,
      word: `merged · pushing to ${branch}`,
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
      text: reader.kind === "work" ? `Merged. ${text}` : text,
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
          : reader.kind === "release"
            ? `The merged code passed CI${onBranch}.`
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

/** What HQ's record alone says of a Stage: what went there, never what runs. */
function recordedText({ count, runsMain }: Ahead, board: boolean): string {
  if (!runsMain) return `${workCount(count ?? 1)} went on Stage${board ? "" : "."}`;
  return board
    ? "the merged code, last put live by Mate"
    : "The merged code was last put live on Stage by Mate.";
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
      : oneOrMany(
          count,
          "This work hasn’t run on Stage yet.",
          `These ${count} haven’t run together anywhere yet.`,
        );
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
          (board
            ? "being set up"
            : "Stage is being set up. It builds the merged code once it’s ready."),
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
      if (state.branches !== undefined) {
        if (work) return undefined;
        const source = state.branches.join(", ") || "another source";
        return {
          place: state.place,
          tone: "busy",
          word: NOT_LIVE,
          text: board
            ? `building ${source}`
            : `Stage is building ${source}. These changes haven’t run on it.`,
        };
      }
      return {
        place: state.place,
        tone: "busy",
        word: `merged · ${GOING}`,
        text: work
          ? "Merged. Stage is building it, and you can close this while it runs."
          : board
            ? state.title === undefined
              ? "building the merged code"
              : `takes the merge of ${state.title}`
            : "Stage is building the merged code. You can wait for it or release.",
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
      const where = state.recorded ? "Went on Stage" : "On Stage";
      return {
        place: state.place,
        word: NOT_LIVE,
        link: "open",
        text: work
          ? state.first
            ? `${where}. The app has no Production yet.`
            : `${where}${companions}.${next === undefined ? "" : ` ${next}`}`
          : state.recorded
            ? recordedText(state, board)
            : board
              ? !state.runsMain
                ? `${workCount(count ?? 1)} on Stage`
                : count === undefined || state.liveTag === undefined || count === 0
                  ? "runs the merged code"
                  : `runs the merged code, ${count} ahead of production`
              : state.together && count !== undefined
                ? `${workCount(count)} ${oneOrMany(count, "runs", "run together")} on Stage.`
                : "Stage runs the merged code.",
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
          : `Stage couldn’t build the merged code.${state.gitProduction ? "" : " The release builds the merged code for production."}`,
      };
    case "lacking": {
      const { lacks, place } = state;
      const said = `${stageLacksSentence("Stage", lacks)}.`;
      return {
        ...(place === undefined ? {} : { place }),
        tone: lacks.restarting ? "busy" : "attention",
        word: `merged · Stage is ${lacks.restarting ? "restarting" : "missing a value"}`,
        text: board ? stageLacksWords(lacks) : work ? `Merged. ${said}` : said,
      };
    }
    case "by-hand": {
      if (work) return undefined;
      const said = otherVersionWords(state.services);
      return {
        place: state.place,
        word: NOT_LIVE,
        text: board ? said : `On Stage, ${said}.`,
        ...(board ? { link: "details" } : {}),
      };
    }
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
    case "runtime": {
      if (!board) return undefined;
      switch (state.state) {
        case "down":
          return { text: "Down", tone: "failed" };
        case "stopped":
          return { text: "Stopped" };
        case "unknown":
          return { text: state.line };
        case "moving":
          return { text: state.line, tone: "busy" };
        case "git":
          return {
            text: state.git.line,
            tone:
              state.git.standing === "pushing" ? "busy" : state.git.blocked ? "failed" : undefined,
          };
        case "checking":
          return { text: state.line ?? "Checking what runs…" };
        case "failed":
          return { text: "Deploy failed", tone: "failed" };
        case "deploying":
          return { text: "building the merged code", tone: "busy" };
        case "empty":
          return { text: "Not deployed yet" };
        case "running":
          return { text: state.version === undefined ? "Running" : `runs ${state.version}` };
      }
    }
  }
}
