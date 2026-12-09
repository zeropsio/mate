/**
 * What a release's sheet says: its title and marks, the values production lacks, and the facts its
 * process block draws (`releaseProcessOf`) — the plan before the press and HQ's jobs after it, as
 * `releaseStepFacts` reads them.
 *
 * Pure: no DOM, no clock.
 */
import type {
  ReleaseCreation,
  ReleaseOutcome,
  ReleaseReplaces,
} from "@t3tools/client-runtime/zerops";
import type { HqJob } from "@t3tools/client-runtime/zerops/hq";
import type { ReleaseServicePlan } from "@t3tools/shared/hqRelease";
import type {
  ProcessMate,
  ProcessPerson,
  ReleaseProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import type { ReleaseJob, ReleaseStepFact } from "@t3tools/client-runtime/zerops/work/releaseSteps";

import type { KeyRenewal } from "~/zerops/renewDeployKey.logic";

import { namesWords } from "../../ask/ask.logic";

/** Words with the names in them — a service, a version — set apart as code. */
export type Words = ReadonlyArray<string | { readonly code: string }>;

const code = (text: string) => ({ code: text });

const VERSION = /(v\d+\.\d+\.\d+[\w.+-]*)/u;

/** A sentence with the versions in it set apart: "Release v0.1.6" → "Release ", `v0.1.6`. */
export function wordsNaming(sentence: string): Words {
  return sentence
    .split(VERSION)
    .filter((part) => part !== "")
    .map((part) => (VERSION.test(part) ? code(part.replace(/\.$/u, "")) : part));
}

/** A service HQ's plan creates: its settings, and HQ's words for its cost. */
type CreateOperation = Extract<ReleaseServicePlan["operations"][number], { kind: "create" }>;

/** The services a plan creates, in HQ's order. */
function planCreations(plan: ReleaseServicePlan | undefined): ReadonlyArray<CreateOperation> {
  return plan === undefined
    ? []
    : plan.operations.flatMap((operation) => (operation.kind === "create" ? [operation] : []));
}

/** The services a plan deploys to, in HQ's order. */
function planDeploys(plan: ReleaseServicePlan | undefined): ReadonlyArray<string> {
  return plan === undefined
    ? []
    : plan.operations.flatMap((operation) =>
        operation.kind === "deploy" ? [operation.service] : [],
      );
}

/** One production service's deploy of the release, as HQ's job of it stands. */
export interface ReleaseDeployProgress {
  readonly service: string;
  readonly state: HqJob["state"];
  /** HQ's words for how it ended: the platform's message, or HQ's refusal. */
  readonly reason: string | undefined;
  /** When HQ began it; `undefined` for one only the press's answer has said so far. */
  readonly at: string | undefined;
  readonly endedAt: string | null;
  /** The platform's handles of what HQ started for it, once it started something. */
  readonly processId?: string | null | undefined;
  readonly appVersionId?: string | null | undefined;
}

/** What HQ does in production for the release, as its jobs there stand. */
export interface ReleaseProgress {
  readonly creation: ReleaseCreation | undefined;
  readonly deploys: ReadonlyArray<ReleaseDeployProgress>;
}

export type ReleaseStepMark = "pending" | "busy" | "done" | "failed" | "attention";

/** How a step's line leads: quietly, or in the tone of how it stands. */
export type ReleaseStepTone = "quiet" | "busy" | "failed" | "attention";

export type { KeyRenewal };

/**
 * HQ's words for the production under review, saying Production where HQ leads a sentence with its
 * own name for the environment ("acme-production's deploy token…"): the person knows it as
 * Production. Told by the environment's own name, at a sentence's start, never by its shape.
 */
export function inProductionWords(words: string, environmentName: string | undefined): string {
  if (environmentName === undefined || environmentName === "") return words;
  let said = "";
  let from = 0;
  for (;;) {
    const at = words.indexOf(environmentName, from);
    if (at === -1) return said + words.slice(from);
    const after = words.slice(at + environmentName.length);
    const leads =
      at === 0 || words.slice(0, at).endsWith(": ") || words.slice(0, at).endsWith("; ");
    const named = leads && (after.startsWith("'s ") || after.startsWith(" "));
    said += words.slice(from, at) + (named ? "Production" : environmentName);
    from = at + environmentName.length;
  }
}

/** HQ's words for what stopped the release in production, as its jobs say them; none where none. */
export function releaseStopReason(progress: ReleaseProgress | undefined): string | undefined {
  if (progress === undefined) return undefined;
  if (progress.creation?.state === "failed") return progress.creation.reason;
  return progress.deploys.find((job) => job.state === "failed" || job.state === "refused")?.reason;
}

/**
 * HQ's note on what it asked for at the press, as the sheet says it: where it repeats the reason
 * already standing on the step that stopped ("HQ could not stop mail: <the same sentence>"), the
 * sentence is said once, there, and the note says "for the same reason".
 */
export function releaseNoteSaid(input: {
  readonly note: string | undefined;
  /** HQ's reason on the step that stopped (`releaseStopReason`). */
  readonly stopped: string | undefined;
  /** The step no longer says that reason (its key is renewed): the note names no reason then. */
  readonly reasonGone?: boolean | undefined;
  readonly environmentName: string | undefined;
}): string | undefined {
  if (input.note === undefined) return undefined;
  const same = input.stopped?.replace(/\.$/u, "").trim();
  const once =
    same === undefined || same === ""
      ? input.note
      : input.note.split(`: ${same}`).join(input.reasonGone === true ? "" : " for the same reason");
  const left = once === same || once === `${same ?? ""}.` ? "" : once;
  return left.trim() === "" ? undefined : inProductionWords(left, input.environmentName);
}

/** Where the person's write of a value production lacks stands. */
export type ReleaseValueWrite =
  | { readonly kind: "none" }
  | { readonly kind: "saving" }
  | { readonly kind: "saved" }
  | { readonly kind: "failed"; readonly words: string };

/** A value the release reads that production's vault lacks, as its step stands. */
export interface ReleaseValueStep {
  readonly id: string;
  readonly key: string;
  /** The service whose vault it goes in; `null` for production's Shared vault. */
  readonly holder: string | null;
  /** The services of the release that read it. */
  readonly readers: ReadonlyArray<string>;
  readonly write: ReleaseValueWrite;
}

/** The values the release still waits on: lacking, or written and not taken yet. */
export const valuesLacking = (steps: ReadonlyArray<ReleaseValueStep>) =>
  steps.filter((step) => step.write.kind !== "saved");

/** Why the release waits on them: "Add AUTH_SECRET first"; past two, how many. */
export function valuesHoldWords(lacking: ReadonlyArray<ReleaseValueStep>): string {
  const keys = lacking.map((step) => step.key);
  return keys.length > 2
    ? `Add ${String(keys.length)} values first`
    : `Add ${namesWords(keys)} first`;
}

/** A value step's title and line: who reads it and where it goes, or that it is there now. */
export function valueStepWords(step: ReleaseValueStep): {
  readonly title: Words;
  readonly line: string;
  readonly mark: ReleaseStepMark;
  readonly tone: ReleaseStepTone;
} {
  const vault =
    step.holder === null ? "production's vault" : `${step.holder}'s vault in production`;
  if (step.write.kind === "saved")
    return {
      title: ["Added ", code(step.key)],
      line: `In ${vault} · hidden`,
      mark: "done",
      tone: "quiet",
    };
  if (step.write.kind === "failed")
    return {
      title: ["Add ", code(step.key)],
      line: step.write.words.replace(/\.$/u, ""),
      mark: "failed",
      tone: "failed",
    };
  const reads = `${namesWords(step.readers)} ${step.readers.length === 1 ? "reads" : "read"} it`;
  return {
    title: ["Add ", code(step.key)],
    line: `${reads} · ${vault} has none`,
    mark: step.write.kind === "saving" ? "busy" : "attention",
    tone: "quiet",
  };
}

/** What a release creates and deploys before its press: HQ's plan, else the services it moves. */
export function releasePlanned(
  plan: ReleaseServicePlan | undefined,
  services: ReadonlyArray<string>,
): { readonly creates: ReadonlyArray<string>; readonly deploys: ReadonlyArray<string> } {
  const deploys = planDeploys(plan);
  return {
    creates: planCreations(plan).map((operation) => operation.service),
    deploys: deploys.length > 0 ? deploys : services,
  };
}

const CREATION_JOB: Record<ReleaseCreation["state"], ReleaseJob["state"]> = {
  creating: "building",
  created: "live",
  failed: "failed",
};

/** HQ's jobs for the release, as its sheet follows them, in the shape its steps read (`releaseStepFacts`). */
export function releaseProgressJobs(
  progress: ReleaseProgress | undefined,
): ReadonlyArray<ReleaseJob> {
  if (progress === undefined) return [];
  const { creation } = progress;
  return [
    ...(creation === undefined
      ? []
      : [
          {
            kind: "delta" as const,
            service: null,
            services: creation.services,
            state: creation.refused === true ? ("refused" as const) : CREATION_JOB[creation.state],
            at: creation.at,
            endedAt: creation.endedAt,
            reason: creation.reason,
          },
        ]),
    ...progress.deploys.map((deploy) => ({
      kind: "deploy" as const,
      service: deploy.service,
      state: deploy.state,
      at: deploy.at,
      endedAt: deploy.endedAt,
      reason: deploy.reason,
    })),
  ];
}

/**
 * The release as its sheet's process block reads it: offered, on its way, live or stopped, who
 * pressed it, and its steps (`releaseStepFacts`). A release that stopped with no step failed —
 * HQ ended it, or could not tell how it ended — stops on its first step not done, in HQ's words.
 */
export function releaseProcessOf(input: {
  readonly tag: string;
  readonly outcome: ReleaseOutcome;
  readonly replaces: ReleaseReplaces;
  readonly steps: ReadonlyArray<ReleaseStepFact>;
  readonly released: { readonly by: ProcessPerson; readonly at: string } | undefined;
  readonly mayRelease: boolean;
  /** Who may release, where the reader may not (`PROCESS_STEP.releaser`). */
  readonly releaser?: string | undefined;
  /** A roll back: its first step is named so. */
  readonly rollback?: boolean | undefined;
  readonly fixer: ProcessMate;
  /** Why it stopped, where no step says it. */
  readonly why: string | undefined;
}): ReleaseProcess {
  const { outcome } = input;
  const at =
    outcome.kind === "offered"
      ? "ready"
      : outcome.kind === "releasing"
        ? "running"
        : outcome.kind === "released"
          ? "live"
          : "failed";
  const stopsAt =
    at === "failed" && !input.steps.some((step) => step.kind !== "live" && step.state === "failed")
      ? input.steps.find((step) => step.kind !== "live" && step.state !== "done")
      : undefined;
  return {
    process: "release",
    tag: input.tag,
    ...(input.replaces.kind === "release" ? { from: input.replaces.tag } : {}),
    at,
    ...(at === "ready" || input.released === undefined ? {} : { released: input.released }),
    mayRelease: input.mayRelease,
    ...(input.releaser === undefined ? {} : { releaser: input.releaser }),
    ...(input.rollback === true ? { rollback: true } : {}),
    fixer: input.fixer,
    steps:
      stopsAt === undefined
        ? input.steps
        : input.steps.map((step) =>
            step === stopsAt && step.kind !== "live"
              ? { ...step, state: "failed" as const, reason: step.reason ?? input.why }
              : step,
          ),
  };
}

/** It went out: live, or live and since followed by a newer release. */
const wentOut = (outcome: ReleaseOutcome) =>
  outcome.kind === "released" || outcome.kind === "superseded";

/** The release sheet's own words: its title and its folds' names. */
export const RELEASE_SHEET_WORDS = {
  /**
   * The sheet's title, whatever its steps say of it: a release by its version, a roll back by the
   * version production goes back to; while that is not read, what it is.
   */
  title: (kind: "release" | "rollback", tag?: string) =>
    kind === "release"
      ? tag === undefined
        ? "Release"
        : `Release ${tag}`
      : tag === undefined
        ? "Roll back"
        : `Roll back to ${tag}`,
  /** Its changes' list: what goes out, said past once it went out. */
  whatGoesOut: (outcome: ReleaseOutcome) => (wentOut(outcome) ? "What went out" : "What goes out"),
  /** Where its code comes from: the repositories, the commits a roll back goes back to. */
  where: "Where",
  stage: "Stage",
  onStage: (running: number, total: number) =>
    running === total
      ? `${total === 1 ? "It" : total === 2 ? "Both" : `All ${String(total)}`} ran on Stage`
      : `${String(running)} of ${String(total)} ran on Stage`,
  openStage: "Open Stage",
  /** Beside the press, the version it tags: the field that names another. */
  changeVersion: "Change",
} as const;
