import { countWords, listWords } from "@t3tools/shared/listWords";
import { mateOfflineWords, mateStoppedWords } from "./mateWord.ts";

export const BUILD_PHASE_WORDS = {
  build: "Build",
  deploy: "Deploy",
  health: "Health check",
} as const;

/** A build that could not take main in: it and main changed the same lines. */
export const CLASH_WORDS = "clashes with the merged code";

/** Git's word for a merge that stopped on lines both sides changed, as a build reports it. */
const MERGE_CONFLICT = /^merge conflict(?::\s*(.*?))?\.?$/iu;

/**
 * Why a build failed, in the person's words, read wherever a build's reason is (its parts, the
 * Preview's failure, its notice's quote): a merge with main that stopped on a conflict ("merge
 * conflict: a.js, b.js") clashes with main, in the files it names, by their own names up to two;
 * other reasons stay as reported.
 */
export function buildReasonWords(reason: string): string {
  const files = clashingFiles(reason);
  if (files === undefined) return reason;
  if (files.length === 0) return CLASH_WORDS;
  return `${CLASH_WORDS} in ${files.length <= 2 ? listWords(files) : countWords(files.length, "file")}`;
}

/** The files a merge conflict names, by their own names; undefined for another reason. */
function clashingFiles(reason: string): readonly string[] | undefined {
  const conflict = MERGE_CONFLICT.exec(reason.trim());
  return conflict === null
    ? undefined
    : (conflict[1] ?? "")
        .split(",")
        .map((path) => path.trim().split("/").at(-1) ?? "")
        .filter((name) => name !== "");
}

/** A file's own name in a card's sentence; a longer one is counted, and named in the details. */
const FILE_HOLDS = 24;

const TESTS_FAILED = /^\d+ tests? failed\b/iu;

/**
 * What failed, in one short name a card carries: the clash, the count of tests, or the part and the
 * step it fell at. What the build itself wrote stays in the details.
 */
export function shortFailureWords(
  {
    part,
    reason,
    phase,
  }: { part: string; reason?: string | undefined; phase?: string | undefined },
  several: boolean,
): string | undefined {
  const files = reason === undefined ? undefined : clashingFiles(reason);
  if (files) {
    const [file] = files;
    if (file === undefined) return "It clashes";
    return `Clashes in ${files.length === 1 && file.length <= FILE_HOLDS ? file : countWords(files.length, "file")}`;
  }
  const tests = TESTS_FAILED.exec(reason ?? "")?.[0];
  if (tests) return several ? `${tests} in ${part}` : tests;
  switch (phase) {
    case "build":
      return `${part} didn’t build`;
    case "deploy":
      return `${part} didn’t deploy`;
    case "health":
      return `${part} failed its health check`;
  }
  return undefined;
}

const goingOnStage = "going on Stage";

/** The build's standing where the row already names the change. */
export const BUILD_SUMMARY_WORDS = {
  preview: {
    building: "on its way to the Preview",
    failed: {
      accept: "did not pass on the Preview",
      rebuild: "did not pass on today’s merged code",
    },
  },
  stage: {
    waiting: goingOnStage,
    building: goingOnStage,
    live: "on Stage",
    failed: "Stage did not take it",
  },
} as const;

export interface BuildStep {
  readonly part: string;
  readonly phase?: keyof typeof BUILD_PHASE_WORDS;
}

export type BuildWait =
  | { readonly kind: "queued" }
  | { readonly kind: "offline"; readonly mate: string }
  /** Its Mate is stopped (`StandingReader.mate`): nothing builds until it starts. */
  | { readonly kind: "stopped"; readonly mate: string }
  | { readonly kind: "retry"; readonly mate: string; readonly at?: string };

/** Details are present only where the build reported them. */
export type BuildState =
  | { readonly kind: "waiting"; readonly reason: BuildWait }
  | {
      readonly kind: "building";
      readonly step?: BuildStep;
      readonly progress?: { readonly number: number; readonly total: number };
      readonly since?: string;
    }
  /** `recorded`: HQ put it there, and Zerops is not read as running it. */
  | { readonly kind: "live"; readonly at?: string; readonly recorded?: true }
  | {
      readonly kind: "failed";
      readonly step?: BuildStep;
      readonly reason?: string | null;
      readonly told?: string;
    }
  | { readonly kind: "stopped"; readonly step?: number; readonly stoppedBy?: string };

/** What put a build on the Preview: an Accept, or a Rebuild of the accepted version on today's main. */
export type PreviewBuildOrigin = "accept" | "rebuild";

export type BuildWordsInput =
  | {
      readonly place: "preview";
      readonly origin: PreviewBuildOrigin;
      readonly title: string;
      readonly version?: number;
      readonly state: Exclude<BuildState, { kind: "live" }>;
    }
  | {
      readonly place: "stage";
      readonly title: string;
      readonly state: Exclude<BuildState, { kind: "stopped" }>;
    }
  | {
      readonly place: "production";
      readonly version: string;
      readonly release?: string;
      readonly previousVersion?: string;
      readonly state: BuildState;
    };

type BuildVerb = "Stop" | "Review" | "See progress" | "See why";

const join = (...words: ReadonlyArray<string | undefined>) => words.filter(Boolean).join(" · ");

function say(title: string, detail = "", verb?: BuildVerb) {
  return { title, detail, line: join(title, detail), verb };
}

/** The recorded stopper's name is resolved for the reader before rendering the build. */
function previewStopWords(stoppedBy: string | undefined, neutral: string): string {
  if (stoppedBy === undefined) return neutral;
  return `${stoppedBy} stopped it`;
}

function stepName(step: BuildStep | undefined): string {
  return step?.phase === undefined ? "" : BUILD_PHASE_WORDS[step.phase];
}

export function buildFailureWords(
  step: BuildStep | undefined,
  reason: string | null | undefined,
): string {
  const name = stepName(step);
  if (!reason) return name;
  return name === "" ? reason : `${name}: ${reason}`;
}

function previewWaitWords(reason: BuildWait): string {
  switch (reason.kind) {
    case "queued":
      return "";
    case "offline":
      return mateOfflineWords(reason.mate);
    case "stopped":
      return mateStoppedWords(reason.mate);
    case "retry":
      return reason.at
        ? `a preview did not answer, ${reason.mate} tries again at ${reason.at}`
        : "a preview did not answer";
  }
}

/**
 * The same status labels read by the release dialog and the other build detail surfaces, beside a
 * step that already names its part.
 */
export function buildStepWords(
  step:
    | { readonly state: "queued" | "building" | "live" }
    | { readonly state: "failed"; readonly reason?: string | null },
): string {
  switch (step.state) {
    case "queued":
      return "Queued";
    case "building":
      return "Building…";
    case "live":
      return "Deployed";
    case "failed":
      return step.reason ? `Failed: ${step.reason}` : "Failed";
  }
}

/** The sentence and its offered verb for each build state. Times are supplied as display words. */
export function buildWords(input: BuildWordsInput) {
  switch (input.place) {
    case "preview": {
      const { state } = input;
      const title = `"${input.title}"`;
      const rebuild = input.origin === "rebuild";
      const putting = rebuild
        ? `Building ${title} again on today’s merged code`
        : `Putting ${title} on the Preview`;
      switch (state.kind) {
        case "waiting":
          return say(putting, previewWaitWords(state.reason), "Stop");
        case "building": {
          const progress = state.progress;
          const count =
            progress === undefined ? undefined : `step ${progress.number} of ${progress.total}`;
          return say(putting, join(stepName(state.step), count), "Stop");
        }
        case "failed":
          return say(
            `${title} ${BUILD_SUMMARY_WORDS.preview.failed[input.origin]}`,
            join(
              buildFailureWords(state.step, state.reason),
              !rebuild && state.told ? `${state.told} was told` : undefined,
            ),
            "Review",
          );
        case "stopped":
          return say(
            previewStopWords(state.stoppedBy, "Stopped"),
            rebuild
              ? input.version === undefined
                ? ""
                : `the Preview keeps version ${input.version}`
              : "the draft stays",
          );
      }
    }
    case "stage": {
      const { state } = input;
      const title = `"${input.title}"`;
      const putting = `Putting ${title} on Stage`;
      switch (state.kind) {
        case "waiting":
          return say(putting, "waits for its turn", "See progress");
        case "building":
          return say(putting, buildStepWords({ state: "building" }), "See progress");
        case "live":
          return say(state.recorded ? `${title} went on Stage` : `${title} is on Stage`);
        case "failed":
          return say(
            `Stage did not take ${title}`,
            buildFailureWords(state.step, state.reason),
            "See why",
          );
      }
    }
    case "production": {
      const { state, version, previousVersion } = input;
      const putting = `Putting ${version} live`;
      switch (state.kind) {
        case "waiting":
          return say(putting, buildStepWords({ state: "queued" }), "See progress");
        case "building": {
          const progress = state.progress;
          return say(
            putting,
            progress === undefined ? "" : `Step ${progress.number} of ${progress.total}`,
            "See progress",
          );
        }
        case "live":
          return say(`"${version}" is live`, input.release);
        case "failed":
          return say(
            `Release ${version} didn't go live`,
            join(
              state.reason ?? undefined,
              previousVersion === undefined ? undefined : `${previousVersion} still runs`,
            ),
            "See why",
          );
        case "stopped":
          return say(state.step === undefined ? "Stopped" : `Stopped at step ${state.step}`);
      }
    }
  }
}
