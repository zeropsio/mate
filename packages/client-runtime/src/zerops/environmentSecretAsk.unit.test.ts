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

// witness: packages/client-runtime/src/zerops/operations/phrases.ts | is in ${environment?.name ?? "the vault"} already → is in ${"the vault"} already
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

// witness: packages/client-runtime/src/zerops/model/builders/simple.ts | document?.leftEmpty === true ? "leftEmpty" : "alreadySet" → "alreadySet"
it("ZV-ENV-LEFT-EMPTY: a value asked for again that a person left empty reads as staying empty, and names where; breaks: the conversation says a value is there that nobody gave", () => {
  expect(
    operationLineWords(
      callRead(
        "zerops_propose_env",
        { environment: "production", scope: "project", key: "MAIL_KEY", secret: true },
        {
          alreadySet: {
            key: "MAIL_KEY",
            environment: { kind: "production", projectId: "p-prod", name: "Shop production" },
          },
          leftEmpty: true,
        },
      ),
    ),
  ).toBe("MAIL_KEY stays empty in Shop production");
});

// witness: packages/client-runtime/src/zerops/model/builders/simple.ts | if (readObject(document?.unread) !== undefined) return { unasked: "unread" }; →
it("ZV-ENV-UNREAD: a value asked for in production whose variables could not be read says so, names where, and says nobody was asked; breaks: the conversation says a person was asked for a value production may hold", () => {
  expect(
    operationLineWords(
      callRead(
        "zerops_propose_env",
        { environment: "production", scope: "project", key: "MAIL_KEY", secret: true },
        {
          unread: {
            key: "MAIL_KEY",
            environment: { kind: "production", projectId: "p-prod", name: "Shop production" },
          },
        },
      ),
    ),
  ).toBe("Didn't ask for MAIL_KEY: Shop production's vault could not be read");
});

// witness: packages/client-runtime/src/zerops/model/builders/simple.ts | if (readObject(document?.brought) !== undefined) return { unasked: "brought" }; →
it("ZV-ENV-BROUGHT: a value main's recipe brings reads as coming with it, and says nobody was asked; breaks: the conversation draws a card that asks a person for a value nobody needs from them", () => {
  const read = callRead(
    "zerops_propose_env",
    { environment: "production", scope: "project", key: "MAIL_KEY", secret: true },
    {
      brought: {
        key: "MAIL_KEY",
        environment: { kind: "production", projectId: "p-prod", name: "Shop production" },
      },
    },
  );
  expect(operationLineWords(read)).toBe(
    "Didn't ask for MAIL_KEY: the recipe brings it to Shop production",
  );
});

// witness: packages/client-runtime/src/zerops/model/builders/simple.ts | SENSITIVE_NAME.test(name) && !SETTING_NAME.test(name) → SENSITIVE_NAME.test(name)
it("ZV-SETTING-NAME: before zcp answers, a name that ends in what it says about a secret is asked for as a plain value; breaks: the card hides a setting while it is typed and shows it once zcp answers", () => {
  const sensitive = (key: string) =>
    callRead("zerops_env", { action: "request", key }).envChange?.request?.sensitive;
  expect(
    ["JWT_SECRET_EXPIRES_IN", "CACHE_KEY_PREFIX", "PREFIX_KEY", "ACCESS_KEY_ID"].map(sensitive),
  ).toEqual([false, false, true, true]);
});

// witness: packages/client-runtime/src/zerops/model/builders/simple.ts | readFlexBool(input, "withdraw") ? "withdraw" : "request" → "request"
it("ZV-ASK-CLOSED: a request the Mate closes once the person said no reads as closed, in its own project and in production; breaks: the conversation says variables changed, or asks for the value again under the answer that ended it", () => {
  const words = (toolName: string, input: Record<string, unknown>) => {
    const read = callRead(toolName, input, { withdrawn: { key: "MAIL_KEY" } });
    return [read.envChange?.action, operationLineWords(read)];
  };
  const closed = ["withdraw", "Closed the request for MAIL_KEY"];
  expect(words("zerops_env", { action: "withdraw", project: true, key: "MAIL_KEY" })).toEqual(
    closed,
  );
  expect(
    words("zerops_propose_env", {
      environment: "production",
      scope: "project",
      key: "MAIL_KEY",
      withdraw: true,
    }),
  ).toEqual(closed);
});

// witness: packages/client-runtime/src/zerops/model/builders/simple.ts | if (readString(document?.declined) !== undefined) return { unasked: "declined" }; →
it("ZV-ASK-UNASKED: a request zcp answers without asking anybody says why, for a value the person declined and for one whose card still waits; breaks: the conversation says a value was asked for that nobody was asked", () => {
  const words = (answer: Record<string, unknown>) =>
    operationLineWords(
      callRead("zerops_env", { action: "request", project: true, key: "MAIL_KEY" }, answer),
    );
  const requested = { key: "MAIL_KEY", scope: "shared", sensitive: true };
  expect(words({ requested })).toBe("Asked for MAIL_KEY");
  expect(words({ requested, alreadyAsked: "2026-12-24T07:00:00Z" })).toBe(
    "MAIL_KEY is asked for already",
  );
  expect(words({ declined: "2026-12-24T07:00:00Z", nextActions: "Go on without it." })).toBe(
    "Didn't ask for MAIL_KEY again: it was declined",
  );
});
