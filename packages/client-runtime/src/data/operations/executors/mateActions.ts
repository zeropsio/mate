import { mateAction } from "../mateActions.ts";
import { readsOfState } from "../../store.ts";
import { mateSetupOwner } from "../../families/mateSetup.ts";
import { workspaceFailure } from "../../adapters/mateWorkspace.ts";
/**
 * The single Mate command I/O boundary. A lost answer stays uncertain and is never re-sent, but for
 * a crew press its Mate takes once under the name it goes by (`crewPressIds`).
 */
import {
  WS_METHODS,
  crewPressKept,
  CrewCommandError,
  ZeropsAgentLoginError,
  TerminalError,
  OrchestrationDispatchCommandError,
  type CrewCommandInput,
  type EnvironmentId,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { EnvironmentRpcInput } from "../../../rpc/client.ts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { EnvironmentRegistry } from "../../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../../connection/supervisor.ts";
import { EnvironmentRpcUnavailableError, request } from "../../../rpc/client.ts";
import { RESEND_AFTER_MS, RESEND_WITHIN_MS } from "../coordinator.ts";
import { neverLeft } from "../../../rpc/link.ts";
import {
  MATE_ACTIONS,
  MATE_ACTION_WAIT,
  type MateAction,
  type MateActionInput,
  type MateActionResult,
} from "../mateActions.ts";
import { Atom } from "effect/reactivity";
import * as Clock from "effect/Clock";
import { mateActionRequestId, mateActionRequestScope } from "../../families/mateActionRequest.ts";
import { streamOf } from "../../reducer.ts";
import type { AccountStore } from "../../store.ts";
import { failureWords } from "@t3tools/shared/failureWords";
export class MateActionUnavailable extends Schema.TaggedError<MateActionUnavailable>()(
  "MateActionUnavailable",
  { message: Schema.String },
) {}
const isCrewCommandError = Schema.is(CrewCommandError);
const isLoginError = Schema.is(ZeropsAgentLoginError);
const isTerminalError = Schema.is(TerminalError);
/** The Mate's own answer that a command could not go through (a stand-up's hand-over ended). */
const isDispatchError = Schema.is(OrchestrationDispatchCommandError);
/** Values named here identify the action without retaining credentials or editor text. */
const mateActionTarget = (input: unknown): Readonly<Record<string, string>> => {
  const result: Record<string, string> = {};
  if (typeof input !== "object" || input === null) return result;
  for (const name of ["agentId", "loginId", "threadId", "terminalId", "id", "_tag"]) {
    if (name in input && typeof (input as Record<string, unknown>)[name] === "string")
      result[name] = (input as Record<string, string>)[name]!;
  }
  return result;
};
/** The Mate said it did not do this: its own refusal, never a lost answer. */
const isRefusal = (error: unknown): boolean =>
  isCrewCommandError(error) ||
  isLoginError(error) ||
  isTerminalError(error) ||
  isDispatchError(error);
/** Whether what a send reached may have been done, with nobody saying so. */
const answerLost = (cause: Cause.Cause<unknown>): boolean => {
  const error = Option.getOrUndefined(Cause.findErrorOption(cause));
  return (
    !neverLeft(error) &&
    !isRefusal(error) &&
    workspaceFailure(Cause.squash(cause)).outcome !== "definitive-refusal"
  );
};
export function makeMateActions(options: {
  readonly makeId: () => string;
  readonly store: AccountStore;
  readonly registry: EnvironmentRegistry["Service"];
  readonly setup?: ReturnType<typeof import("../../adapters/mateSetup.ts").makeMateSetupDemand>;
  /** After an action answered: what it changed is read again, by the action's input. */
  readonly revalidate: <A extends MateAction>(
    action: A | "agentAuthCheck",
    environmentId: string,
    input?: MateActionInput<A>,
  ) => void;
}) {
  let closed = false;
  const observing = new Map<string, () => void>();
  const unlisten = options.store.subscribe(() => {
    if (closed) return;
    const read = readsOfState(options.store.state());
    for (const [requestId, release] of [...observing]) {
      const record = options.store.state().operations.get(requestId);
      if (record?.intent.kind !== "mate-action" || record.receipt === null) continue;
      const settled = mateAction.settledBy?.(read, record.intent, record.receipt);
      if (settled == null || settled.kind === "unresolved") continue;
      observing.delete(requestId);
      options.store.dispatch({
        kind: "operation-receipt",
        receipt: {
          ...record.receipt,
          outcome:
            settled.kind === "succeeded"
              ? { kind: "succeeded", evidence: "The Mate's setup reported completion." }
              : { kind: "failed", evidence: settled.reason },
        },
      });
      release();
    }
  });
  /**
   * A crew press under its own name. While its answer is lost it leaves again under that name until
   * the crew answers or the time a person waits is over, each time only to a Mate that takes it
   * once; a send that found the Mate away says nothing of the first one.
   */
  const crewPress = (environmentId: EnvironmentId, input: CrewCommandInput, requestId: string) =>
    Effect.gen(function* () {
      const { pressId = requestId, ...press } = input;
      let named = false;
      const send = (again: boolean) =>
        options.registry.run(
          environmentId,
          Effect.gen(function* () {
            const supervisor = yield* EnvironmentSupervisor;
            const peer = Option.getOrUndefined(yield* SubscriptionRef.get(supervisor.prepared));
            if (again && peer === undefined)
              return yield* new EnvironmentRpcUnavailableError({
                environmentId,
                message: "This Mate is not connected yet.",
              });
            named = peer?.crewPressIds === true && crewPressKept(input);
            // Another Mate's build answers here now: it would take the press a second time.
            if (again && !named) return null;
            return yield* request(
              WS_METHODS.zeropsCrewCommand,
              (named ? { ...press, pressId } : press) as CrewCommandInput,
            );
          }),
        );
      const first = yield* Effect.exit(send(false));
      if (
        !named ||
        Exit.isSuccess(first) ||
        !answerLost(first.cause) ||
        // Turned away at the Mate's door (an update waits, no right to it): the crew never heard it.
        workspaceFailure(Cause.squash(first.cause)).outcome === "authoritative-denial"
      )
        return yield* first;
      const lostAt = yield* Clock.currentTimeMillis;
      const late = Effect.map(Clock.currentTimeMillis, (now) => now - lostAt > RESEND_WITHIN_MS);
      for (const wait of RESEND_AFTER_MS) {
        yield* Effect.sleep(wait);
        // A laptop that slept wakes here hours later: the press is the person's to repeat by then.
        if (closed || (yield* late)) break;
        const again = yield* Effect.exit(send(true));
        if (Exit.isSuccess(again)) {
          if (again.value === null) break;
          return again.value;
        }
        const error = Option.getOrUndefined(Cause.findErrorOption(again.cause));
        if (!neverLeft(error) && !answerLost(again.cause)) return yield* again;
      }
      return yield* first;
    });
  const execute = <A extends MateAction>(
    action: A,
    environmentId: EnvironmentId,
    input: MateActionInput<A>,
    setupContext?: { readonly orgId: string; readonly origin: string },
  ) =>
    Effect.gen(function* () {
      if (closed)
        return yield* Effect.fail(
          new MateActionUnavailable({ message: "This account has closed." }),
        );
      const requestId = options.makeId();
      const setupOwner =
        setupContext === undefined
          ? undefined
          : mateSetupOwner(setupContext.orgId, setupContext.origin);
      const revision =
        setupOwner === undefined
          ? undefined
          : options.store.state().facts.get(`mateSetup:${setupOwner}`)?.revision;
      const target = {
        ...mateActionTarget(input),
        ...(setupOwner === undefined
          ? {}
          : {
              setupOwner,
              setupRevision: String(revision?.kind === "mate-link" ? revision.sequence : 0),
            }),
      };
      const intent = { environmentId, action, target };
      const scope = mateActionRequestScope(environmentId);
      const now = yield* Clock.currentTimeMillis;
      Atom.batch(() => {
        options.store.dispatch({
          kind: "operation-recorded",
          requestId,
          intent: { kind: "mate-action", ...intent },
        });
        const ordinal = options.store.state().operations.size;
        for (const event of [
          { kind: "demand", demanded: true },
          { kind: "attempt" },
          { kind: "handshake" },
        ] as const)
          options.store.dispatch({ kind: "stream", key: scope, now, event });
        const generation = streamOf(options.store.state(), scope).generation;
        const id = mateActionRequestId(intent);
        options.store.dispatch({
          kind: "rows",
          scope,
          generation,
          method: "read",
          via: "mate-direct",
          rows: [
            {
              family: "mateActionRequest",
              id,
              value: { ...intent, requestId, ordinal },
              revision: { kind: "mate-link", sequence: ordinal },
            },
          ],
        });
        options.store.dispatch({
          kind: "stream",
          key: scope,
          now,
          event: { kind: "baseline-committed" },
        });
      });
      const once = options.registry.run(environmentId, request(MATE_ACTIONS[action], input));
      const pressed = Effect.map(
        crewPress(environmentId, input as CrewCommandInput, requestId),
        (result) => result as MateActionResult<A>,
      );
      const asked: Effect.Effect<
        MateActionResult<A>,
        Effect.Error<typeof once> | Effect.Error<typeof pressed>
      > = action === "crewCommand" ? pressed : once;
      const wait = MATE_ACTION_WAIT[action];
      const answer = yield* Effect.exit(
        wait === undefined ? asked : asked.pipe(Effect.timeout(wait)),
      );
      if (closed)
        return yield* Effect.fail(
          new MateActionUnavailable({ message: "This account has closed." }),
        );
      if (Exit.isFailure(answer)) {
        const sourceError = Cause.findErrorOption(answer.cause);
        if (Option.isSome(sourceError) && neverLeft(sourceError.value)) {
          options.store.dispatch({
            kind: "operation-unsent",
            requestId,
            reason: sourceError.value.message,
          });
          return yield* Effect.failCause(answer.cause);
        }
        const fault =
          Option.isSome(sourceError) && isRefusal(sourceError.value)
            ? {
                outcome: "definitive-refusal" as const,
                message: failureWords(sourceError.value, String(sourceError.value)),
              }
            : workspaceFailure(Cause.squash(answer.cause));
        if (fault.outcome !== "definitive-refusal") {
          options.store.dispatch({ kind: "operation-uncertain", requestId, reason: fault.message });
          options.store.dispatch({
            kind: "operation-exhausted",
            requestId,
            unobservable: {
              nextActor: "person",
              nextAction: "Check the Mate before trying this action again.",
              reason: "The Mate never said what became of it.",
            },
          });
        } else
          options.store.dispatch({
            kind: "operation-receipt",
            receipt: {
              requestId,
              operationId: requestId,
              executor: "mate",
              affected: [],
              handles: [],
              acceptance: { kind: "refused", reason: fault.message },
              outcome: { kind: "pending" },
            },
          });
        return yield* Cause.hasInterruptsOnly(answer.cause)
          ? Effect.fail(
              new Cause.TimeoutError("The connection to the Mate was lost before it answered."),
            )
          : Effect.failCause(answer.cause);
      }
      const value = answer.value;
      const handles =
        typeof value === "object" &&
        value !== null &&
        "terminalId" in value &&
        typeof value.terminalId === "string"
          ? [value.terminalId]
          : [];
      options.store.dispatch({
        kind: "operation-receipt",
        receipt: {
          requestId,
          operationId: requestId,
          executor: "mate",
          affected: [],
          handles,
          acceptance: {
            kind: "accepted",
            result: { value: value as MateActionResult<MateAction> },
          },
          outcome:
            action === "standUpRetry" && setupContext !== undefined && value === true
              ? { kind: "pending" }
              : { kind: "succeeded", evidence: "The Mate answered this command." },
        },
      });
      if (
        action === "standUpRetry" &&
        setupContext !== undefined &&
        value === true &&
        options.setup !== undefined
      ) {
        const release = options.setup.demand(setupContext.orgId, setupContext.origin);
        observing.set(requestId, release);
        options.setup.refresh(setupContext.origin);
      }
      options.revalidate(action, environmentId, input);
      return value;
    });
  return {
    execute,
    check: (
      environmentId: EnvironmentId,
      input: EnvironmentRpcInput<typeof WS_METHODS.zeropsAgentAuthCheck>,
    ) =>
      Effect.gen(function* () {
        if (closed)
          return yield* Effect.fail(
            new MateActionUnavailable({ message: "This account has closed." }),
          );
        const answer = yield* options.registry.run(
          environmentId,
          request(WS_METHODS.zeropsAgentAuthCheck, input),
        );
        if (closed)
          return yield* Effect.fail(
            new MateActionUnavailable({ message: "This account has closed." }),
          );
        options.revalidate("agentAuthCheck", environmentId);
        return answer;
      }),
    close: () => {
      closed = true;
      unlisten();
      for (const release of observing.values()) release();
      observing.clear();
    },
  };
}
