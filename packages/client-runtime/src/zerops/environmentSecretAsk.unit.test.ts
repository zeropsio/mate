import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { deriveZeropsThreadModel, operationLineWords } from "./model/index.ts";

/** A zcp call as the conversation reads it, answered or still running. */
function callRead(
  toolName: string,
  input: Record<string, unknown>,
  answer?: Record<string, unknown>,
) {
  const model = deriveZeropsThreadModel({
    activities: [
      {
        id: "ask",
        tone: "tool",
        kind: answer === undefined ? "tool.updated" : "tool.completed",
        summary: "Tool call",
        turnId: "turn",
        createdAt: "2026-12-24T08:00:00.000Z",
        payload: {
          toolCallId: "call",
          status: answer === undefined ? "inProgress" : "completed",
          data: {
            toolName,
            input,
            ...(answer === undefined
              ? {}
              : { zerops: { toolName, resultText: JSON.stringify(answer) } }),
          },
        },
      },
    ] as unknown as ReadonlyArray<OrchestrationThreadActivity>,
    runningTurnId: null,
  });
  const entry = model.entries[0];
  if (entry?.kind !== "operation") throw new Error("the call reads as no operation");
  return entry.operation;
}

// witness: packages/client-runtime/src/zerops/operations/phrases.ts | change.request.environment?.name ?? "the vault" → "the vault"
it("ZV-ENV-ALREADY: a secret asked for in production that is there reads as there, and names where; breaks: the conversation says a person was asked for a value nobody waits for", () => {
  const input = { environment: "production", scope: "project", key: "MAIL_KEY", secret: true };
  const environment = { kind: "production", projectId: "p-prod", name: "Shop production" };
  expect(
    operationLineWords(
      callRead("zerops_propose_env", input, {
        alreadySet: { key: "MAIL_KEY", sensitive: true, environment },
      }),
    ),
  ).toBe("MAIL_KEY is in Shop production already");
});

// witness: packages/client-runtime/src/zerops/model/builders/simple.ts | SENSITIVE_NAME.test(name) && !SETTING_NAME.test(name) → SENSITIVE_NAME.test(name)
it("ZV-SETTING-NAME: before zcp answers, a name that ends in what it says about a secret is asked for as a plain value; breaks: the card hides a setting while it is typed and shows it once zcp answers", () => {
  const sensitive = (key: string) =>
    callRead("zerops_env", { action: "request", key }).envChange?.request?.sensitive;
  expect(
    ["JWT_SECRET_EXPIRES_IN", "CACHE_KEY_PREFIX", "PREFIX_KEY", "ACCESS_KEY_ID"].map(sensitive),
  ).toEqual([false, false, true, true]);
});
