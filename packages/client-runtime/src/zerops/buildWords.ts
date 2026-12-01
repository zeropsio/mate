export const BUILD_PHASE_WORDS = {
  build: "Build",
  deploy: "Deploy",
  health: "Health check",
} as const;

const goingOnStage = "going on Stage";

/** The build's standing where the row already names the change. */
export const BUILD_SUMMARY_WORDS = {
  preview: {
    building: "on its way to the Preview",
    failed: {
      accept: "did not pass on the Preview",
      rebuild: "did not pass on the current main",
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
  | { readonly kind: "held"; readonly change?: string | undefined }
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
  | { readonly kind: "live"; readonly at?: string }
  | {
      readonly kind: "failed";
      readonly step?: BuildStep;
      readonly reason?: string | null;
      readonly told?: string;
    }
  | { readonly kind: "stopped"; readonly step?: number; readonly stoppedBy?: string };

export type BuildWordsInput =
  | {
      readonly place: "preview";
      readonly origin: "accept" | "rebuild";
      readonly title: string;
      readonly version?: number;
      readonly state: BuildState;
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

export function failureWords(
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
      return `${reason.mate} is offline`;
    case "held":
      return reason.change === undefined
        ? "waits for a stage"
        : `waits for ${reason.change} on the Preview stage`;
    case "retry":
      return reason.at
        ? `a stage did not answer, ${reason.mate} tries again at ${reason.at}`
        : "a stage did not answer";
  }
}

/** A build on a line that already identifies the change. The sheet supplies the part detail. */
export function shortBuildWords(input: Extract<BuildWordsInput, { place: "preview" | "stage" }>) {
  const { state } = input;
  if (input.place === "stage") {
    switch (input.state.kind) {
      case "waiting":
        return "waits for its turn";
      case "building":
        return "deploying";
      case "failed":
        return join("did not take it", input.state.reason ?? undefined);
      case "live":
        return "waits for a release";
    }
  }
  const again = input.origin === "rebuild" ? "again" : undefined;
  switch (state.kind) {
    case "waiting":
      switch (state.reason.kind) {
        case "queued":
          return join(again, "waits for its turn");
        case "offline":
          return join(again, "waits", `${state.reason.mate} is offline`);
        case "held":
          return join(again, `waits for ${state.reason.change ?? "a stage"}`);
        case "retry":
          return join(
            again,
            "waits",
            state.reason.at === undefined
              ? "a stage did not answer"
              : `tries again at ${state.reason.at}`,
          );
      }
    case "building":
      return join(
        again,
        stepName(state.step) || "building",
        state.progress === undefined
          ? undefined
          : `${state.progress.number} of ${state.progress.total}`,
      );
    case "failed":
      return join("did not pass", failureWords(state.step, state.reason));
    case "stopped":
      return previewStopWords(state.stoppedBy, "stopped");
    case "live":
      return "ready to merge";
  }
}

/** The same status labels read by the release dialog and the other build detail surfaces. */
export function buildStepWords(
  step:
    | { readonly state: "queued" | "building" | "live" }
    | { readonly state: "failed"; readonly part: string; readonly reason?: string | null },
): string {
  switch (step.state) {
    case "queued":
      return "Queued";
    case "building":
      return "Building…";
    case "live":
      return "Deployed";
    case "failed":
      return step.reason ? `${step.part} failed: ${step.reason}` : `${step.part} failed`;
  }
}

/** The sentence and its offered verb for each build state. Times are supplied as display words. */
export function buildWords(input: BuildWordsInput) {
  switch (input.place) {
    case "preview": {
      const { state } = input;
      const title = `"${input.title}"`;
      const rebuild = input.origin === "rebuild";
      const putting = `Putting ${title} on the Preview${rebuild ? " again" : ""}`;
      switch (state.kind) {
        case "waiting":
          return say(
            putting,
            join(rebuild ? "on today's main" : undefined, previewWaitWords(state.reason)),
            "Stop",
          );
        case "building": {
          const progress = state.progress;
          const count =
            progress === undefined ? undefined : `step ${progress.number} of ${progress.total}`;
          return say(putting, join(stepName(state.step), count), "Stop");
        }
        case "live":
          if (!rebuild && input.version !== undefined && input.version > 1) {
            return say(`${title} on the Preview has the new version`);
          }
          return say(
            `${title} is on the Preview`,
            rebuild ? (state.at ? `rebuilt ${state.at}` : "") : "it is a change now",
          );
        case "failed":
          return say(
            `${title} ${BUILD_SUMMARY_WORDS.preview.failed[input.origin]}`,
            join(
              failureWords(state.step, state.reason),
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
          return say(`${title} is on Stage`);
        case "failed":
          return say(
            `Stage did not take ${title}`,
            failureWords(state.step, state.reason),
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
