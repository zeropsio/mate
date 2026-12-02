import { expect, it } from "@effect/vitest";
import { HqError } from "../../zerops/hq/client.ts";
import { supportEntry, supportEntryOf } from "./hqSupport.ts";

// witness: packages/client-runtime/src/data/adapters/hqSupport.ts | outcome.error.reason === "operator_not_listed" → outcome.error.reason === "support"
it("AD87: The support page opens the operator console with HQ's exchange, distinguishes the operator allow-list refusal from other failures, and says when the session ended", async () => {
  const rows = [
    {
      outcome: { ok: true, exchange: "one-use-code" },
      expected: { kind: "go", exchange: "one-use-code" },
    },
    {
      outcome: {
        ok: false,
        error: new HqError({
          kind: "refused",
          status: 403,
          code: "forbidden",
          reason: "operator_not_listed",
          message: "refused",
        }),
      },
      expected: { kind: "denied" },
    },
    {
      outcome: {
        ok: false,
        error: new HqError({
          kind: "refused",
          status: 403,
          code: "forbidden",
          reason: "origin",
          message: "refused",
        }),
      },
      expected: { kind: "unavailable" },
    },
    {
      outcome: {
        ok: false,
        error: new HqError({
          kind: "refused",
          status: 401,
          code: "session_required",
          message: "refused",
        }),
      },
      expected: { kind: "signed-out" },
    },
    {
      outcome: {
        ok: false,
        error: new HqError({
          kind: "unavailable",
          status: 503,
          code: "unavailable",
          message: "unavailable",
        }),
      },
      expected: { kind: "unavailable" },
    },
    {
      outcome: {
        ok: false,
        error: new HqError({
          kind: "refused",
          status: 404,
          code: "http_404",
          message: "not found",
        }),
      },
      expected: { kind: "unavailable" },
    },
    { outcome: { ok: false, error: new Error("network") }, expected: { kind: "unavailable" } },
    { outcome: { ok: false, error: "unexpected" }, expected: { kind: "unavailable" } },
    { outcome: { ok: true, exchange: "" }, expected: { kind: "unavailable" } },
  ] as const;

  for (const row of rows) {
    expect(supportEntryOf(row.outcome)).toEqual(row.expected);
    let calls = 0;
    await expect(
      supportEntry({
        operatorExchange: async () => {
          calls += 1;
          if (!row.outcome.ok) throw row.outcome.error;
          return { exchange: row.outcome.exchange };
        },
      }),
    ).resolves.toEqual(row.expected);
    expect(calls).toBe(1);
  }
});
