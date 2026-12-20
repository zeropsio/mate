import type { HqChange } from "@t3tools/shared/hqChanges";
import { buildProgress, type BuildProgressStep } from "./buildProgress.ts";
import { buildReasonWords } from "./buildWords.ts";
import { partName } from "./recipeTier.ts";

type PreviewBuild = NonNullable<HqChange["previewBuild"]>;
type PartResult = NonNullable<PreviewBuild["parts"]>[number];
type PreviewBuildStep = Omit<BuildProgressStep, "state"> & {
  readonly state: BuildProgressStep["state"] | "stopped" | "unfinished";
};

export interface PreviewBuildPart {
  /** The part as people read it (`partName`); HQ reports it by its stage hostname. */
  readonly name: string;
  readonly result?: PartResult;
  readonly steps: ReadonlyArray<PreviewBuildStep>;
}

/** Parts appear from either report. A terminal result never invents progress steps. */
export function previewBuildParts(
  build: HqChange["previewBuild"],
): ReadonlyArray<PreviewBuildPart> {
  const parts = new Map<string, { name: string; result?: PartResult; steps: PreviewBuildStep[] }>();
  const partOf = (hostname: string) => {
    const part = parts.get(hostname) ?? { name: partName(hostname), steps: [] };
    parts.set(hostname, part);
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
  // Its reason as the person reads it (`buildReasonWords`), as its name is.
  for (const result of build?.parts ?? [])
    partOf(result.part).result =
      result.reason === undefined ? result : { ...result, reason: buildReasonWords(result.reason) };
  return [...parts.values()];
}

/**
 * The Accepted version on the change's preview: its latest, while HQ's `open` stands on that preview
 * by its runs' own slot (`openCopyAt`); none while newer work stopped it or it has none.
 */
export function reviewPreviewOf(change: {
  readonly copyAt?: "draft" | "preview" | undefined;
  readonly acceptedVersion?: { readonly number: number } | undefined;
}): ReadonlyArray<number> {
  const version = change.acceptedVersion?.number;
  return change.copyAt === "preview" && version !== undefined ? [version] : [];
}

/** How many of a repository's latest passed builds its usual check time is read from. */
const USUAL_OF = 5;

/**
 * How long a repository's Preview check usually takes: the middle of its latest passed builds, each
 * from its start to its last part's health probe, as the application's changes keep them. None
 * before one has passed.
 */
export function previewCheckUsualMs(
  changes: ReadonlyArray<Pick<HqChange, "previewBuild">> | undefined,
  repo: string,
): number | undefined {
  const latest = (changes ?? [])
    .flatMap((change) => {
      const build = change.previewBuild;
      // A build covering several repositories paces each of them.
      if (build?.state !== "passed" || !build.repos.some((entry) => entry.repo === repo)) return [];
      const start = Date.parse(build.at);
      const probed = (build.parts ?? []).flatMap((part) =>
        part.probe === undefined ? [] : [Date.parse(part.probe.at)],
      );
      const ms = Math.max(...probed) - start;
      return probed.length === 0 || !(ms > 0) ? [] : [{ start, ms }];
    })
    .sort((left, right) => right.start - left.start)
    .slice(0, USUAL_OF)
    .map(({ ms }) => ms)
    .sort((left, right) => left - right);
  return latest[Math.floor(latest.length / 2)];
}
