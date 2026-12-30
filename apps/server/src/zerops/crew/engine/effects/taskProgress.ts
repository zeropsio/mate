/**
 * `crew.taskProgress` (replay-safe): HQ told, by the Mate's own key (`TakenTasks.progress`), the
 * progress of the crew run for a Board task its person took on this Mate. It queues on the task's
 * lane, so its words reach HQ in the order the crew said them. A run's first word tells HQ first
 * that the task started (`TakenTasks.started`) in the conversation the run's card stands in, so a
 * task a crew had up next reads at work once the crew's run begins. A first word that is a stop (a
 * start stopped before its run began) follows a word at work: HQ takes a stop that comes first after
 * an earlier take on the same Mate for that take's, late, and drops it.
 *
 * It settles `ok` with HQ's answer, a refusal included (the task no longer taken here, or an HQ
 * from before the route, which answers it `404`: telling it again says no again), logged; HQ not
 * answering is told again, as a replay-safe effect is. A refused start, or word at work before a
 * stop, is the last word told: the task is not taken here, and a later one could reach its next
 * take. A word told twice changes nothing: HQ keeps a word only above the `seq` it holds.
 *
 * @module zerops/crew/engine/effects/taskProgress
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { TakenTasks } from "../../../../engine/ports.ts";
import type { CrewEffectPayload } from "../command.ts";
import { CREW_EFFECT_KINDS, done, payloadOf } from "./shared.ts";

export type TaskProgressPayload = Extract<
  CrewEffectPayload,
  { readonly kind: "crew.taskProgress" }
>;

export const makeTaskProgress = Effect.map(
  Effect.serviceOption(TakenTasks),
  (port) =>
    ({
      kind: CREW_EFFECT_KINDS.taskProgress,
      run: (row) =>
        Effect.gen(function* () {
          if (Option.isNone(port)) return done({ outcome: "no-hq" });
          const { kind: _kind, startedIn, ...word } = payloadOf<TaskProgressPayload>(row);
          if (startedIn !== undefined) {
            const start = yield* Effect.interruptible(
              port.value.started({
                taskId: word.taskId,
                conversationId: startedIn,
                ...(word.take === undefined ? {} : { take: word.take }),
              }),
            );
            if (start.outcome === "unreachable") {
              return { _tag: "Retry", reason: `HQ did not answer: ${start.why}` } as const;
            }
            if (start.outcome === "refused") {
              yield* Effect.logWarning("Mate crew: HQ refused a taken task's start", {
                taskId: word.taskId,
                status: start.status,
                reason: start.reason,
              });
              // The task is not taken here: a later word could reach its next take.
              return done(start);
            }
          }
          // HQ takes a stop as the first word of a task taken again here for the earlier take's.
          if (startedIn !== undefined && word.state === "stopped") {
            const first = yield* Effect.interruptible(
              port.value.progress({ ...word, seq: word.seq - 1, state: "working" }),
            );
            if (first.outcome === "unreachable") {
              return { _tag: "Retry", reason: `HQ did not answer: ${first.why}` } as const;
            }
            if (first.outcome === "refused") {
              yield* Effect.logWarning("Mate crew: HQ refused a stopped start's progress", {
                taskId: word.taskId,
                status: first.status,
                reason: first.reason,
              });
              return done(first);
            }
          }
          const answer = yield* Effect.interruptible(port.value.progress(word));
          if (answer.outcome === "unreachable") {
            return { _tag: "Retry", reason: `HQ did not answer: ${answer.why}` } as const;
          }
          if (answer.outcome === "refused") {
            yield* Effect.logWarning("Mate crew: HQ refused a taken task's progress", {
              taskId: word.taskId,
              seq: word.seq,
              status: answer.status,
              reason: answer.reason,
            });
          }
          return done(answer);
        }),
    }) satisfies EffectHandler,
);
