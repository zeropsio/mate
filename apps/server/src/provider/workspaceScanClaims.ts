import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";

/** How a folder's scan ended for those waiting on it: run to its end, or abandoned mid-scan by
 * its request (interrupted), which leaves the scan to the next waiter. */
export type WorkspaceScanEnd = "ended" | "abandoned";

/** What a request for a folder's scan holds: the scan itself, or the one already running there. */
export type WorkspaceScanClaim =
  | { readonly _tag: "Owner" }
  | { readonly _tag: "Joined"; readonly scanEnded: Effect.Effect<WorkspaceScanEnd> };

/**
 * One running scan per instance and folder. A request that finds a scan running there joins it
 * and waits for its end, so every request's answer is the scan's outcome, never a guess that it
 * is still out. An owner's claim is a resource of its scope: taken uninterruptibly and released
 * however the scope closes, so no folder is left claimed with its waiters waiting forever.
 */
export const makeWorkspaceScanClaims = <Instance>() =>
  Effect.gen(function* () {
    const running = yield* Ref.make<
      ReadonlyMap<Instance, ReadonlyMap<string, Deferred.Deferred<WorkspaceScanEnd>>>
    >(new Map());
    const take = (instance: Instance, cwd: string) =>
      Effect.gen(function* () {
        const mine = yield* Deferred.make<WorkspaceScanEnd>();
        const existing = yield* Ref.modify(running, (scans) => {
          const folders = scans.get(instance);
          const scan = folders?.get(cwd);
          if (scan !== undefined) return [scan, scans] as const;
          const next = new Map(scans);
          next.set(instance, new Map(folders).set(cwd, mine));
          return [undefined, next] as const;
        });
        return existing === undefined
          ? ({ _tag: "Owner", mine } as const)
          : ({ _tag: "Joined", scanEnded: Deferred.await(existing) } as const);
      });
    const release = (
      instance: Instance,
      cwd: string,
      mine: Deferred.Deferred<WorkspaceScanEnd>,
      end: WorkspaceScanEnd,
    ) =>
      Ref.update(running, (scans) => {
        const folders = new Map(scans.get(instance));
        if (folders.get(cwd) !== mine) return scans;
        folders.delete(cwd);
        const next = new Map(scans);
        if (folders.size) next.set(instance, folders);
        else next.delete(instance);
        return next;
      }).pipe(Effect.andThen(Deferred.succeed(mine, end)), Effect.asVoid);
    const claim = (
      instance: Instance,
      cwd: string,
    ): Effect.Effect<WorkspaceScanClaim, never, Scope.Scope> =>
      Effect.acquireRelease(take(instance, cwd), (held, exit) =>
        held._tag === "Owner"
          ? release(instance, cwd, held.mine, Exit.hasInterrupts(exit) ? "abandoned" : "ended")
          : Effect.void,
      ).pipe(
        Effect.map((held): WorkspaceScanClaim =>
          held._tag === "Owner" ? { _tag: "Owner" } : held,
        ),
      );
    return { claim };
  });
