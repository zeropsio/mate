import { ThreadId, WS_METHODS } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ProviderAdapterSessionNotFoundError } from "./provider/Errors.ts";
import { registerProviderRpc } from "./registerProviderRpc.ts";

type Deps = Parameters<typeof registerProviderRpc>[0];

const mate = ThreadId.make("mate");

/** The feedback handler of a conversation on its second session, over a Codex that runs or not. */
const feedback = (codexRuns: boolean) =>
  (
    registerProviderRpc({
      sessionThread: (conversation: ThreadId) =>
        Effect.succeed(ThreadId.make(`${conversation}/s/2`)),
      providerService: {
        uploadFeedback: ({ threadId }: { readonly threadId: ThreadId }) =>
          codexRuns && threadId === "mate/s/2"
            ? Effect.succeed({ feedbackId: "f-1" })
            : Effect.fail(
                new ProviderAdapterSessionNotFoundError({ provider: "codex" as never, threadId }),
              ),
      } as unknown as Deps["providerService"],
      admit: ((_method: string, effect: Effect.Effect<unknown>) =>
        effect) as unknown as Deps["admit"],
    } as unknown as Deps)[WS_METHODS.providerUploadFeedback] as unknown as (
      input: unknown,
    ) => Effect.Effect<{ readonly feedbackId: string }, Error>
  )({ threadId: mate });

// witness: apps/server/src/registerProviderRpc.ts | : providerService.uploadFeedback({ ...input, threadId: thread }).pipe( → : providerService.uploadFeedback(input).pipe(
it.effect(
  "AW-FEEDBACK: Feedback on a conversation goes to the agent session it runs on now, and with none running says to send a message first; breaks: /feedback fails in every conversation, also with Codex running",
  () =>
    Effect.gen(function* () {
      expect(yield* Effect.result(feedback(true))).toMatchObject({
        success: { feedbackId: "f-1" },
      });
      expect((yield* Effect.flip(feedback(false))).message).toContain("Send it a message");
    }),
);
