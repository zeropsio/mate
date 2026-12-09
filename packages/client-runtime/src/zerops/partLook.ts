import type { HqChange } from "@t3tools/shared/hqChanges";
import { buildProgress, type BuildProgressStep } from "./buildProgress.ts";

type PreviewBuild = NonNullable<HqChange["previewBuild"]>;
type PartResult = NonNullable<PreviewBuild["parts"]>[number];
type PreviewBuildStep = Omit<BuildProgressStep, "state"> & {
  readonly state: BuildProgressStep["state"] | "stopped" | "unfinished";
};

export interface PreviewBuildPart {
  readonly name: string;
  readonly result?: PartResult;
  readonly steps: ReadonlyArray<PreviewBuildStep>;
}

/** Parts appear from either report. A terminal result never invents progress steps. */
export function previewBuildParts(
  build: HqChange["previewBuild"],
): ReadonlyArray<PreviewBuildPart> {
  const parts = new Map<string, { name: string; result?: PartResult; steps: PreviewBuildStep[] }>();
  const partOf = (name: string) => {
    const part = parts.get(name) ?? { name, steps: [] };
    parts.set(name, part);
    return part;
  };
  for (const step of buildProgress(build?.steps)) {
    const active = build?.state === "building" || build?.state === "queued";
    // HQ retains the last progress report when a build ends. It no longer describes active work.
    partOf(step.part).steps.push(
      active || step.state !== "started"
        ? step
        : { ...step, state: build?.state === "stopped" ? "stopped" : "unfinished" },
    );
  }
  for (const result of build?.parts ?? []) partOf(result.part).result = result;
  return [...parts.values()];
}

/**
 * The Accepted version on the change's preview: its latest, while HQ's `open` is that preview; none
 * while newer work stopped it or it has none.
 */
export function reviewPreviewOf(change: {
  readonly open?: HqChange["open"];
  readonly acceptedVersion?: { readonly number: number } | undefined;
}): ReadonlyArray<number> {
  const version = change.acceptedVersion?.number;
  return change.open?.slot === "preview" && version !== undefined ? [version] : [];
}
