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
import { isLetGo, makeCopyHolds } from "../copyHolds.ts";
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
  const copyHolds = yield* makeCopyHolds;

  /**
   * A copy given back: one holding work not landed stays, unless `discardUnlanded` drops it. A copy
   * on a lease goes with the lease (zcp resets its container), so zcp reads it whole and
   * refuses while it alone holds anything, files git ignores included; one on a dev service goes
   * here, and only once zcp named the files it alone holds and its person let each go (`letGo`): the
   * question's own read is old by now, so it is read again with its processes stopped. Removal and a copy nothing needs any more (`crew.copy.release`, which never discards) both
   * go this one way.
   */
  const giveBack = (
    row: EffectRow,
    asked: {
      readonly handle: string;
      readonly discardUnlanded: boolean;
      readonly letGo?: ReadonlyArray<string> | null;
      readonly letGoCommits?: number | null;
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
        let removedHere = false;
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
          const goesWithLease = leased && !asked.discardUnlanded && asked.letGo === undefined;
          let stoodAs: string | null | undefined;
          let files: ReadonlyArray<string> | null = null;
          if (!goesWithLease) {
            const read = yield* copyHolds(seat, { leased, stop: true });
            const held = read.files;
            files = held;
            // Nothing asks again once the crewmate is gone, so a read that fails is tried again.
            if (held === null && asked.letGo !== null)
              return { _tag: "Retry", reason: "What the copy holds cannot be read." } as const;
            stoodAs = held === null ? null : read.stoodAs;
            if (held !== null && !isLetGo(held, asked.letGo))
              return done({
                _tag: "lease-kept",
                reason: "files nobody let go",
                copyStands: true,
                unsaved: {
                  files: held.length,
                  names: held,
                  commits: asked.letGoCommits === undefined ? 0 : asked.letGoCommits,
                },
              });
          }
          const cleaned = yield* workspace.cleanup(seat, {
            discard: asked.discardUnlanded,
            letGoCommits: asked.letGoCommits,
            goesWithLease,
            stoodAs,
          });
          if (cleaned._tag === "kept") {
            // A file came or went since that read: the next try reads it and names it.
            if (
              typeof stoodAs === "string" &&
              cleaned.unlanded !== null &&
              cleaned.unlanded <= (asked.letGoCommits ?? 0)
            )
              return { _tag: "Retry", reason: "The copy changed as it was removed." } as const;
            return done({
              _tag: "unlanded-commits",
              commits: cleaned.unlanded,
              ...(files === null ? {} : { files }),
            });
          }
          needsCleanup = cleaned._tag === "clear";
          removedHere = !needsCleanup;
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
              copyStands: !removedHere,
            });
          if (result.outcome === "refused") {
            const reason = result.leases
              .map(({ lease, unsaved }) => [lease, ...unsaved.files, ...unsaved.commits].join(" "))
              .join("\n");
            const files = result.leases.flatMap(({ unsaved }) => unsaved.files);
            return done({
              _tag: "lease-kept",
              copyStands: !removedHere,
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
