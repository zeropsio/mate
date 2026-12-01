import type { HqChange } from "@t3tools/shared/hqChanges";
import type { BuildState } from "./buildWords.ts";

type PreviewBuild = NonNullable<HqChange["previewBuild"]>;
type ReportedSteps = PreviewBuild["steps"];
type ReportedStep = NonNullable<ReportedSteps>[number];

export interface BuildProgressStep {
  readonly part: ReportedStep["part"];
  readonly phase: ReportedStep["phase"];
  readonly state: ReportedStep["state"] | "queued";
}

const phaseOrder = { build: 0, deploy: 1, health: 2 } as const;
const phases = Object.keys(phaseOrder) as ReportedStep["phase"][];

/** Keep HQ's part order. A report after the first failed step cannot mark a later step done. */
export function buildProgress(steps: ReportedSteps): ReadonlyArray<BuildProgressStep> {
  const parts = new Map<string, ReportedStep[]>();
  for (const step of steps ?? []) {
    const part = parts.get(step.part);
    if (part === undefined) parts.set(step.part, [step]);
    else part.push(step);
  }
  let failed = false;
  return [...parts.values()].flatMap((part) =>
    part
      .sort((left, right) => phaseOrder[left.phase] - phaseOrder[right.phase])
      .map((step) => {
        if (failed) return { ...step, state: "queued" as const };
        failed = step.state === "failed";
        return step;
      }),
  );
}

/** The ordered steps begin where this part started. A reused Preview can start at health. */
export function previewPartPhases(steps: ReadonlyArray<Pick<BuildProgressStep, "phase">>) {
  const first = steps[0];
  return first === undefined ? [] : phases.slice(phaseOrder[first.phase]);
}

export function previewBuildInProgress(
  steps: ReportedSteps,
): Extract<BuildState, { kind: "building" }> {
  const reports = buildProgress(steps);
  const active =
    reports.find(({ state }) => state === "started") ??
    reports.findLast(({ state }) => state !== "queued");
  if (active === undefined) return { kind: "building" };
  const plan = previewPartPhases(reports.filter(({ part }) => part === active.part));
  const step = { part: active.part, phase: active.phase };
  const progress = { number: plan.indexOf(step.phase) + 1, total: plan.length };
  return { kind: "building", step, progress };
}

/** A lock waits for its holder, even when HQ also reports a retry time. */
export function waitingForPreviewStage(
  build: Pick<PreviewBuild, "reason" | "retryAt"> | undefined,
  mate: string,
  holder: string | undefined,
  clock: (at: string) => string | undefined,
): Extract<BuildState, { kind: "waiting" }> {
  const retryAt = build?.retryAt;
  const retrying =
    build?.reason === "stage_unavailable" ||
    (retryAt !== undefined && build?.reason !== "stage_lock");
  if (!retrying) {
    return { kind: "waiting", reason: { kind: "held", change: holder } };
  }
  const at = retryAt === undefined ? undefined : clock(retryAt);
  return {
    kind: "waiting",
    reason: { kind: "retry", mate, ...(at === undefined ? {} : { at }) },
  };
}
