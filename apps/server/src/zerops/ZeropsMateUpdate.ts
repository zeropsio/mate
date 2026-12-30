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
 * local status read is logged and keeps the previous answer, if any. An on-demand check reports
 * release source or command failures to its caller while the descriptor keeps its last answer.
 */
import {
  ZeropsMateUpdateError,
  type ExecutionEnvironmentUpdate,
  type ZeropsMateUpdateInput,
} from "@t3tools/contracts";
import type { ReadState } from "@t3tools/shared/readState";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { ServerConfig } from "../config.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { ZeropsCli, ZeropsCliFailed, type ZeropsCliError } from "./ZeropsCli.ts";
import {
  LoaderStateReader,
  type LoaderInboxRequest,
  type LoaderRequestNotWritten,
  type LoaderStateRead,
} from "./loaderState.ts";
import { loaderMateStatus } from "./loaderUpdateView.ts";
import {
  zcpChangesProtocol,
  zcpPreviewsProtocol,
  type MateStatusResult,
  type MateUpdateResult,
} from "./zeropsMateUpdateParse.ts";

/** A person's Update under the loader: its request is in the loader's inbox (C4). */
export interface MateUpdateAccepted {
  readonly request: string;
  readonly accepted: true;
}

type MateUpdateObservation =
  | {
      readonly read: Extract<ReadState, "answered">;
      readonly update: ExecutionEnvironmentUpdate | undefined;
      /** The previews protocol the installed zcp's capabilities allow; none without `previews`. */
      readonly previews: number | undefined;
      /** The changes protocol the installed zcp's capabilities allow; none without it. */
      readonly changesProtocol: number | undefined;
    }
  | {
      readonly read: Extract<ReadState, "failed">;
      readonly update: undefined;
      readonly previews: undefined;
      readonly changesProtocol: undefined;
    };

export class ZeropsMateUpdate extends Context.Service<
  ZeropsMateUpdate,
  {
    /** The last good `mate status` answer, mapped to the descriptor shape. Absent per MU-3. */
    readonly current: Effect.Effect<ExecutionEnvironmentUpdate | undefined>;
    /** One read of the evidence and its descriptor fields. */
    readonly observation: Effect.Effect<MateUpdateObservation>;
    /** {@link current} now, then every time it changes: the Mate's link to HQ follows it. */
    readonly changes: Stream.Stream<ExecutionEnvironmentUpdate | undefined>;
    /**
     * `zerops.mate.checkUpdate`'s implementation: runs `zcp mate status` now, updates
     * {@link current}, and returns the new value — the descriptor's `update` field re-read on
     * demand (MU-1: never a version comparison done here or by the client). A failed check
     * reports the failure and keeps the previous held value in the descriptor.
     */
    readonly check: Effect.Effect<ExecutionEnvironmentUpdate | undefined, ZeropsMateUpdateError>;
    /**
     * Re-reads `zcp mate status --local` into {@link current}: at start, and on zcp's cancel of a
     * drain, which zcp sends after recording or clearing a postponement (§2.9 step 2). A failed
     * read is logged and keeps the held value; outside a Zerops project zcp is never asked (MU-3).
     */
    readonly readLocal: Effect.Effect<void>;
    /**
     * `zerops.mate.update`'s verb (§2.9 MU-2): runs `zcp mate update`, which decides what
     * updating and restarting mean for this container, then re-reads {@link check} once it
     * updated. A failed update (a non-zero exit with zcp's answer, or a request that the loader's
     * inbox did not take) is a normal answer; zcp absent, not answering or past its time fails
     * with {@link ZeropsMateUpdateError}.
     */
    readonly update: (
      input: ZeropsMateUpdateInput,
    ) => Effect.Effect<MateUpdateResult | MateUpdateAccepted, ZeropsMateUpdateError>;
  }
>()("t3/zerops/ZeropsMateUpdate") {}

const toDescriptorUpdate = (status: MateStatusResult): ExecutionEnvironmentUpdate => ({
  installed: status.installed,
  latest: status.latest,
  available: status.updateAvailable,
  checkedAt: status.checkedAt,
  ...(status.zcp === undefined ? {} : { zcp: status.zcp }),
  ...(status.loader === undefined ? {} : { loader: status.loader }),
});

/** Whether two `mate status` answers say the same, whenever each was run. */
const sameAnswer = (held: MateStatusResult, next: MateStatusResult): boolean => {
  const { checkedAt: _held, ...heldSays } = held;
  const { checkedAt: _next, ...nextSays } = next;
  return Equal.equals(heldSays, nextSays);
};

export interface ZeropsMateUpdateOptions {
  readonly cli: Pick<ZeropsCli["Service"], "mateStatus" | "mateUpdate">;
  readonly isZeropsEnvironment: boolean;
  /**
   * The release loader's `state.json` (C2): while it reads, the update line comes from it instead
   * of `zcp mate status`, and a person's Update becomes a loader request.
   */
  readonly loader?: {
    readonly current: Effect.Effect<LoaderStateRead>;
    readonly changes: Stream.Stream<LoaderStateRead>;
    /** A request id for a caller that gave none (an older client). */
    readonly newRequestId: Effect.Effect<string>;
    /** Writes the request into the loader's inbox (`LoaderStateReader.request`). */
    readonly request: (request: LoaderInboxRequest) => Effect.Effect<void, LoaderRequestNotWritten>;
  };
}

/** Every component a person's Update asks for when the caller names none. */
const ALL_TARGETS = ["mate", "zcp"] as const;

const answered = (status: MateStatusResult | undefined) => ({
  read: "answered" as const,
  status,
  update: status === undefined ? undefined : toDescriptorUpdate(status),
  previews: zcpPreviewsProtocol(status),
  changesProtocol: zcpChangesProtocol(status),
});

const noTooling = answered(undefined);
const failed = {
  read: "failed",
  status: undefined,
  update: undefined,
  previews: undefined,
  changesProtocol: undefined,
} as const;

export const make = (options: ZeropsMateUpdateOptions) =>
  Effect.gen(function* () {
    const readStatus = (
      local: boolean,
    ): Effect.Effect<MateStatusResult | undefined, ZeropsCliError> => {
      if (!options.isZeropsEnvironment) return Effect.undefined;
      const zcp = Effect.suspend(() =>
        local ? options.cli.mateStatus({ local: true }) : options.cli.mateStatus(),
      );
      if (options.loader === undefined) return zcp;
      return Effect.flatMap(options.loader.current, (read) => {
        switch (read.kind) {
          case "absent":
            return zcp;
          case "read":
            return Effect.succeed(loaderMateStatus(read.state));
          case "failed":
            // Unreadable is an error to the reader, never "nothing committed" (C2).
            return Effect.fail(new ZeropsCliFailed({ command: "state.json", reason: read.why }));
        }
      });
    };
    const localStatus = readStatus(true).pipe(
      Effect.map(answered),
      Effect.catchTags({
        ZeropsCliNotFound: () => Effect.succeed(noTooling),
        ZeropsCliFailed: () =>
          Effect.logWarning("zerops mate update: local status read failed").pipe(Effect.as(failed)),
      }),
    );
    const state = yield* SubscriptionRef.make(yield* localStatus);
    const observation = SubscriptionRef.get(state);
    const hold = (next: typeof failed | ReturnType<typeof answered>) =>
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
      });
    const check = readStatus(false).pipe(
      Effect.catchTags({
        ZeropsCliNotFound: () =>
          new ZeropsMateUpdateError({
            reason: "zcp-not-found",
            message: "zcp is not available in this environment.",
          }),
        ZeropsCliFailed: () =>
          new ZeropsMateUpdateError({
            reason: "zcp-failed",
            message: "zcp couldn't check for updates.",
          }),
      }),
      // Under the loader its offer governs: a release GitHub gave stands beside HQ's error (the
      // loader's fallback discovery), and an Update may take it.
      Effect.flatMap((status) =>
        status?.error === undefined || (status.loader !== undefined && status.updateAvailable)
          ? hold(answered(status))
          : new ZeropsMateUpdateError({
              reason: "zcp-failed",
              message: "The release source didn't answer.",
            }),
      ),
    );

    const loader = options.loader;
    const crossed =
      loader === undefined
        ? Effect.succeed(false)
        : Effect.map(loader.current, (read) => read.kind !== "absent");
    const zcpUpdate = options.cli.mateUpdate().pipe(
      Effect.catchTags({
        ZeropsCliNotFound: () =>
          new ZeropsMateUpdateError({
            reason: "zcp-not-found",
            message: "zcp is not available in this environment.",
          }),
        ZeropsCliTimedOut: (error) =>
          new ZeropsMateUpdateError({ reason: "timed-out", message: error.message }),
        ZeropsCliFailed: (error) =>
          new ZeropsMateUpdateError({ reason: "zcp-failed", message: error.message }),
      }),
      Effect.tap((result) =>
        result.action === "updated"
          ? check.pipe(
              Effect.catchTags({
                ZeropsMateUpdateError: () =>
                  Effect.logWarning("zerops mate update: status refresh failed after update"),
              }),
            )
          : Effect.void,
      ),
    );
    // Under the loader the answer is the request's acceptance; its receipt reaches the page
    // through the update line, which follows state.json.
    // No zcp stands between: repairing a bad zcp never depends on that zcp (D11).
    const loaderUpdate = (input: ZeropsMateUpdateInput, to: NonNullable<typeof loader>) =>
      Effect.gen(function* () {
        const request = input.request ?? (yield* to.newRequestId);
        const targets = Object.fromEntries(
          (input.targets ?? ALL_TARGETS).map((component) => [component, ""] as const),
        );
        yield* to.request({ id: request, kind: "update", targets });
        return { request, accepted: true } as const;
      }).pipe(
        // Nothing started: an answer with its error, since a failed call reads as a lost answer.
        Effect.catchTags({
          LoaderRequestNotWritten: (error) =>
            Effect.logWarning("zerops mate update: the loader's request was not written", {
              cause: error.cause,
            }).pipe(
              Effect.as({
                action: "none" as const,
                restarted: false,
                error: error.diskFull
                  ? "This Mate's disk is full, so the update couldn't start. Free some space and try again."
                  : "The update couldn't start on this Mate. Try again.",
              }),
            ),
        }),
      );
    const update = (input: ZeropsMateUpdateInput) =>
      Effect.flatMap(
        crossed,
        (yes): Effect.Effect<MateUpdateResult | MateUpdateAccepted, ZeropsMateUpdateError> =>
          yes && loader !== undefined ? loaderUpdate(input, loader) : zcpUpdate,
      );
    const readLocal = localStatus.pipe(Effect.flatMap(hold), Effect.asVoid);
    // Every write of state.json re-reads the line: a receipt or a commit shows without a poll.
    if (options.loader !== undefined)
      yield* Effect.forkScoped(
        options.loader.changes.pipe(
          Stream.drop(1),
          Stream.runForEach(() => readLocal),
        ),
      );

    return {
      observation,
      current: Effect.map(observation, ({ update }) => update),
      changes: SubscriptionRef.changes(state).pipe(
        Stream.map(({ update }) => update),
        Stream.changes,
      ),
      check,
      readLocal,
      update,
    } satisfies ZeropsMateUpdate["Service"];
  });

export const layer = Layer.effect(
  ZeropsMateUpdate,
  Effect.gen(function* () {
    const cli = yield* ZeropsCli;
    const config = yield* ServerConfig;
    const reader = yield* LoaderStateReader;
    const secureRandom = yield* SecureRandom.SecureRandom;
    return yield* make({
      cli,
      isZeropsEnvironment: isZeropsEnvironment(config),
      loader: { ...reader, newRequestId: secureRandom.uuidV4().pipe(Effect.orDie) },
    });
  }),
);
