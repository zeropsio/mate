import { EnvironmentId, ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { awaitMateConversation, takeMateConversation } from "./mateOpening";

const first: ScopedThreadRef = {
  environmentId: EnvironmentId.make("environment"),
  threadId: ThreadId.make("first"),
};

// witness: apps/web/src/zerops/mateOpening.ts |   else view(then); →   else waiting.set(projectId, then);
it("CDS-ASKINPLACE: A door pressed on a Mate's own view is told at once of the first conversation it shows there; breaks: Ask Wren to fix it writes nothing on a new Mate", () => {
  const told: ScopedThreadRef[] = [];
  const then = (conversation: ScopedThreadRef) => told.push(conversation);
  takeMateConversation("mate", first);
  awaitMateConversation("mate", then, true);
  expect(told).toEqual([first]);

  // Pressed elsewhere, or before the view shows one: the view tells it.
  awaitMateConversation("mate", then);
  expect(told).toEqual([first]);
  expect(takeMateConversation("mate")).toBe(then);
  awaitMateConversation("mate", then, true);
  expect(told).toEqual([first]);
});
