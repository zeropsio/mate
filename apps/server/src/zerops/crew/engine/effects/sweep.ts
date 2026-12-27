/**
 * `crew.sweep` (replay-safe): at boot, every copy on a host read from git,
 * not from memory (`CrewWorkspace.sweep`, unchanged): a dirty copy's work saved as a WIP commit,
 * an open merge left as rework, a checked copy's tracked edits held, a tip the engine did not
 * write or an unreadable ref parked, a missing copy named for `crew.recover`.
 *
 * The sweep's WIP commit carries the sweep's own subject ({@link SWEEP_SUBJECT}) and no trailer.
 * Run again after a crash, the handler first adopts such a commit sitting right on a copy's
 * recorded tip — the sweep's own, unrecorded — and answers it as committed with its files, so
 * nothing parks on the sweep's own write and nothing is committed twice.
 *
 * @module zerops/crew/engine/effects/sweep
 */
import { crewIdOfOwner } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { seatOfLane, type CrewSeat } from "../../crewLanes.ts";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import type { ZeropsRepositories } from "../../../ZeropsRepositorySource.ts";
import {
  CrewShell,
  git,
  laneStands,
  runFields,
  statusOf,
  type CrewShellService,
} from "../../CrewShell.ts";
import { CrewStore } from "../../CrewStore.ts";
import { CrewWorkspace, type SweepLane, type SweepOutcome } from "../../CrewWorkspace.ts";
import {
  CREW_EFFECT_KINDS,
  done,
  payloadOf,
  READ_TIMEOUT,
  readLane,
  savedBy,
  settled,
} from "./shared.ts";

/** The subject of the WIP commit `CrewWorkspace.sweep` writes. */
export const SWEEP_SUBJECT = "wip(sweep): lane work left uncommitted at boot";

export interface SweepPayload {
  readonly host: string;
  /** Crewmates whose open task passed its check: their copies are never committed. */
  readonly checked: ReadonlyArray<string>;
}

export type SweepValue = SweepOutcome;

/** Git could not read the copy: what it holds is not known. */
export const copyUnreadable = (copy: SweepLane): boolean =>
  copy._tag === "parked" &&
  (copy.reason === "unreadable-ref" || copy.reason === "unreadable-status");

/** Whether git reads a seat's copy now; it never writes. One not there at all is the sweep's to find. */
export const copyReads = (shell: CrewShellService, host: string, seat: CrewSeat) => {
  const at = { lane: seat };
  return runFields(
    shell,
    host,
    "copyReads",
    `${laneStands(seat)} || exit 0\n` +
      `${git(at, ["rev-parse", "-q", "--verify", "HEAD"])} >/dev/null || exit 1\n` +
      `${statusOf(at)} >/dev/null || exit 1\n`,
    READ_TIMEOUT,
  ).pipe(Effect.as(true), Effect.catchTags({ CrewGitError: () => Effect.succeed(false) }));
};

/** A copy the crew has no record of to sweep by: only whether it reads, so a need about it can go. */
export const sweptUnrecorded = (shell: CrewShellService, host: string, seat: CrewSeat) =>
  copyReads(shell, host, seat).pipe(
    Effect.map((reads) => ({
      swept: false,
      copy: reads ? ({ _tag: "clean" } as const) : ({ _tag: "unread", cause: "git" } as const),
    })),
    // No answer is no read of it: the need stands and the copy is looked at again.
    Effect.catchTags({ CrewShellError: () => Effect.succeed({ swept: false }) }),
  );

/** The try (about 15 s after the first) from which a boot no longer waits for a mount to come up. */
const MOUNTS_UP_BY_TRY = 5;

/**
 * The copy's host is mounted no longer: a whole read of the mount table does not list it, past the
 * first tries, while a container that just started may still be mounting. No later try can reach
 * it, and a sweep still owed holds the Mate's update and the crewmate's next turn.
 */
export const sweepHostGone = (mounts: ZeropsRepositories, host: string, attempt: number): boolean =>
  attempt >= MOUNTS_UP_BY_TRY &&
  mounts._tag === "available" &&
  !mounts.limitations?.length &&
  !mounts.repositories.some((repo) => repo.host === host);

export const makeSweep = Effect.gen(function* () {
  const workspace = yield* CrewWorkspace;
  const shell = yield* CrewShell;
  const store = yield* CrewStore;

  /** The sweep's own unrecorded WIP commits, recorded; their tips by copy. */
  const adoptOwnCommits = (host: string, crew: string) =>
    Effect.gen(function* () {
      const adopted = new Map<string, string>();
      for (const lane of yield* store.lanesOnHost(host)) {
        if (lane.crew !== crew || lane.recordedTip === null || lane.frozenSince !== null) continue;
        const evidence = yield* readLane(shell, host, seatOfLane(lane)).pipe(
          // Git can't read this copy: the sweep parks it, and the others are read all the same.
          Effect.catchTags({ CrewGitError: () => Effect.succeed(undefined) }),
        );
        if (
          evidence !== undefined &&
          evidence.present &&
          evidence.tip !== lane.recordedTip &&
          evidence.parent === lane.recordedTip &&
          evidence.subject === SWEEP_SUBJECT
        ) {
          yield* store.updateLane(lane.crew, lane.lane, (row) => ({
            ...row,
            recordedTip: evidence.tip,
          }));
          adopted.set(lane.lane, evidence.tip);
        }
      }
      return adopted;
    });

  return {
    kind: CREW_EFFECT_KINDS.sweep,
    run: (row) =>
      settled(
        Effect.gen(function* () {
          const payload = payloadOf<SweepPayload>(row);
          const crew = crewIdOfOwner(row.conversationId);
          const adopted = yield* adoptOwnCommits(payload.host, crew);
          const swept = yield* workspace.sweep(payload.host, crew, new Set(payload.checked));
          const lanes = yield* Effect.forEach(swept.lanes, (lane) =>
            lane._tag === "clean" && adopted.get(lane.handle) === lane.tip
              ? Effect.map(
                  savedBy(shell, payload.host, { crew, handle: lane.handle }, lane.tip),
                  (saved): SweepLane => ({
                    handle: lane.handle,
                    _tag: "committed",
                    tip: lane.tip,
                    saved,
                  }),
                )
              : Effect.succeed(lane),
          );
          return done({ lanes, brokenRefs: swept.brokenRefs } satisfies SweepValue);
        }),
      ),
  } satisfies EffectHandler;
});
