import { runHolderStop, type RunDialog } from "@t3tools/client-runtime/zerops";
import type { ZeropsLease, ZeropsVersionRun } from "@t3tools/contracts";
import { repoOfUrl, type HqChange } from "@t3tools/shared/hqChanges";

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
  ownerId: string | undefined,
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
      const stop = runHolderStop(holder, ownerId, runs);
      const person = run?.person ?? draft?.authorUserId;
      const heldBy =
        stop !== undefined || person == null
          ? undefined
          : person === ownerId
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
