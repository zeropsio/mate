/**
 * `crew.taskProgress` (replay-safe): HQ told, by the Mate's own key (`TakenTasks.progress`), the
 * progress of the crew run for a Board task its person took on this Mate. It queues on the task's
 * lane, so its words reach HQ in the order the crew said them. A run's first word tells HQ first
 * that the task started (`TakenTasks.started`) in the conversation the run's card stands in, so a
 * task a crew had up next reads at work once the crew's run begins. A first word that is a stop (a
 * start stopped before its run began) follows a word at work: HQ takes a stop that comes first after
 * an earlier take on the same Mate for that take's, late, and drops it.
 *
 * Only a definitive refusal ends numbered delivery. After the worker exhausts its retries,
 * the crew schedules each further attempt on a wake so an update can drain the outbox.
 *
 * @module zerops/crew/engine/effects/taskProgress
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { TakenTasks, type TakenTaskAnswer } from "../../../../engine/ports.ts";
import type { TaskProgressPayload } from "../command.ts";
import { CREW_EFFECT_KINDS, done, failedFor, payloadOf } from "./shared.ts";

export const makeTaskProgress = Effect.map(
  Effect.serviceOption(TakenTasks),
  (port) =>
    ({
      kind: CREW_EFFECT_KINDS.taskProgress,
      run: (row) =>
        Effect.gen(function* () {
          if (Option.isNone(port)) return done({ outcome: "no-hq" });
          const {
            kind: _kind,
            startedIn,
            afterExhaustion,
            ...word
          } = payloadOf<TaskProgressPayload>(row);
          const unanswered = (why: string) => {
            const reason = `HQ did not answer: ${why}`;
            return afterExhaustion ? failedFor(reason) : ({ _tag: "Retry", reason } as const);
          };
          const result = (answer: TakenTaskAnswer) =>
            Effect.gen(function* () {
              if (answer.outcome === "unreachable") {
                return unanswered(answer.why);
              }
              if (answer.outcome === "refused") {
                const { status, reason } = answer;
                if (
                  word.take !== undefined &&
                  ![400, 401, 403, 404, 422].includes(status) &&
                  !(status === 409 && (reason === "take_over" || reason === "not_taken_here"))
                ) {
                  return unanswered(`status ${status}`);
                }
                yield* Effect.logWarning("HQ refused the crew's Board update", {
                  taskId: word.taskId,
                  seq: word.seq,
                  status,
                  reason,
                });
              }
              return done(answer);
            });
          if (startedIn !== undefined) {
            const start = yield* Effect.interruptible(
              port.value.started({
                taskId: word.taskId,
                conversationId: startedIn,
                ...(word.take === undefined ? {} : { take: word.take }),
              }),
            );
            if (start.outcome !== "kept") return yield* result(start);
          }
          // HQ takes a stop as the first word of a task taken again here for the earlier take's.
          if (startedIn !== undefined && word.state === "stopped") {
            const first = yield* Effect.interruptible(
              port.value.progress({ ...word, seq: word.seq - 1, state: "working" }),
            );
            if (first.outcome !== "kept") return yield* result(first);
          }
          const answer = yield* Effect.interruptible(port.value.progress(word));
          return yield* result(answer);
        }),
    }) satisfies EffectHandler,
);
