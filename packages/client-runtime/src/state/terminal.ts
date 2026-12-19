import {
  type TerminalAttachStreamEvent,
  TerminalSessionLookupError,
  type TerminalSummary,
  WS_METHODS,
} from "@t3tools/contracts";
import { failureWords } from "@t3tools/shared/failureWords";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Atom } from "effect/reactivity";

import {
  createAtomCommandScheduler,
  createEnvironmentCommand,
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
  createEnvironmentSubscriptionAtomFamily,
} from "./runtime.ts";
import type { EnvironmentRegistry } from "../connection/registry.ts";
import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import { request, subscribe, type EnvironmentRpcInput } from "../rpc/client.ts";
import {
  applyTerminalAttachStreamEvent,
  applyTerminalMetadataStreamEvent,
  nextTerminalAttachSeedState,
  type TerminalWake,
  wakesAttachment,
} from "./terminalSession.ts";

type TerminalAttachInput = EnvironmentRpcInput<typeof WS_METHODS.terminalAttach>;
type TerminalWriteInput = EnvironmentRpcInput<typeof WS_METHODS.terminalWrite>;

const terminalKey = (
  environmentId: string,
  input: { readonly threadId: string; readonly terminalId: string },
) => JSON.stringify([environmentId, input.threadId, input.terminalId]);

/** The attachments of each terminal, by `terminalKey`. */
const reattachListeners = new Map<string, Set<(wake: TerminalWake) => void>>();

const reattachRequests = (key: string): Stream.Stream<TerminalWake> =>
  Stream.callback<TerminalWake>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const listener = (wake: TerminalWake) => {
          Queue.offerUnsafe(queue, wake);
        };
        const listeners = reattachListeners.get(key) ?? new Set();
        listeners.add(listener);
        reattachListeners.set(key, listeners);
        return { listeners, listener };
      }),
      ({ listeners, listener }) =>
        Effect.sync(() => {
          listeners.delete(listener);
          if (listeners.size === 0 && reattachListeners.get(key) === listeners) {
            reattachListeners.delete(key);
          }
        }),
    ),
  );

const wakeAttachments = (environmentId: string, input: TerminalWriteInput, wake: TerminalWake) =>
  Effect.sync(() => {
    for (const listener of reattachListeners.get(terminalKey(environmentId, input)) ?? []) {
      listener(wake);
    }
  });

const isTerminalShellGone = Schema.is(TerminalSessionLookupError);

// An attach without a launch folder (a sign-in terminal) cannot open the shell again.
const refusalWords = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);
  return isTerminalShellGone(error)
    ? "This terminal is no longer running."
    : failureWords(error, "The terminal could not attach.");
};

const isOpenerLeft = (event: TerminalAttachStreamEvent) =>
  event.type === "closed" && event.reason === "openerLeft";

/**
 * A terminal's buffer across its Mate's link. Each new session of the link attaches again, and an
 * attach opens the shell anew in its launch folder, with the scrollback the Mate kept, when the
 * Mate no longer holds it. A shell closed because its opener's connection ended is lost, never
 * closed here: the attachment attaches again at once and the terminal stays. An attach the Mate
 * refuses shows why, as the terminal's error, and one the Mate ends (it stops for an update) shows
 * nothing; either waits for the link's next session or a wake (`wakesAttachment`).
 */
export const terminalAttachStates = (input: TerminalAttachInput) =>
  Stream.suspend(() =>
    Stream.unwrap(
      Effect.gen(function* () {
        const supervisor = yield* EnvironmentSupervisor;
        const refusals = yield* Queue.unbounded<TerminalAttachStreamEvent>();
        const lost = yield* Queue.unbounded<TerminalWake>();
        // A wake asked of an attach that has not answered is not asked again, so a burst of keys
        // asks once; the attach's next answer lets the next ask through. The first attach is
        // already on its way.
        let asked = true;
        let live = false;
        const answered = (isLive: boolean) =>
          Effect.sync(() => {
            asked = false;
            live = isLive;
          });
        const asks = Stream.merge(
          reattachRequests(terminalKey(supervisor.target.environmentId, input)),
          Stream.fromQueue(lost),
        ).pipe(
          Stream.filter((wake) => wakesAttachment({ asked, live }, wake)),
          Stream.tap(() =>
            Effect.sync(() => {
              asked = true;
            }),
          ),
        );
        return subscribe(WS_METHODS.terminalAttach, input, {
          onExpectedFailure: (cause) =>
            Effect.andThen(
              answered(false),
              Queue.offer(refusals, {
                type: "error",
                threadId: input.threadId,
                terminalId: input.terminalId,
                message: refusalWords(cause),
              }),
            ),
          // The Mate stopped (an update, a restart) and ended the attach: it shows nothing.
          onInterrupted: answered(false),
          resubscribe: asks,
        }).pipe(
          Stream.tap((event) => (isOpenerLeft(event) ? Queue.offer(lost, "gone") : answered(true))),
          Stream.filter((event) => !isOpenerLeft(event)),
          Stream.merge(Stream.fromQueue(refusals)),
        );
      }),
    ).pipe(Stream.scan(nextTerminalAttachSeedState, applyTerminalAttachStreamEvent)),
  );

/**
 * Types into a terminal. A write the Mate answers with no such terminal wakes that terminal's
 * attachments, which open its shell again (`terminalAttachStates`), and ends interrupted: the key
 * went to a shell that is being replaced, and the new shell says so, not each key. A write that
 * reaches the shell wakes an attachment that is not live.
 */
export const writeTerminal = (environmentId: string, input: TerminalWriteInput) =>
  request(WS_METHODS.terminalWrite, input).pipe(
    Effect.tap(() => wakeAttachments(environmentId, input, "wrote")),
    Effect.catchIf(isTerminalShellGone, () =>
      Effect.andThen(wakeAttachments(environmentId, input, "gone"), Effect.interrupt),
    ),
  );

export function createTerminalEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const lifecycleScheduler = createAtomCommandScheduler();
  const resizeScheduler = createAtomCommandScheduler();
  const terminalThreadKey = ({
    environmentId,
    input,
  }: {
    readonly environmentId: string;
    readonly input: { readonly threadId: string; readonly terminalId?: string | undefined };
  }) => JSON.stringify([environmentId, input.threadId]);
  const terminalSessionKey = ({
    environmentId,
    input,
  }: {
    readonly environmentId: string;
    readonly input: { readonly threadId: string; readonly terminalId?: string | undefined };
  }) => JSON.stringify([environmentId, input.threadId, input.terminalId ?? null]);
  const lifecycleConcurrency = { mode: "serial" as const, key: terminalThreadKey };
  return {
    attach: createEnvironmentSubscriptionAtomFamily(runtime, {
      label: "environment-data:terminal:attach",
      subscribe: terminalAttachStates,
    }),
    events: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:terminal:events",
      tag: WS_METHODS.subscribeTerminalEvents,
    }),
    metadata: createEnvironmentSubscriptionAtomFamily(runtime, {
      label: "environment-data:terminal:metadata",
      subscribe: (_input: null) =>
        subscribe(WS_METHODS.subscribeTerminalMetadata, {}).pipe(
          Stream.scan((): ReadonlyArray<TerminalSummary> => [], applyTerminalMetadataStreamEvent),
        ),
    }),
    open: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:terminal:open",
      tag: WS_METHODS.terminalOpen,
      scheduler: lifecycleScheduler,
      concurrency: lifecycleConcurrency,
    }),
    write: createEnvironmentCommand(runtime, {
      label: "environment-data:terminal:write",
      execute: (input: TerminalWriteInput, _registry, environmentId) =>
        writeTerminal(environmentId, input),
    }),
    resize: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:terminal:resize",
      tag: WS_METHODS.terminalResize,
      scheduler: resizeScheduler,
      concurrency: { mode: "latest", key: terminalSessionKey },
    }),
    clear: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:terminal:clear",
      tag: WS_METHODS.terminalClear,
      scheduler: lifecycleScheduler,
      concurrency: lifecycleConcurrency,
    }),
    restart: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:terminal:restart",
      tag: WS_METHODS.terminalRestart,
      scheduler: lifecycleScheduler,
      concurrency: lifecycleConcurrency,
    }),
    close: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:terminal:close",
      tag: WS_METHODS.terminalClose,
      scheduler: lifecycleScheduler,
      concurrency: lifecycleConcurrency,
    }),
  };
}

export * from "./terminalSession.ts";
