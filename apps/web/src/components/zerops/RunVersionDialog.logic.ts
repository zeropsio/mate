import {
  RUN_PHASES,
  runHolderStop,
  type RunDialog,
  type RunPhase,
} from "@t3tools/client-runtime/zerops";
import type { ZeropsLease, ZeropsVersionRun } from "@t3tools/contracts";
import { repoOfUrl, type HqChange } from "@t3tools/shared/hqChanges";
import type { ProcessStep } from "./primitives";

const PHASE_WORDS: Record<RunPhase, string> = {
  place: "Reserving and starting a dev-pool container",
  checkout: "Checking out",
  install: "Installing",
  start: "Starting",
};

export function runVersionStartSteps(phase: RunPhase | undefined): ReadonlyArray<ProcessStep> {
  const current = phase === undefined ? -1 : RUN_PHASES.indexOf(phase);
  return RUN_PHASES.map((id, index) => ({
    id,
    label: PHASE_WORDS[id],
    state: index < current ? "done" : index === current ? "running" : "queued",
    stateLabel: index < current ? "Done" : index === current ? "Running" : "Waiting",
  }));
}

export interface RunVersionHolderReads {
  readonly runTitles?: Readonly<Record<string, string>> | undefined;
  readonly leases?:
    | ReadonlyArray<Pick<ZeropsLease, "pool" | "alias" | "branch" | "repo">>
    | undefined;
  readonly drafts?:
    | ReadonlyArray<Pick<HqChange, "appId" | "repo" | "branch" | "title" | "authorUserId">>
    | undefined;
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
}

export function fullRunOffer(
  state: Extract<RunDialog, { kind: "full" }>,
  mateName: string,
  viewerId: string | undefined,
  runs: ReadonlyArray<ZeropsVersionRun>,
  { runTitles, leases, drafts, nameOf }: RunVersionHolderReads = {},
) {
  const rows = state.pools.flatMap(({ pool, holders }) =>
    holders.map((holder) => {
      const run = runs.find(({ id }) => id === holder.run);
      // The pool and alias identify the copy. Its repository distinguishes equal branch names.
      const lease =
        holder.branch === undefined
          ? undefined
          : leases?.find(
              (lease) =>
                lease.pool === pool &&
                lease.alias === holder.alias &&
                lease.branch === holder.branch,
            );
      const repository = lease?.repo === undefined ? null : repoOfUrl(lease.repo);
      const draft =
        repository === null
          ? undefined
          : drafts?.find(
              (draft) =>
                draft.appId === repository.appId &&
                draft.repo === repository.repo &&
                draft.branch === holder.branch,
            );
      const title = holder.run === undefined ? draft?.title : runTitles?.[holder.run];
      const stop = runHolderStop(holder, viewerId, runs);
      const person = run?.person ?? draft?.authorUserId;
      const heldBy =
        stop !== undefined || person == null
          ? undefined
          : person === viewerId
            ? ({ kind: "viewer" } as const)
            : ({ kind: "colleague", name: nameOf?.(person) } as const);
      return {
        key: `${pool}/${holder.alias}`,
        label: title
          ? ({ kind: "title", title } as const)
          : ({ kind: "unsaved", mateName } as const),
        stop,
        heldBy,
      };
    }),
  );
  const footer = state.placeFreed ? (["close", "again"] as const) : (["close"] as const);
  return { rows, footer };
}
