/**
 * A pool writer's or a dev service's copy given back (`crew.lane.remove`, `crew.copy.release`).
 *
 * @module crew/engine/effects/copyGiveBack
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { EffectRow } from "../../../../engine/outbox/EffectOutbox.ts";
import { ZeropsCli } from "../../../ZeropsCli.ts";
import { ZeropsRepositorySource } from "../../../ZeropsRepositorySource.ts";
import { laneDirectory, leaseBranch, type CrewSeat } from "../../crewLanes.ts";
import { CrewStore } from "../../CrewStore.ts";
import { CrewWorkspace } from "../../CrewWorkspace.ts";
import { done, laneKey, settled } from "./shared.ts";

/** The path a `git status` line of zcp's names, a file of the seat's own copy without the copy's folder. */
const fileOf = (seat: CrewSeat, line: string): string => {
  const path = line.slice(3);
  const inCopy = path.split(`${laneDirectory(seat)}/`)[1];
  return inCopy === undefined || inCopy === "" ? path : inCopy;
};

export const makeCopyGiveBack = Effect.gen(function* () {
  const store = yield* CrewStore;
  const workspace = yield* CrewWorkspace;
  const cli = yield* ZeropsCli;
  const repositories = yield* ZeropsRepositorySource;

  /**
   * A copy given back: one holding work not landed stays, unless `discardUnlanded` drops it. A copy
   * on a lease goes with the lease (zcp resets its container), so zcp reads it whole and
   * refuses while it alone holds anything, files git ignores included; one on a dev service goes
   * here. Removal and a copy nothing needs any more (`crew.copy.release`, which never discards) both
   * go this one way.
   */
  const giveBack = (
    row: EffectRow,
    asked: {
      readonly handle: string;
      readonly discardUnlanded: boolean;
      readonly lease?: { readonly id: string };
      readonly host?: string;
      readonly pool?: string;
    },
  ) =>
    settled(
      Effect.gen(function* () {
        const seat = laneKey(row, asked.handle);
        const leased = asked.lease !== undefined || asked.pool !== undefined;
        // Its service is mounted no more: its record goes once zcp says the lease did.
        let unmounted = false;
        let needsCleanup = Option.isSome(yield* store.getLane(seat.crew, seat.handle));
        if (needsCleanup && leased) {
          const mounts = yield* repositories.refresh;
          if (mounts._tag !== "available")
            return { _tag: "Retry", reason: "The writer's mount cannot be read." } as const;
          if (!mounts.repositories.some((repo) => repo.host === asked.host)) {
            if (mounts.limitations?.length)
              return { _tag: "Retry", reason: mounts.limitations.join(" ") } as const;
            unmounted = true;
            needsCleanup = false;
          }
        }
        if (needsCleanup) {
          const cleaned = yield* workspace.cleanup(seat, {
            discard: asked.discardUnlanded,
            goesWithLease: leased && !asked.discardUnlanded,
          });
          if (cleaned._tag === "kept") return done({ _tag: "unlanded-commits" });
          needsCleanup = cleaned._tag === "clear";
        }
        const releasing = asked.lease
          ? cli.leaseReleaseCopy({ leaseId: asked.lease.id })
          : asked.pool !== undefined
            ? cli.leaseReleaseHeld({ pool: asked.pool, branch: leaseBranch(seat) })
            : undefined;
        if (releasing !== undefined) {
          const result = yield* releasing;
          if (result.outcome === "failed")
            return done({
              _tag: "lease-kept",
              reason: result.reason,
              copyStands: needsCleanup || unmounted,
            });
          if (result.outcome === "refused") {
            const reason = result.leases
              .map(({ lease, unsaved }) => [lease, ...unsaved.files, ...unsaved.commits].join(" "))
              .join("\n");
            const files = result.leases.flatMap(({ unsaved }) => unsaved.files);
            return done({
              _tag: "lease-kept",
              copyStands: needsCleanup || unmounted,
              reason: asked.lease ? reason.replaceAll(asked.lease.id, "[lease id]") : reason,
              unsaved: {
                files: files.length,
                names: files.map((line) => fileOf(seat, line)),
                commits: result.leases.reduce(
                  (sum, { unsaved }) => sum + unsaved.commits.length,
                  0,
                ),
              },
            });
          }
          if (needsCleanup || unmounted) yield* store.deleteLane(seat.crew, seat.handle);
          if (result.outcome === "ended") return done({ _tag: "lease-ended" });
        }
        return done({ _tag: "removed" });
      }),
    );

  return giveBack;
});
