import type {
  ZeropsMateCopies,
  ZeropsRunVersionCheck,
  ZeropsRunVersionRefusal,
  ZeropsVersionRun,
} from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { Known } from "./knowledge/index.ts";

export type AcceptedRunVersion = NonNullable<HqChange["acceptedVersion"]>;
export type VersionRunTarget = Pick<ZeropsVersionRun, "change" | "version"> & {
  readonly builtTree: string;
};

/** An explicit empty snapshot establishes that no version runs. */
export function versionRunsOf(copies: Known<ZeropsMateCopies> | undefined) {
  if (copies?.state !== "known") return undefined;
  return copies.value.runs;
}

/** Change and version numbers are repository-local. Compare the frozen tree too. */
export const isVersionRun = (
  run: ZeropsVersionRun,
  version: Omit<VersionRunTarget, "builtTree"> & Pick<AcceptedRunVersion, "builtTree">,
) =>
  run.change === version.change &&
  run.version === version.version &&
  run.commit === version.builtTree;

export type RunVersionOffer =
  | { readonly kind: "start" }
  | {
      readonly kind: "active";
      readonly running: boolean;
      readonly places: ReadonlyArray<ZeropsVersionRun["parts"][number]>;
      readonly addresses: ReadonlyArray<string>;
      readonly stop: string | null;
      readonly words: string;
    };

const RUN_PLACES = new Intl.ListFormat("en");

function activeRunWords(run: ZeropsVersionRun, mayStop: boolean): string {
  const places = run.parts.map(({ alias, pool }) => `${alias} on ${pool}`);
  const where =
    places.length === 0
      ? "a temporary development place"
      : places.length === 1
        ? `the temporary place ${places[0]}`
        : `the temporary places ${RUN_PLACES.format(places)}`;
  const sentence = `Version ${String(run.version)} ${run.state === "running" ? "runs" : "is starting"} in ${where}, separate from the Preview.`;
  if (!mayStop) return sentence;
  const frees =
    places.length === 0 ? "its place" : places.length === 1 ? "that place" : "those places";
  return `${sentence} Stopping this version run frees ${frees}.`;
}

/** The same presses belong to an accepted version wherever it appears. */
export function runVersionOffer({
  owner,
  supported,
  accepted,
  builtTree,
  run,
}: {
  readonly owner: boolean;
  readonly supported: boolean;
  readonly accepted: boolean;
  readonly builtTree?: AcceptedRunVersion["builtTree"] | undefined;
  readonly run?: ZeropsVersionRun | undefined;
}): RunVersionOffer | null {
  if (!supported || !accepted || builtTree === null) return null;
  if (run?.state === "running" || run?.state === "starting") {
    return {
      kind: "active",
      running: run.state === "running",
      places: run.parts,
      addresses: run.state === "running" ? run.parts.flatMap(({ address }) => address || []) : [],
      stop: owner ? run.id : null,
      words: activeRunWords(run, owner),
    };
  }
  return owner ? { kind: "start" } : null;
}

type Refusal = ZeropsRunVersionRefusal["refused"];
export type RunPools = ZeropsRunVersionCheck["pools"];
export type RunPhase = ZeropsVersionRun["phase"];
export const RUN_PHASES = [
  "place",
  "checkout",
  "install",
  "start",
] as const satisfies ReadonlyArray<RunPhase>;

type Press = VersionRunTarget &
  Pick<ZeropsVersionRun, "person" | "origin"> & {
    readonly request: string;
    readonly before: ReadonlyArray<string>;
  };

export type RunDialog =
  | { readonly kind: "closed" }
  | { readonly kind: "confirm"; readonly replace?: string; readonly check?: ZeropsRunVersionCheck }
  | {
      readonly kind: "starting";
      readonly press: Press;
      readonly runId?: string;
      readonly seen?: true;
      readonly uncertain?: string;
    }
  | { readonly kind: "running"; readonly runId: string }
  | { readonly kind: "failed"; readonly reason: string; readonly missingTree?: true }
  | { readonly kind: "full"; readonly pools: RunPools; readonly placeFreed?: true };

export type RunDialogEvent =
  | { readonly kind: "check"; readonly check: ZeropsRunVersionCheck }
  | { readonly kind: "run"; readonly press: Press }
  | { readonly kind: "receipt"; readonly request: string; readonly runId: string }
  | { readonly kind: "refused"; readonly request?: string; readonly refusal: Refusal }
  | { readonly kind: "unavailable"; readonly request?: string; readonly reason: string }
  | { readonly kind: "uncertain"; readonly request: string; readonly reason: string }
  | { readonly kind: "snapshot"; readonly runs: ReadonlyArray<ZeropsVersionRun> }
  | { readonly kind: "stopped"; readonly runId: string }
  | { readonly kind: "again" }
  | { readonly kind: "close" };

/** Only the copy feed can make a submitted launch running or report how it failed. */
export function runDialog(state: RunDialog, event: RunDialogEvent): RunDialog {
  if (state.kind === "closed") return state;
  switch (event.kind) {
    case "close":
      return { kind: "closed" };
    case "again":
      return state.kind === "failed" || (state.kind === "full" && state.placeFreed)
        ? { kind: "confirm" }
        : state;
    case "check":
      return state.kind === "confirm" ? { ...state, check: event.check } : state;
    case "run":
      return state.kind === "confirm" && state.check !== undefined
        ? { kind: "starting", press: event.press }
        : state;
    case "receipt":
      return state.kind === "starting" && state.press.request === event.request && !state.seen
        ? { ...state, runId: event.runId }
        : state;
    case "uncertain":
      return state.kind === "starting" && state.press.request === event.request && !state.seen
        ? { ...state, uncertain: event.reason }
        : state;
    case "stopped": {
      if (state.kind === "full") {
        const pools = state.pools.map((pool) => {
          const holders = pool.holders.filter(({ run }) => run !== event.runId);
          const released = pool.holders.length - holders.length;
          return released === 0 ? pool : { ...pool, holders, free: pool.free + released };
        });
        return pools.some((pool, index) => pool !== state.pools[index])
          ? { kind: "full", pools, placeFreed: true }
          : state;
      }
      return (state.kind === "starting" || state.kind === "running") && state.runId === event.runId
        ? { kind: "closed" }
        : state;
    }
    case "unavailable":
    case "refused": {
      const answersCheck = state.kind === "confirm" && event.request === undefined;
      const answersStart =
        state.kind === "starting" && state.press.request === event.request && !state.seen;
      if (!answersCheck && !answersStart) return state;
      if (event.kind === "unavailable") return { kind: "failed", reason: event.reason };
      const { refusal } = event;
      if (refusal.code === "run_exists" && refusal.run !== undefined)
        return { kind: "confirm", replace: refusal.run };
      if (refusal.code === "pool_full") return { kind: "full", pools: refusal.pools ?? [] };
      return {
        kind: "failed",
        reason: refusal.message,
        ...(refusal.code === "tree_missing" ? { missingTree: true } : {}),
      };
    }
    case "snapshot": {
      if (state.kind === "running") {
        const run = event.runs.find(({ id }) => id === state.runId);
        return run === undefined || run.state === "stopped" ? { kind: "closed" } : state;
      }
      if (state.kind !== "starting") return state;
      const { press, runId } = state;
      const run = event.runs.find((run) =>
        runId === undefined
          ? isVersionRun(run, press) &&
            run.person === press.person &&
            run.origin === press.origin &&
            !press.before.includes(run.id)
          : run.id === runId,
      );
      if (run === undefined) return state.seen ? { kind: "closed" } : state;
      switch (run.state) {
        case "stopped":
          return { kind: "closed" };
        case "failed":
          return { kind: "failed", reason: run.reason ?? "The version did not start." };
        case "running":
          return { kind: "running", runId: run.id };
        case "starting":
          return state.seen ? state : { ...state, runId: run.id, seen: true };
      }
    }
  }
}

/** Of the named pool holders, only a running version of this person can be stopped here. */
export const runHolderStop = (
  holder: RunPools[number]["holders"][number],
  ownerId: string | undefined,
  runs: ReadonlyArray<ZeropsVersionRun>,
): string | undefined =>
  runs.find((run) => run.id === holder.run && run.person === ownerId && run.state === "running")
    ?.id;

type Service = NonNullable<AcceptedRunVersion["snapshot"]>["services"][number];
export type RunWarning =
  | { readonly kind: "today" }
  | { readonly kind: "later"; readonly count: number }
  | { readonly kind: "service-changed"; readonly then: Service; readonly now: Service }
  | { readonly kind: "service-added" | "service-removed"; readonly service: Service }
  | { readonly kind: "vault"; readonly count: number }
  | { readonly kind: "dependencies" };

export function runWarnings({
  version,
  latest,
  check,
  keepsData,
  vaultChangeCount,
}: {
  readonly version: Pick<AcceptedRunVersion, "number" | "snapshot">;
  /** HQ's newest accepted version of the change, whichever page of versions is loaded. */
  readonly latest: number | undefined;
  readonly check: ZeropsRunVersionCheck | undefined;
  readonly keepsData: boolean;
  /** Only where the vault's owner supplies a count for the compared digests. */
  readonly vaultChangeCount?: number;
}): ReadonlyArray<RunWarning> {
  const warnings: RunWarning[] = [{ kind: "today" }];
  // HQ numbers accepted versions contiguously, so the newest says how many came later.
  if (keepsData && latest !== undefined && latest > version.number)
    warnings.push({ kind: "later", count: latest - version.number });
  if (check === undefined) return warnings;
  if (version.snapshot !== null) {
    const then = new Map(version.snapshot.services.map((service) => [service.name, service]));
    for (const now of check.snapshot.services) {
      const previous = then.get(now.name);
      then.delete(now.name);
      if (previous === undefined) warnings.push({ kind: "service-added", service: now });
      else if (previous.type !== now.type || previous.version !== now.version)
        warnings.push({ kind: "service-changed", then: previous, now });
    }
    for (const service of then.values()) warnings.push({ kind: "service-removed", service });
    if (
      check.snapshot.vaultDigest !== version.snapshot.vaultDigest &&
      vaultChangeCount !== undefined
    )
      warnings.push({ kind: "vault", count: vaultChangeCount });
  }
  if (check.lockfileDiffers) warnings.push({ kind: "dependencies" });
  return warnings;
}

/** zcp supplies the exact built tree and HQ supplies the accepted title and date. */
export function acceptedVersionOfRun(
  run: ZeropsVersionRun,
  projectId: string,
  changes: ReadonlyArray<Pick<HqChange, "repo" | "number" | "mateProjectId" | "acceptedVersion">>,
) {
  const matches = new Map(
    changes.flatMap(({ repo, number, mateProjectId, acceptedVersion }) =>
      mateProjectId === projectId &&
      acceptedVersion !== undefined &&
      isVersionRun(run, {
        change: number,
        version: acceptedVersion.number,
        builtTree: acceptedVersion.builtTree,
      })
        ? [[repo, acceptedVersion] as const]
        : [],
    ),
  );
  return matches.size === 1 ? matches.values().next().value : undefined;
}
