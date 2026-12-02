/**
 * The server's half of spec-mate.md §2.9 "Updates in the product — one reader, one verb": zcp is
 * the only place that compares an installed mate with the stable manifest (`zcp mate status
 * --json`), and the only one that decides which version runs and when to restart; this service
 * relays its answer through {@link ZeropsCli}, holds the last good result, and exposes it as the
 * descriptor's `update` and `updateRead` fields.
 *
 * Reads it locally (`--local`, from zcp's last read without a network call) at start and on each
 * of zcp's cancels, and again from the release source whenever the screen asks
 * (`zerops.mate.checkUpdate`) or a person's Update ran — never fabricating a value: outside a
 * Zerops project, or when `zcp` is not on PATH (MU-3), the answer has no update. A failed
 * status read is logged and keeps the previous answer, if any.
 */
import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";
import type { ReadState } from "@t3tools/shared/readState";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { ServerConfig } from "../config.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { ZeropsCli } from "./ZeropsCli.ts";
import { zcpSupportsRunVersion, type MateStatusResult } from "./zeropsMateUpdateParse.ts";

type MateUpdateObservation =
  | {
      readonly read: Extract<ReadState, "answered">;
      readonly update: ExecutionEnvironmentUpdate | undefined;
      readonly runVersion: boolean;
    }
  | {
      readonly read: Extract<ReadState, "failed">;
      readonly update: undefined;
      readonly runVersion: false;
    };

export class ZeropsMateUpdate extends Context.Service<
  ZeropsMateUpdate,
  {
    /** The last good `mate status` answer, mapped to the descriptor shape. Absent per MU-3. */
    readonly current: Effect.Effect<ExecutionEnvironmentUpdate | undefined>;
    /** One read of the evidence and its descriptor fields. */
    readonly observation: Effect.Effect<MateUpdateObservation>;
    /** The installed zcp's capability from the same status read. */
    readonly runVersionSupported: Effect.Effect<boolean>;
    /** {@link current} now, then every time it changes: the Mate's link to HQ follows it. */
    readonly changes: Stream.Stream<ExecutionEnvironmentUpdate | undefined>;
    /**
     * `zerops.mate.checkUpdate`'s implementation: runs `zcp mate status` now, updates
     * {@link current}, and returns the new value — the descriptor's `update` field re-read on
     * demand (MU-1: never a version comparison done here or by the client). A failed check keeps
     * the previous held value and returns it unchanged.
     */
    readonly check: Effect.Effect<ExecutionEnvironmentUpdate | undefined>;
    /**
     * Re-reads `zcp mate status --local` into {@link current}: at start, and on zcp's cancel of a
     * drain, which zcp sends after recording or clearing a postponement (§2.9 step 2). A failed
     * read is logged and keeps the held value; outside a Zerops project zcp is never asked (MU-3).
     */
    readonly readLocal: Effect.Effect<void>;
  }
>()("t3/zerops/ZeropsMateUpdate") {}

const toDescriptorUpdate = (status: MateStatusResult): ExecutionEnvironmentUpdate => ({
  installed: status.installed,
  latest: status.latest,
  available: status.updateAvailable,
  checkedAt: status.checkedAt,
  ...(status.updater === undefined ? {} : { automatic: status.updater }),
  ...(status.zcp === undefined ? {} : { zcp: status.zcp }),
  ...(status.restartNeeded === undefined
    ? {}
    : {
        restart: {
          needed: status.restartNeeded,
          ...(status.why === undefined ? {} : { why: status.why }),
        },
      }),
});

/** Whether two `mate status` answers say the same, whenever each was run. */
const sameAnswer = (held: MateStatusResult, next: MateStatusResult): boolean => {
  const { checkedAt: _held, ...heldSays } = held;
  const { checkedAt: _next, ...nextSays } = next;
  return Equal.equals(heldSays, nextSays);
};

export interface ZeropsMateUpdateOptions {
  readonly cli: Pick<ZeropsCli["Service"], "mateStatus">;
  readonly isZeropsEnvironment: boolean;
}

const answered = (status: MateStatusResult | undefined) => ({
  read: "answered" as const,
  status,
  update: status === undefined ? undefined : toDescriptorUpdate(status),
  runVersion: zcpSupportsRunVersion(status),
});

const noTooling = answered(undefined);
const failed = { read: "failed", status: undefined, update: undefined, runVersion: false } as const;

export const make = (options: ZeropsMateUpdateOptions) =>
  Effect.gen(function* () {
    const readStatus = (local: boolean) => {
      if (!options.isZeropsEnvironment) return Effect.succeed(noTooling);
      return Effect.suspend(() =>
        local ? options.cli.mateStatus({ local: true }) : options.cli.mateStatus(),
      ).pipe(
        Effect.map(answered),
        Effect.catchTags({
          ZeropsCliNotFound: () => Effect.succeed(noTooling),
          ZeropsCliFailed: () =>
            Effect.logWarning("zerops mate update: status read failed", { local }).pipe(
              Effect.as(failed),
            ),
        }),
      );
    };
    const state = yield* SubscriptionRef.make(yield* readStatus(true));
    const observation = SubscriptionRef.get(state);
    const refresh = (local: boolean) =>
      Effect.flatMap(readStatus(local), (next) =>
        SubscriptionRef.modify(state, (held) => {
          if (next.read === "failed") return [held.update, held];
          // zcp stamps every answer with the moment it ran. Keep the stamp when its facts agree.
          if (
            held.status !== undefined &&
            next.status !== undefined &&
            sameAnswer(held.status, next.status)
          )
            return [held.update, held];
          return [next.update, next];
        }),
      );

    return {
      observation,
      current: Effect.map(observation, ({ update }) => update),
      runVersionSupported: Effect.map(observation, ({ runVersion }) => runVersion),
      changes: SubscriptionRef.changes(state).pipe(
        Stream.map(({ update }) => update),
        Stream.changes,
      ),
      check: refresh(false),
      readLocal: Effect.asVoid(refresh(true)),
    } satisfies ZeropsMateUpdate["Service"];
  });

export const layer = Layer.effect(
  ZeropsMateUpdate,
  Effect.gen(function* () {
    const cli = yield* ZeropsCli;
    const config = yield* ServerConfig;
    return yield* make({ cli, isZeropsEnvironment: isZeropsEnvironment(config) });
  }),
);
