import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { createConversationSendFlights } from "./conversationSendFlights.ts";

// witness: apps/web/src/lib/conversationSendFlights.ts | const has = (threadKey: string) => flights.has(threadKey); → const has = (threadKey: string) => flights.has(threadKey) || flights.size > 0;
it("WL17: A pending send holds only its own conversation, including across Mates that use the same thread ID; breaks: opening another conversation refuses Send until the first Mate answers", async () => {
  const flights = createConversationSendFlights();
  const threadId = ThreadId.make("conversation");
  const threadA = scopedThreadKey(scopeThreadRef(EnvironmentId.make("mate-a"), threadId));
  const threadB = scopedThreadKey(scopeThreadRef(EnvironmentId.make("mate-b"), threadId));
  const firstAnswer = Promise.withResolvers<void>();
  const secondAnswer = Promise.withResolvers<void>();

  const releaseA = flights.begin(threadA);
  expect(releaseA).not.toBeNull();
  const firstSend = firstAnswer.promise.finally(releaseA!);
  expect(flights.begin(threadA)).toBeNull();

  const releaseB = flights.begin(threadB);
  expect(releaseB, "B can send while A is awaiting an answer").not.toBeNull();
  const secondSend = secondAnswer.promise.finally(releaseB!);
  firstAnswer.resolve();
  await firstSend;
  expect(flights.has(threadA)).toBe(false);
  expect(flights.begin(threadB)).toBeNull();
  secondAnswer.resolve();
  await secondSend;
  expect(flights.has(threadB)).toBe(false);
});
