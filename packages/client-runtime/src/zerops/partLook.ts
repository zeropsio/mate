import type { ChangeLink, HqChange, HqPreview } from "@t3tools/shared/hqChanges";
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

/** Only HQ's placement observations identify a version presently on a Preview. */
export function reviewPreviewOf(
  link: ChangeLink,
  observations: ReadonlyArray<HqPreview> | undefined,
) {
  return (observations ?? []).flatMap((preview) =>
    preview.kind === "version" &&
    preview.repo === link.repo &&
    preview.number === link.number &&
    preview.version !== undefined
      ? [{ service: preview.part, version: preview.version }]
      : [],
  );
}
