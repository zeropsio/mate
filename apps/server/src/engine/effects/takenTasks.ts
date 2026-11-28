/**
 * What HQ is told of a task a person took on this Mate, by the Mate's own key (`TakenTasks`), both
 * replay-safe, lane `workspace`, run by the Mate-wide fibers:
 *
 * - `task.started`: the task's brief reached the agent in its conversation, so the Board reads it
 *   at work rather than next on its Mate. HQ keeps the first start it is told.
 * - `task.change`: a change the task's conversation opened, linked to it, so HQ ends the task when
 *   the change merges. HQ takes a link it already holds as done.
 *
 * Each settles `ok` with HQ's answer, a refusal included (HQ said no: telling it again says no
 * again; an HQ from before the route answers it `404`), logged; HQ not answering is told again, as a
 * replay-safe effect is. A restart that tells it again changes nothing.
 *
 * @module engine/effects/takenTasks
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { TaskChangePayload, TaskStartedPayload } from "../domain/decide.taskChange.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { TakenTasks, type TakenTaskAnswer } from "../ports.ts";
import { ok } from "./shared.ts";

/** A handler of `kind` that tells HQ `tell(payload)` and logs a refusal as `refused`. */
const telling = <P extends { readonly taskId: string }>(
  kind: "task.started" | "task.change",
  tell: (port: TakenTasks["Service"], payload: P) => Effect.Effect<TakenTaskAnswer>,
  refused: string,
  facts: (payload: P) => Record<string, string>,
) =>
  Effect.gen(function* () {
    const port = yield* Effect.serviceOption(TakenTasks);
    return {
      kind,
      run: (row) =>
        Effect.gen(function* () {
          const payload = row.payload as P;
          if (Option.isNone(port)) return ok({ ...payload, result: { outcome: "no-hq" } });
          const result = yield* Effect.interruptible(tell(port.value, payload));
          if (result.outcome === "unreachable") {
            return { _tag: "Retry", reason: `HQ did not answer: ${result.why}` } as const;
          }
          if (result.outcome === "refused") {
            yield* Effect.logWarning(refused, {
              taskId: payload.taskId,
              ...facts(payload),
              status: result.status,
              code: result.code,
            });
          }
          return ok({ ...payload, result });
        }),
    } satisfies EffectHandler;
  });

export const makeTaskStarted = telling<TaskStartedPayload>(
  "task.started",
  (port, payload) => port.started(payload),
  "Mate engine: HQ refused a taken task's start",
  (payload) => ({ conversationId: payload.conversationId }),
);

export const makeTaskChange = telling<TaskChangePayload>(
  "task.change",
  (port, payload) => port.link(payload),
  "Mate engine: HQ refused a taken task's change link",
  (payload) => ({ change: `${payload.repo}#${String(payload.number)}` }),
);
