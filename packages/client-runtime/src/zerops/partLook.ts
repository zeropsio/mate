import type { ZeropsLease } from "@t3tools/contracts";
import type { ChangeLink, HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import { buildProgress, type BuildProgressStep } from "./buildProgress.ts";
import { draftLook, type DraftDisposition, type DraftLook, type DraftState } from "./draftLook.ts";
import { mateParts } from "./mateParts.ts";
import type { ZeropsPublicRoute } from "./publicRoutes.ts";
import type { PoolPair } from "./servicePairs.ts";
import { tryItTargets, type ReviewTryTargets } from "./tryItTargets.ts";

/**
 * What every surface draws for one change: Your app (the stage of each part of the change's own
 * repository, never another part's) and its Draft (the change's working copy, with the state zcp
 * last wrote for it).
 */
export interface PartLook {
  readonly app: ReviewTryTargets["builds"];
  readonly draft: DraftLook;
}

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

/** The one decision behind Try it, the Draft pane and the change's chat buttons. */
export function partLook(input: {
  /** The Mate's project as the menu read it; undefined while its services are unread. */
  readonly project:
    | {
        readonly routes: ReadonlyArray<ZeropsPublicRoute>;
        readonly hostnames: ReadonlyArray<string>;
        readonly pools: ReadonlyArray<string> | undefined;
        readonly controlPlane: string | undefined;
      }
    | undefined;
  readonly tier: string | undefined;
  /** The change's repository, its part's dev service name. */
  readonly repository: string;
  readonly repositoryUrl: string | undefined;
  /** The external repository HQ says this repository follows or mirrors. */
  readonly repositoryRemote: string | undefined;
  readonly poolPairs: ReadonlyArray<PoolPair> | undefined;
  readonly disposition: DraftDisposition;
  readonly mateGone: boolean;
  readonly branch: string | undefined;
  readonly leases: ReadonlyArray<ZeropsLease> | undefined;
  /** zcp's read of the repository's classic dev half, when it has one. */
  readonly classic: {
    readonly branch: string | null | undefined;
    readonly copyState?: string | undefined;
  };
}): PartLook {
  const project = input.project;
  const { builds } = tryItTargets({
    routes: project?.routes ?? [],
    hostnames: project?.hostnames ?? [],
    pools: project?.pools,
    controlPlane: project?.controlPlane,
    tier: input.tier,
    repository: input.repository,
    repositoryUrl: input.repositoryUrl,
    repositoryRemote: input.repositoryRemote,
    poolPairs: input.poolPairs,
  });
  const classicPart =
    project === undefined
      ? undefined
      : mateParts({
          services: project.hostnames.map((hostname) => ({ hostname })),
          routes: project.routes,
          pools: project.pools,
          controlPlane: project.controlPlane,
          tier: input.tier,
          poolPairs: input.poolPairs,
        }).parts.find((part) => part.devService === input.repository && !part.pooled);
  return {
    app: builds,
    draft: draftLook({
      disposition: input.disposition,
      mateGone: input.mateGone,
      branch: input.branch,
      repositoryUrl: input.repositoryUrl,
      repositoryRemote: input.repositoryRemote,
      leases: input.leases,
      classic:
        project === undefined
          ? undefined
          : classicPart === undefined
            ? null
            : { hostname: classicPart.devService, ...input.classic },
    }),
  };
}

/** The line a surface shows beside a Draft for zcp's state; none while zcp wrote none. */
export function draftStateLine(state: DraftState | undefined): string | undefined {
  switch (state) {
    case undefined:
    case "running":
      return undefined;
    case "parked":
      return "Asleep; it wakes when opened.";
    case "starting":
      return "Starting…";
    case "stopped":
      return "Stopped; it starts again when opened.";
    case "failed":
      return "Stopped with an error; opening it tries again.";
    case "unknown":
      return "Mate lost touch with it; this updates when it reports again.";
  }
}

/**
 * The line a surface shows where a change offers no Draft to open: why, in place of nothing.
 * `mateName` is the change's Mate as the surface names it.
 */
export function draftAbsentLine(
  look: Exclude<DraftLook, { readonly kind: "openable" }>,
  mateName: string,
): string {
  if (look.kind !== "unavailable")
    return look.kind === "accepted" ? "This draft was accepted." : "This draft was dropped.";
  switch (look.why) {
    case "change-unread":
      return "There is no draft to open.";
    case "unreported":
      return `Waiting for ${mateName} to report its drafts.`;
    case "none":
      return `There is no copy of this draft with ${mateName} right now. It can be opened once ${mateName} works on it again.`;
    case "mate-gone":
      return "This draft's Mate has left the app, so the draft can't be opened.";
  }
}
