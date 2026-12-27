import { expect, it } from "vite-plus/test";

import { openAiRefusal } from "./openAiRefusal.ts";

// witness: packages/shared/src/openAiRefusal.ts | api_key_spend_limit_exceeded: spent("key"), →
it("SH-VOICESPENT: Each limit or credit OpenAI documents is told as which one is spent, never as a busy OpenAI, beside its real rate limits", () => {
  const told = (status: number, code: string | null, type?: string) => {
    const said = openAiRefusal({ status, code, type });
    return [said?.refusal, said?.limit];
  };
  expect(told(429, "credit_balance_exhausted", "insufficient_quota")).toEqual([
    "no-credit",
    "credit",
  ]);
  expect(told(429, "api_key_spend_limit_exceeded", "insufficient_quota")).toEqual([
    "no-credit",
    "key",
  ]);
  expect(told(429, "project_spend_limit_exceeded")).toEqual(["no-credit", "project"]);
  expect(told(429, "organization_spend_limit_exceeded")).toEqual(["no-credit", "organization"]);
  expect(told(429, "organization_usage_limit_exceeded")).toEqual(["no-credit", "assigned"]);
  expect(told(429, "insufficient_quota")).toEqual(["no-credit", undefined]);
  expect(told(429, null, "insufficient_quota")).toEqual(["no-credit", undefined]);
  expect(told(429, "billing_not_active")).toEqual(["no-credit", undefined]);
  expect(told(429, "rate_limit_exceeded", "requests")).toEqual(["too-busy", undefined]);
  expect(told(429, "slow_down", "rate_limit_error")).toEqual(["too-busy", undefined]);
  expect(told(503, "server_is_overloaded")).toEqual(["too-busy", undefined]);
  expect(told(429, "one_not_known_yet")).toEqual(["too-busy", undefined]);
});

// witness: packages/shared/src/openAiRefusal.ts | if (status === 401) → if (status === 499)
it("SH-VOICEBLAME: OpenAI's refusal names the person's key, what the key may use, their credit, a busy OpenAI, or is not known", () => {
  const coded = (status: number, code: string) => openAiRefusal({ status, code })?.refusal;
  expect(openAiRefusal({ status: 401 })?.refusal).toBe("key-refused");
  expect(coded(401, "invalid_api_key")).toBe("key-refused");
  expect(coded(401, "missing_scope")).toBe("model-refused");
  expect(openAiRefusal({ status: 403 })?.refusal).toBe("model-refused");
  expect(coded(404, "model_not_found")).toBe("model-refused");
  expect(coded(429, "rate_limit_exceeded")).toBe("too-busy");
  expect(openAiRefusal({ status: 503 })?.refusal).toBe("too-busy");
  expect(openAiRefusal({ status: 500 })).toBeNull();
});
