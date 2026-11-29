import type { HqChange } from "@t3tools/shared/hqChanges";

type ReportedSteps = NonNullable<HqChange["previewBuild"]>["steps"];
type ReportedStep = NonNullable<ReportedSteps>[number];

export interface BuildProgressStep {
  readonly part: ReportedStep["part"];
  readonly phase: ReportedStep["phase"];
  readonly state: ReportedStep["state"] | "queued";
}

const phaseOrder = { build: 0, deploy: 1, health: 2 } as const;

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
