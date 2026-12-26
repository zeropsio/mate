/**
 * The crew's effects on the crew's git and app handlers: every kind the crew's decider asks for
 * (`command.ts`) runs on the handler of `effects/` that does its work, its payload told in that
 * handler's terms and its outcome told back as the verdict the decider reads (`CrewEffectValues`).
 *
 * Each bridged handler keeps the row it was given — its effect id and attempt, which the handlers
 * adopt their own finished work by — and changes only its kind and payload, so a re-run reaches
 * the same evidence. The handler's own refusals (a conflict, a failed check, a refused landing) are
 * verdicts and come back `ok`; a `failed` outcome passes through unchanged, but for a Stop on a run
 * that already ended, which is a Stop done.
 *
 * The verdicts: a guard that stops a WIP commit, or a ref moved outside the engine, parks the
 * task; a landing's refusals hold, redo, retry or park it; a discard of a copy that is gone still
 * discards; a copy's creation fails in its setup's words.
 *
 * @module crew/engine/CrewEffectBridge
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type {
  ChatFileAttachment,
  ChatImageAttachment,
  EffectOutcome,
  Principal,
} from "@t3tools/contracts";
import { crewIdOfOwner } from "@t3tools/contracts";

import { Conversations } from "../../../engine/Conversations.ts";
import { updateLandedAt } from "../../../update/UpdateCandidate.ts";
import type { Command } from "../../../engine/domain/command.ts";
import type { EffectRow } from "../../../engine/outbox/EffectOutbox.ts";
import type { EffectHandler, HandlerResult } from "../../../engine/outbox/EffectWorker.ts";
import { setupCause } from "../crewSetupWords.ts";
import { ZeropsCli } from "../../ZeropsCli.ts";
import { ZeropsRepositorySource } from "../../ZeropsRepositorySource.ts";
import { CrewReads } from "../CrewReads.ts";
import { copyWorkDir } from "../crewShowOnDev.ts";
import { laneBranch, laneDirectory, leaseBranch, type CrewSeat } from "../crewLanes.ts";
import { CrewShell } from "../CrewShell.ts";
import { CrewStore } from "../CrewStore.ts";
import {
  CrewWorkspace,
  type DispatchOutcome,
  type KeepOutcome,
  type LaneParkReason,
} from "../CrewWorkspace.ts";
import { CrewDeliveryContext } from "./CrewDeliveryContext.ts";
import { crewDomain } from "./CrewOwner.ts";
import { deliveryWaitsOnSweep, mateConversations } from "./state.ts";
import {
  deliveryUnderUpdate,
  reportAfterUpdate,
  CHANGED_OUTSIDE_WORDS,
  type CrewEffectKind,
  type CrewEffectPayload,
  type CrewEffectValues,
  type LaneEnvironment,
  type LaneStatsValue,
} from "./command.ts";
import {
  CREW_EFFECT_KINDS as HANDLER_KINDS,
  done,
  engineRefs,
  laneKey,
  makeCrewEffectHandlers,
  readLane,
  settleError,
  sweepHostGone,
  type AppRunPayload,
  type AppStopPayload,
  type AppRunValue,
  type CheckPayload,
  type CheckpointPayload,
  type CheckpointValue,
  type CheckValue,
  type ClaimReadPayload,
  type ClaimReadValue,
  type CrewModuleError,
  type DeliverPayload,
  type DeliverValue,
  type DeployPollPayload,
  type DeployPollValue,
  type LandPayload,
  type LandValue,
  type LaneCreatePayload,
  type LaneCreateValue,
  type LaneResetPayload,
  type LaneResetValue,
  type MergeInPayload,
  type MergeInValue,
  type RecoverPayload,
  type RecoverValue,
  type SweepPayload,
  type SweepValue,
} from "./effects/index.ts";

type Asked<K extends CrewEffectKind> = Extract<CrewEffectPayload, { readonly kind: K }>;
type Verdict<K extends CrewEffectKind> = CrewEffectValues[K];

/** A payload that cannot reach its handler: the effect settles with this at once. */
class SettledAtOnce {
  readonly result: HandlerResult;
  constructor(result: HandlerResult) {
    this.result = result;
  }
}

const refusedFor = (reason: string) =>
  new SettledAtOnce({ _tag: "Done", outcome: { kind: "failed", reason, refused: true } });

/** What a guard found that stopped a crewmate's work from being saved, as a person reads it too. */
const GUARD_WORDS: Readonly<Record<Exclude<LaneParkReason, "rewritten">, string>> = {
  dependencies: "a dependency folder Git does not ignore",
  secrets: "a file that holds a secret",
  size: "a file too big to keep with the code",
};

/** A Stop whose run is already over, or never ran: the engine's refusals, a Stop done. */
const STOP_DONE = new Set(["run-ended", "run-not-running", "unknown-run", "stop-already-asked"]);

const environmentOf = (lane: LaneEnvironment) => ({
  ...(lane.crewPort === null ? {} : { crewPort: lane.crewPort }),
  env: lane.env,
});

/**
 * How one kind of the crew's reaches its handler: the handler's payload for the crew's, or a
 * settle at once; the crew's verdict for the handler's `ok` value; and, for a `failed` the crew
 * reads as done, the outcome instead.
 */
interface Translation<K extends CrewEffectKind, P, V> {
  readonly payload: (
    asked: Asked<K>,
    row: EffectRow,
  ) => Effect.Effect<P | SettledAtOnce, CrewModuleError>;
  readonly verdict: (
    value: V,
    asked: Asked<K>,
    row: EffectRow,
  ) => Effect.Effect<Verdict<K>, CrewModuleError>;
  readonly failed?: (
    outcome: Extract<EffectOutcome, { readonly kind: "failed" }>,
    asked: Asked<K>,
  ) => EffectOutcome | undefined;
  /** What an update that drains does with it (`EffectHandler.underUpdate`). */
  readonly underUpdate?: (asked: Asked<K>) => "waits" | "report" | "lets-go" | undefined;
  /** It waits on the crew's other work (`EffectHandler.waitsOn`). */
  readonly waitsOn?: (
    asked: Asked<K>,
    row: EffectRow,
  ) => ReturnType<NonNullable<EffectHandler["waitsOn"]>>;
}

const bridged = <K extends CrewEffectKind, P, V>(
  kind: K,
  handler: EffectHandler,
  translation: Translation<K, P, V>,
): EffectHandler => {
  const told = (outcome: EffectOutcome, asked: Asked<K>, row: EffectRow) => {
    if (outcome.kind === "ok") {
      // The verdict goes on as the outbox's unknown value: relating each verdict of every kind to
      // the outcome's union is more than the checker can represent (TS2590).
      return Effect.map(
        translation.verdict(outcome.value as V, asked, row),
        (value: unknown): EffectOutcome => ({ kind: "ok", value }),
      );
    }
    return Effect.succeed(
      (outcome.kind === "failed" ? translation.failed?.(outcome, asked) : undefined) ?? outcome,
    );
  };
  const asItsOwn = (row: EffectRow, payload: P): EffectRow => ({
    ...row,
    kind: handler.kind,
    payload,
  });
  const adopt = handler.adopt;
  const underUpdate = translation.underUpdate;
  const waitsOn = translation.waitsOn;
  return {
    kind,
    ...(underUpdate === undefined
      ? {}
      : { underUpdate: (row: EffectRow) => underUpdate(row.payload as Asked<K>) }),
    ...(waitsOn === undefined
      ? {}
      : { waitsOn: (row: EffectRow) => waitsOn(row.payload as Asked<K>, row) }),
    ...(adopt === undefined
      ? {}
      : {
          adopt: (row: EffectRow) =>
            Effect.gen(function* () {
              const asked = row.payload as Asked<K>;
              const payload = yield* translation.payload(asked, row);
              if (payload instanceof SettledAtOnce) return Option.none<EffectOutcome>();
              const adopted = yield* adopt(asItsOwn(row, payload));
              if (Option.isNone(adopted)) return adopted;
              return Option.some(yield* told(adopted.value, asked, row));
            }).pipe(Effect.orElseSucceed(() => Option.none<EffectOutcome>())),
        }),
    run: (row) =>
      Effect.gen(function* () {
        const asked = row.payload as Asked<K>;
        const payload = yield* translation.payload(asked, row);
        if (payload instanceof SettledAtOnce) return payload.result;
        const result = yield* handler.run(asItsOwn(row, payload));
        if (result._tag === "Retry") return result;
        return {
          _tag: "Done",
          outcome: yield* told(result.outcome, asked, row),
        } satisfies HandlerResult;
      }).pipe(Effect.catch((error) => Effect.succeed(settleError(error)))),
  };
};

/** What a recovery found gone, in the crew's words: landings, branches, saved work. */
const lossesOf = (value: RecoverValue, crew: string): ReadonlyArray<string> => {
  switch (value._tag) {
    case "lost":
      return [
        ...value.branches.map((handle) => laneBranch({ crew, handle })),
        ...value.wip.map(
          (lane) => `${laneBranch({ crew, handle: lane.handle })} work since ${lane.since}`,
        ),
      ];
    case "landings-lost":
      return value.landings.map((landing) => `landing of ${landing.title}`);
    default:
      return [];
  }
};

/** The copies a recovery brought back whose setup did not pass, each with its command and why. */
const setupsFailedOf = (
  value: RecoverValue,
  specs: ReadonlyArray<{ readonly handle: string; readonly setup: string | null }>,
): ReadonlyArray<{ readonly handle: string; readonly command: string; readonly cause: string }> =>
  value._tag !== "recovered"
    ? []
    : Object.entries(value.setups).flatMap(([handle, setup]) =>
        setup._tag === "passed"
          ? []
          : [
              {
                handle,
                command: specs.find((spec) => spec.handle === handle)?.setup ?? "",
                cause: setupCause(setup),
              },
            ],
      );

/** Every kind the crew asks for, on the crew's git and app handlers; and the one it never asks. */
export const makeCrewEngineEffectHandlers = Effect.gen(function* () {
  const own = new Map((yield* makeCrewEffectHandlers).map((handler) => [handler.kind, handler]));
  const handlerOf = (kind: string): EffectHandler => {
    const handler = own.get(kind);
    if (handler === undefined) throw new Error(`no crew handler for ${kind}`);
    return handler;
  };
  const workspace = yield* CrewWorkspace;
  const store = yield* CrewStore;
  const conversations = yield* Conversations;
  const crewRecord = conversations.owner(crewDomain);
  const reads = yield* CrewReads;
  const shell = yield* CrewShell;
  const context = yield* CrewDeliveryContext;
  const cli = yield* ZeropsCli;
  const repositories = yield* ZeropsRepositorySource;

  /** A copy's figures as the board shows them; none when they cannot be read. */
  const statsOf = (seat: CrewSeat) =>
    Effect.gen(function* () {
      const lane = yield* store.getLane(seat.crew, seat.handle);
      if (Option.isNone(lane)) return undefined;
      const stats = yield* reads.laneStats(lane.value.host, seat);
      return {
        ahead: stats.ahead,
        insertions: stats.insertions,
        deletions: stats.deletions,
        dirty: stats.dirty,
      } satisfies LaneStatsValue;
    }).pipe(Effect.orElseSucceed(() => undefined));

  const withStats = <A extends object>(seat: CrewSeat, value: A) =>
    Effect.map(statsOf(seat), (stats) => (stats === undefined ? value : { ...value, stats }));

  const laneCreate = bridged<"crew.lane.create", LaneCreatePayload, LaneCreateValue>(
    "crew.lane.create",
    handlerOf(HANDLER_KINDS.laneCreate),
    {
      payload: (asked) =>
        Effect.succeed({
          handle: asked.handle,
          host: asked.host,
          ...(asked.setup === null ? {} : { setup: asked.setup }),
          ...environmentOf(asked),
        }),
      verdict: (value, asked) => {
        switch (value._tag) {
          case "created":
            if (value.setup === undefined || value.setup._tag === "passed") {
              return Effect.succeed({ _tag: "ready" });
            }
            const setup = { command: asked.setup ?? "", cause: setupCause(value.setup) };
            return Effect.succeed({
              _tag: "failed",
              detail: `${setup.command}: ${setup.cause}`,
              setup,
            });
          case "no-head":
            return Effect.succeed({
              _tag: "failed",
              detail: `${asked.host}'s tree has no commit yet`,
            });
          case "no-space":
            return Effect.succeed({
              _tag: "failed",
              detail: `no free disk on ${asked.host}: a copy needs ${Math.ceil(value.needKiB / 1024)} MiB, ${Math.floor(value.availableKiB / 1024)} MiB are free`,
            });
          case "mount-unseen":
            return Effect.succeed({
              _tag: "failed",
              detail: `the copy did not appear through ${asked.host}'s mount`,
            });
        }
      },
    },
  );

  const laneReset = bridged<"crew.lane.reset", LaneResetPayload, LaneResetValue>(
    "crew.lane.reset",
    handlerOf(HANDLER_KINDS.laneReset),
    {
      payload: (asked) =>
        Effect.succeed({
          mode: "dispatch",
          handle: asked.handle,
          ...(asked.base == null ? {} : { base: asked.base }),
        }),
      verdict: (value, asked, row): Effect.Effect<Verdict<"crew.lane.reset">> => {
        const dispatched = value as DispatchOutcome;
        switch (dispatched._tag) {
          case "ready":
            return withStats(laneKey(row, asked.handle), {
              _tag: "ready",
              resetTo: dispatched.reset ? dispatched.dispatchCommit : null,
            } as const);
          case "parked":
            return Effect.succeed({
              _tag: dispatched.reason === "rewritten" ? "rewritten" : "moved",
            });
          default:
            return Effect.succeed({ _tag: dispatched._tag });
        }
      },
    },
  );

  const keepAside = bridged<"crew.lane.keep", LaneResetPayload, LaneResetValue>(
    "crew.lane.keep",
    handlerOf(HANDLER_KINDS.laneReset),
    {
      // V1's discard: any open merge aborted first, the attempt kept under the task's key.
      payload: (asked) =>
        Effect.succeed({
          mode: "discard",
          laneAssignments: asked.laneAssignments,
          handle: asked.handle,
          run: asked.run,
          assignment: asked.assignment,
          attempt: asked.attempt,
          abortMerge: true,
          ...(asked.adopt === true ? { adopt: true } : {}),
        }),
      verdict: (value) => {
        const kept = value as KeepOutcome;
        switch (kept._tag) {
          case "kept":
          // A copy that is gone keeps nothing; the task is discarded all the same.
          case "lane-missing":
            return Effect.succeed({ _tag: "kept" });
          case "frozen":
            return Effect.succeed({ _tag: "failed", detail: "its service is redeploying" });
          case "rework":
            return Effect.succeed({ _tag: "failed", detail: kept.reason });
          case "parked":
            return Effect.succeed({
              _tag: "failed",
              detail:
                kept.reason === "rewritten"
                  ? CHANGED_OUTSIDE_WORDS.rewritten
                  : `its work could not be kept because of ${GUARD_WORDS[kept.reason]}: ${kept.paths.join(", ")}`,
            });
        }
      },
    },
  );

  /**
   * A discard is the person's press, answered as V1 answered it: a copy that cannot be reset
   * now (a git lock, a failed command) reads as not kept at once, its task as it was, rather
   * than a reset retried behind the person's back; pressed again, it goes again. Its refusal says
   * so in plain words; the failure's own stays in the effect's record.
   */
  const laneKeep: EffectHandler = {
    ...keepAside,
    run: (row) =>
      Effect.map(keepAside.run(row), (result): HandlerResult =>
        result._tag === "Retry"
          ? {
              _tag: "Done",
              outcome: {
                kind: "ok",
                value: {
                  _tag: "failed",
                  detail: "its copy couldn't be changed just now; try again in a moment",
                  reason: result.reason,
                },
              },
            }
          : result,
      ),
  };

  /**
   * A copy given back: its lane goes, unless it holds work not landed and `discardUnlanded` does
   * not drop it, then its lease, unless zcp holds work there nothing else does. Removal and a copy
   * nothing needs any more (`crew.copy.release`, which never discards) both go this one way.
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
    Effect.gen(function* () {
      const seat = laneKey(row, asked.handle);
      let needsCleanup = Option.isSome(yield* store.getLane(seat.crew, seat.handle));
      if (needsCleanup && (asked.lease || asked.pool)) {
        const mounts = yield* repositories.refresh;
        if (mounts._tag !== "available")
          return { _tag: "Retry", reason: "The writer's mount cannot be read." } as const;
        if (!mounts.repositories.some((repo) => repo.host === asked.host)) {
          if (mounts.limitations?.length)
            return { _tag: "Retry", reason: mounts.limitations.join(" ") } as const;
          yield* store.deleteLane(seat.crew, seat.handle);
          needsCleanup = false;
        }
      }
      if (needsCleanup) {
        const cleaned = yield* workspace.cleanup(seat, {
          discard: asked.discardUnlanded,
        });
        if (cleaned._tag !== "removed") return done({ _tag: "unlanded-commits" });
      }
      const releasing = asked.lease
        ? cli.leaseReleaseCopy({ leaseId: asked.lease.id })
        : asked.pool !== undefined
          ? cli.leaseReleaseHeld({ pool: asked.pool, branch: leaseBranch(seat) })
          : undefined;
      if (releasing !== undefined) {
        const result = yield* releasing;
        if (result.outcome === "ended") return done({ _tag: "lease-ended" });
        if (result.outcome === "failed") return done({ _tag: "lease-kept", reason: result.reason });
        if (result.outcome === "refused") {
          const reason = result.leases
            .map(({ lease, unsaved }) => [lease, ...unsaved.files, ...unsaved.commits].join(" "))
            .join("\n");
          return done({
            _tag: "lease-kept",
            reason: asked.lease ? reason.replaceAll(asked.lease.id, "[lease id]") : reason,
            unsaved: {
              files: result.leases.reduce((sum, { unsaved }) => sum + unsaved.files.length, 0),
              commits: result.leases.reduce((sum, { unsaved }) => sum + unsaved.commits.length, 0),
            },
          });
        }
      }
      return done({ _tag: "removed" });
    }).pipe(Effect.catch((error) => Effect.succeed(settleError(error))));

  /** Removal: the copy goes, unless it holds work not landed and the person kept it. */
  const laneRemove: EffectHandler = {
    kind: "crew.lane.remove",
    run: (row) => giveBack(row, row.payload as Asked<"crew.lane.remove">),
  };

  /** A pool writer's copy nothing needs any more: given back, never discarding its work. */
  const copyRelease: EffectHandler = {
    kind: "crew.copy.release",
    run: (row) =>
      giveBack(row, { ...(row.payload as Asked<"crew.copy.release">), discardUnlanded: false }),
  };

  const checkpoint = bridged<"crew.checkpoint", CheckpointPayload, CheckpointValue>(
    "crew.checkpoint",
    handlerOf(HANDLER_KINDS.checkpoint),
    {
      payload: (asked) =>
        Effect.succeed({
          handle: asked.handle,
          assignment: asked.assignment,
          turn: asked.turn,
          checked: asked.checked,
          explained: engineRefs(asked.refTasks),
        }),
      verdict: (value, asked, row): Effect.Effect<Verdict<"crew.checkpoint">> => {
        if (value._tag === "checked") {
          return value.edits
            ? withStats(laneKey(row, asked.handle), { _tag: "edited-after-check" } as const)
            : withStats(laneKey(row, asked.handle), { _tag: "unchanged" } as const);
        }
        const { commit, changes } = value;
        switch (commit._tag) {
          case "committed":
          case "unchanged":
            return changes.length > 0
              ? Effect.logWarning("Mate crew: a ref changed outside the engine", {
                  refs: changes.map((change) => change.ref),
                }).pipe(
                  Effect.andThen(
                    withStats(laneKey(row, asked.handle), {
                      _tag: "park",
                      detail: CHANGED_OUTSIDE_WORDS.target,
                    } as const),
                  ),
                )
              : withStats(laneKey(row, asked.handle), { _tag: commit._tag, tip: commit.tip });
          case "parked":
            return withStats(laneKey(row, asked.handle), {
              _tag: "park",
              detail:
                commit.reason === "rewritten"
                  ? CHANGED_OUTSIDE_WORDS.rewritten
                  : `its work could not be saved because of ${GUARD_WORDS[commit.reason]}: ${commit.paths.join(", ")}`,
            } as const);
          case "rework":
            return Effect.succeed({ _tag: "rework", paths: commit.paths });
          case "frozen":
          case "lane-missing":
            return Effect.succeed({ _tag: commit._tag });
        }
      },
    },
  );

  const mergeIn = bridged<"crew.mergeIn", MergeInPayload, MergeInValue>(
    "crew.mergeIn",
    handlerOf(HANDLER_KINDS.mergeIn),
    {
      payload: (asked) =>
        Effect.succeed({
          handle: asked.handle,
          ...(asked.base == null ? {} : { base: asked.base }),
        }),
      verdict: (value, asked, row): Effect.Effect<Verdict<"crew.mergeIn">, CrewModuleError> => {
        switch (value._tag) {
          case "merged":
            return withStats(laneKey(row, asked.handle), {
              _tag: "merged",
              head: value.head,
              tip: value.tip,
              onto: value.onto,
              lockfileChanged: value.lockfileChanged,
            } as const);
          case "current":
            // Nothing merged: the copy's tip, as recorded, is the tree its check is for.
            return Effect.flatMap(
              store.requireLane(laneKey(row, asked.handle).crew, asked.handle),
              (lane) =>
                withStats(laneKey(row, asked.handle), {
                  _tag: "current",
                  head: value.head,
                  ...(lane.recordedTip === null ? {} : { tip: lane.recordedTip }),
                } as const),
            );
          case "conflict":
            return Effect.succeed({ _tag: "conflict", head: value.head, paths: value.paths });
          default:
            return Effect.succeed({ _tag: value._tag });
        }
      },
    },
  );

  /** A check, its setup first when the merge changed the lockfile; both on the tree asked for. */
  const check: EffectHandler = (() => {
    const handler = handlerOf(HANDLER_KINDS.check);
    const runOne = (row: EffectRow, payload: CheckPayload) =>
      handler.run({ ...row, kind: handler.kind, payload });
    return {
      kind: "crew.check",
      run: (row) =>
        Effect.gen(function* () {
          const asked = row.payload as Asked<"crew.check">;
          const base = {
            handle: asked.handle,
            host: asked.host,
            ...environmentOf(asked),
            ...(asked.tip === null ? {} : { tip: asked.tip }),
          };
          const settle = (value: Verdict<"crew.check">) => done(value);
          if (asked.setup !== null) {
            const setup = yield* runOne(row, { ...base, kind: "setup", command: asked.setup });
            if (setup._tag === "Retry" || setup.outcome.kind !== "ok") return setup;
            const set = setup.outcome.value as CheckValue;
            if (set._tag === "moved") return settle({ _tag: "moved" });
            if (set._tag === "lane-missing") return settle({ _tag: "lane-missing" });
            if (set.outcome._tag === "lane-missing") return settle({ _tag: "lane-missing" });
            if (set.outcome._tag !== "passed") return settle({ _tag: "setup-failed" });
          }
          const checked = yield* runOne(row, { ...base, kind: "check", command: asked.command });
          if (checked._tag === "Retry" || checked.outcome.kind !== "ok") return checked;
          const value = checked.outcome.value as CheckValue;
          if (value._tag !== "checked") return settle({ _tag: value._tag });
          const outcome = value.outcome;
          switch (outcome._tag) {
            case "passed":
              return settle({ _tag: "passed", tail: outcome.tail });
            case "failed":
            case "timed-out":
              return settle({ _tag: outcome._tag, tail: outcome.tail });
            case "killed":
            case "out-of-heap":
              return settle(outcome);
            case "lane-missing":
              return settle({ _tag: "lane-missing" });
          }
        }),
    };
  })();

  const land = bridged<"crew.land", LandPayload, LandValue>(
    "crew.land",
    handlerOf(HANDLER_KINDS.land),
    {
      payload: (asked) =>
        Effect.succeed({
          handle: asked.handle,
          assignment: asked.assignment,
          title: asked.title,
          ...(asked.checkedTip === null ? {} : { checkedTip: asked.checkedTip }),
          ...(asked.base == null ? {} : { base: asked.base }),
        }),
      verdict: (value, asked, row): Effect.Effect<Verdict<"crew.land">> => {
        switch (value._tag) {
          case "landed":
          case "already-landed":
            return withStats(laneKey(row, asked.handle), {
              _tag: value._tag,
              commit: value.commit,
            } as const);
          case "foreign":
            return Effect.succeed({
              _tag: "park",
              detail: `its copy holds ${value.commits.length === 1 ? "a commit" : `${value.commits.length} commits`} from another branch that would go in with it; nothing landed`,
            });
          case "refused": {
            const { refusal } = value;
            switch (refusal.kind) {
              case "dirty":
                return Effect.succeed({ _tag: "dirty-tree", paths: refusal.paths });
              case "untracked":
                return Effect.succeed({ _tag: "untracked-in-way", paths: refusal.paths });
              case "no-space":
                return Effect.succeed({ _tag: "disk-full" });
              case "unknown":
                return Effect.succeed({ _tag: "park", detail: refusal.detail });
              default:
                return Effect.succeed({ _tag: refusal.kind });
            }
          }
          default:
            return Effect.succeed({ _tag: value._tag });
        }
      },
    },
  );

  const claimRead = bridged<"crew.claim.read", ClaimReadPayload, ClaimReadValue>(
    "crew.claim.read",
    handlerOf(HANDLER_KINDS.claimRead),
    {
      payload: (asked) => Effect.succeed({ host: asked.host }),
      // What dev serves, the dev server a claim stands in for, and where the claimant's copy runs it.
      verdict: (value, asked, row) =>
        Effect.succeed({
          ...value,
          workDir:
            value.devServer === null
              ? laneDirectory(laneKey(row, asked.handle))
              : copyWorkDir(laneKey(row, asked.handle), value.devServer),
        }),
    },
  );

  const appState = (status: AppRunValue): Verdict<"crew.app.run"> =>
    status.state === "failed"
      ? { state: "stopped", failure: status.reason }
      : { state: status.state === "running" ? "running" : "stopped" };

  const appRun = bridged<"crew.app.run", AppRunPayload, AppRunValue>(
    "crew.app.run",
    handlerOf(HANDLER_KINDS.appRun),
    {
      payload: (asked) =>
        Effect.succeed(
          asked.crewPort === null
            ? refusedFor(`@${asked.handle} has no crew port to run its app on`)
            : {
                host: asked.host,
                handle: asked.handle,
                command: asked.command,
                port: asked.crewPort,
                env: asked.env,
              },
        ),
      // Asked to run, a copy that is gone is why nothing started; asked to stop, it is an app stopped.
      verdict: (value) =>
        Effect.succeed(
          value.state === "lane-missing"
            ? { state: "stopped", failure: "its copy of the code is missing" }
            : appState(value),
        ),
    },
  );

  const appStop = bridged<"crew.app.stop", AppStopPayload, AppRunValue>(
    "crew.app.stop",
    handlerOf(HANDLER_KINDS.appStop),
    {
      payload: (asked) =>
        Effect.succeed({ host: asked.host, handle: asked.handle, port: asked.port }),
      verdict: (value) => Effect.succeed(appState(value)),
    },
  );

  const appProbe = bridged<"crew.app.probe", AppStopPayload, AppRunValue>(
    "crew.app.probe",
    handlerOf(HANDLER_KINDS.appProbe),
    {
      payload: (asked) =>
        Effect.succeed({ host: asked.host, handle: asked.handle, port: asked.port }),
      verdict: (value) => Effect.succeed(appState(value)),
    },
  );

  const deployPoll = bridged<"crew.deploy.poll", DeployPollPayload, DeployPollValue>(
    "crew.deploy.poll",
    handlerOf(HANDLER_KINDS.deployPoll),
    {
      // The service by its id where the Mate knows it (a renamed service is still found).
      payload: (asked, row) =>
        Effect.gen(function* () {
          const repository = yield* Effect.option(shell.repository(asked.host));
          const serviceId = Option.getOrUndefined(repository)?.identity?.serviceId;
          const crew = yield* crewRecord.state(row.conversationId);
          return {
            host: asked.host,
            ...(serviceId === undefined ? {} : { serviceId }),
            conversations: mateConversations(crew),
          };
        }).pipe(
          // The crew's own record cannot be read: whether a call is open is not known.
          Effect.catchTags({
            EngineStoreError: () =>
              Effect.succeed(
                new SettledAtOnce({
                  _tag: "Done",
                  outcome: { kind: "ok", value: { phase: "unreadable" } },
                }),
              ),
          }),
        ),
      verdict: (value) =>
        Effect.succeed({
          phase:
            value.state === "running"
              ? "running"
              : value.state === "settled"
                ? "ended"
                : "unreadable",
        }),
    },
  );

  const recover = bridged<"crew.recover", RecoverPayload, RecoverValue>(
    "crew.recover",
    handlerOf(HANDLER_KINDS.recover),
    {
      payload: (asked) =>
        Effect.succeed({
          host: asked.host,
          specs: asked.specs.map((spec) => ({
            handle: spec.handle,
            ...(spec.setup === null ? {} : { setup: spec.setup }),
            ...environmentOf(spec),
          })),
          landings: asked.landings,
        }),
      // Whatever the recovery came to, a copy not on the service now stays missing; what it
      // found gone is named, as V1 named it.
      verdict: (value, asked, row) =>
        Effect.map(
          Effect.filter(asked.handles, (handle) =>
            Effect.map(readLane(shell, asked.host, laneKey(row, handle)), (copy) => !copy.present),
          ),
          (lost) => ({
            lost,
            losses: lossesOf(value, crewIdOfOwner(row.conversationId)),
            setupsFailed: setupsFailedOf(value, asked.specs),
          }),
        ),
    },
  );

  const sweep = bridged<"crew.sweep", SweepPayload, SweepValue>(
    "crew.sweep",
    handlerOf(HANDLER_KINDS.sweep),
    {
      // The host's sweep, every other copy read as checked so it is only read: the crew sweeps
      // one copy at a time, each when nothing else runs on it.
      payload: (asked, row) =>
        Effect.gen(function* () {
          if (sweepHostGone(yield* repositories.refresh, asked.host, row.attempt))
            return new SettledAtOnce({
              _tag: "Done",
              outcome: { kind: "failed", reason: `${asked.host} is not mounted.` },
            });
          const lanes = yield* store.lanesOnHost(asked.host);
          return {
            host: asked.host,
            checked: lanes
              .map((lane) => lane.lane)
              .filter((handle) => handle !== asked.handle || asked.checked),
          };
        }),
      verdict: (value, asked, row): Effect.Effect<Verdict<"crew.sweep">> => {
        const copy = value.lanes.find((lane) => lane.handle === asked.handle);
        if (copy === undefined) return Effect.succeed({ swept: false });
        const found =
          copy._tag === "committed"
            ? ({ _tag: "committed", commit: copy.tip, paths: copy.saved } as const)
            : ({ _tag: copy._tag } as const);
        const verdict = { swept: copy._tag === "committed", copy: found };
        if (copy._tag === "missing") return Effect.succeed(verdict);
        const told = withStats(laneKey(row, asked.handle), verdict);
        return copy._tag === "parked"
          ? Effect.andThen(
              Effect.logInfo("zerops crew: a copy was not swept", {
                handle: asked.handle,
                reason: copy.reason,
              }),
              told,
            )
          : told;
      },
    },
  );

  const deliver = bridged<"crew.deliver", DeliverPayload, DeliverValue>(
    "crew.deliver",
    handlerOf(HANDLER_KINDS.deliver),
    {
      payload: (asked, row) =>
        Effect.gen(function* () {
          const crewCommand = asked.command;
          const told = (command: Command, principal: Principal = asked.principal) => ({
            handle: asked.handle ?? "",
            conversationId: asked.conversationId,
            principal,
            command,
          });
          switch (crewCommand._tag) {
            case "Send": {
              // Pictures and files reach the agent; an attachment of a kind unknown here does not.
              const pictures = (crewCommand.attachments ?? []).filter(
                (attachment): attachment is ChatImageAttachment | ChatFileAttachment =>
                  attachment.type === "image" || attachment.type === "file",
              );
              // The run's Draft it is about, named in the Mate's application as HQ holds it now.
              const about =
                crewCommand.about === undefined
                  ? undefined
                  : yield* context.draftOf(crewCommand.about);
              const update =
                asked.handle === null
                  ? reportAfterUpdate({
                      writtenAt: row.availableAt,
                      landedAt: updateLandedAt(),
                      outlasted: conversations.updateHold?.outlasted(row.effectId) === true,
                    })
                  : null;
              const send = told(
                {
                  _tag: "Send",
                  text: update === null ? crewCommand.text : `${crewCommand.text}\n\n${update}`,
                  ...(pictures.length === 0 ? {} : { attachments: pictures }),
                  ...(crewCommand.card === null ? {} : { card: crewCommand.card }),
                  ...(about === undefined ? {} : { about }),
                },
                crewCommand.principal,
              );
              // Joins the running run (V1's steer). A run that no longer takes it refuses it, and
              // the crew decides what its words do then (`steerRefused`).
              return crewCommand.steer === undefined || pictures.length > 0
                ? send
                : {
                    ...send,
                    command: { _tag: "Steer", runId: crewCommand.steer, text: crewCommand.text },
                  };
            }
            case "Stop":
              return told(
                crewCommand.runId === null
                  ? { _tag: "Stop" }
                  : { _tag: "Stop", runId: crewCommand.runId },
              );
            case "RotateSession":
              return told({
                _tag: "RotateSession",
                reason: crewCommand.reason,
                fresh: crewCommand.fresh,
                seed:
                  crewCommand.seed ??
                  (yield* context.seed({
                    ...crewCommand.packet,
                    crew: crewIdOfOwner(row.conversationId),
                  })),
              });
            case "AssignAgent": {
              const agent = yield* context.agentOf({
                instanceId: crewCommand.instanceId,
                model: crewCommand.model,
                effort: crewCommand.effort,
                profile: crewCommand.profile,
              });
              return agent === undefined
                ? refusedFor(`no signed-in agent runs the login ${crewCommand.instanceId}`)
                : told({ _tag: "AssignAgent", agent });
            }
            case "Archive":
              return told({ _tag: "Archive" });
            case "Hold":
              return told({ _tag: "HoldForCrew", held: crewCommand.held });
            case "Seam":
              return told({
                _tag: "MarkSeam",
                seam: crewCommand.seam,
                words: crewCommand.words ?? context.seamWords(crewCommand.seam),
              });
          }
        }),
      verdict: (value) => Effect.succeed(value),
      failed: (outcome, asked) =>
        asked.command._tag === "Stop" && STOP_DONE.has(outcome.reason)
          ? { kind: "ok", value: {} }
          : undefined,
      underUpdate: (asked) => deliveryUnderUpdate(asked.command, asked.handle),
      waitsOn: (asked, row) =>
        Effect.map(crewRecord.state(row.conversationId), (crew) =>
          deliveryWaitsOnSweep(crew, asked.handle, asked.command),
        ),
    },
  );

  // A pool writer's copy, on the crew's front: its lease, its mount and its service read there.
  const copyAcquire: EffectHandler = {
    kind: "crew.copy.acquire",
    run: (row) => {
      const asked = row.payload as Asked<"crew.copy.acquire">;
      return Effect.map(
        context.acquireCopy({
          crew: crewIdOfOwner(row.conversationId),
          handle: asked.handle,
          pool: asked.pool,
        }),
        (value): HandlerResult => ({ _tag: "Done", outcome: { kind: "ok", value } }),
      );
    },
  };

  const handlers: ReadonlyArray<EffectHandler> = [
    deliver,
    copyAcquire,
    laneCreate,
    laneReset,
    laneKeep,
    laneRemove,
    copyRelease,
    checkpoint,
    mergeIn,
    check,
    land,
    claimRead,
    appRun,
    appStop,
    appProbe,
    deployPoll,
    recover,
    sweep,
    handlerOf(HANDLER_KINDS.hostFreeze),
    handlerOf(HANDLER_KINDS.treeStart),
    handlerOf(HANDLER_KINDS.treeHandBack),
    handlerOf(HANDLER_KINDS.draftCopy),
    handlerOf(HANDLER_KINDS.taskProgress),
  ];
  return handlers;
});
