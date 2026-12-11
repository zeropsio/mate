import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";

/** What a request for a folder's scan holds: the scan itself, or the one already running there. */
export type WorkspaceScanClaim =
  | { readonly _tag: "Owner"; readonly release: Effect.Effect<void> }
  | { readonly _tag: "Joined"; readonly scanEnded: Effect.Effect<void> };

/**
 * One running scan per instance and folder. A request that finds a scan running there joins it
 * and waits for its end, so every request's answer is the scan's outcome, never a guess that it
 * is still out.
 */
export const makeWorkspaceScanClaims = <Instance>() =>
  Effect.gen(function* () {
    const running = yield* Ref.make<
      ReadonlyMap<Instance, ReadonlyMap<string, Deferred.Deferred<void>>>
    >(new Map());
    const claim = Effect.fn("WorkspaceScanClaims.claim")(function* (
      instance: Instance,
      cwd: string,
    ) {
      const mine = yield* Deferred.make<void>();
      const existing = yield* Ref.modify(running, (scans) => {
        const folders = scans.get(instance);
        const scan = folders?.get(cwd);
        if (scan !== undefined) return [scan, scans] as const;
        const next = new Map(scans);
        next.set(instance, new Map(folders).set(cwd, mine));
        return [undefined, next] as const;
      });
      if (existing !== undefined) {
        return { _tag: "Joined", scanEnded: Deferred.await(existing) } satisfies WorkspaceScanClaim;
      }
      const release = Ref.update(running, (scans) => {
        const folders = new Map(scans.get(instance));
        if (folders.get(cwd) !== mine) return scans;
        folders.delete(cwd);
        const next = new Map(scans);
        if (folders.size) next.set(instance, folders);
        else next.delete(instance);
        return next;
      }).pipe(Effect.andThen(Deferred.succeed(mine, undefined)), Effect.asVoid);
      return { _tag: "Owner", release } satisfies WorkspaceScanClaim;
    });
    return { claim };
  });
