import type { OperationProgress } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { letGoOfCreation } from "./letGoOfCreation";

// witness: apps/web/src/zerops/letGoOfCreation.ts | if (trouble === null || progress.stage === "refused") input.go(); → input.go();
it("CDS-LETGO: A dismissed creation leaves the menu once HQ answered for its birth, and one whose send failed or was never answered keeps its row and says why; breaks: Dismiss hides the row at once, the send fails unheard, and the setup stays open for everyone with nobody told", async () => {
  const pressed = async (send: () => Promise<{ progress: OperationProgress; evidence: null }>) => {
    const seen: string[] = [];
    await letGoOfCreation({
      send,
      say: (words) => seen.push(words),
      go: () => seen.push("gone"),
    });
    return seen;
  };
  const answered = (progress: unknown) => async () => ({
    progress: progress as OperationProgress,
    evidence: null,
  });
  expect([
    await pressed(answered({ stage: "done", outcome: "succeeded" })),
    await pressed(answered({ stage: "refused", reason: "Not yours." })),
    await pressed(answered({ stage: "unsent", next: "send-again", reason: "HQ is away." })),
    await pressed(() => Promise.reject(new Error("The account closed."))),
  ]).toEqual([["gone"], ["Not yours.", "gone"], ["HQ is away."], ["The account closed."]]);
});
