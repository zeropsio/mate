import { RunId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { engineRow } from "../__fixtures__/mateEngine.ts";
import {
  limitOnRow,
  projectActivityLimit,
  projectLimitEntry,
  projectMateLimit,
} from "./mateLimit.ts";
// witness: packages/client-runtime/src/data/projections/mateLimit.ts | fields.status !== "rejected" || → fields.status === "rejected" ||
it("PJ75: Only an admission the provider rejected without allowed overage is evidence of a usage limit", () => {
  expect(
    projectActivityLimit("Claude usage limit reached.", {
      status: "rejected",
      resetsAt: 1791597600.123,
    }),
  ).toEqual({ provider: "Claude", resetsAt: "2026-10-10T02:00:00.123Z" });
  for (const detail of [
    { status: "allowed" },
    { status: "allowed_warning" },
    { status: "rejected", overageStatus: "allowed" },
    { status: "rejected", overageStatus: "allowed_warning" },
    { status: "rejected", isUsingOverage: true },
    { status: "rejected", overageInUse: true },
  ]) {
    expect(projectActivityLimit("Claude usage limit reached.", detail)).toEqual(null);
  }
});

// witness: packages/client-runtime/src/data/projections/mateLimit.ts | if (/\b(?:weekly|seven.day|7.day)\b/i.test(cli[0])) return { resetsAt: null }; → if (/\b(?:monthly|seven.day|7.day)\b/i.test(cli[0])) return { resetsAt: null };
it("PJ76: A weekly usage refusal that gives only a time of day cannot invent tomorrow as its reset", () => {
  expect(
    projectLimitEntry({
      kind: "message",
      createdAt: "2026-10-08T09:00:00Z",
      message: {
        role: "assistant",
        text: "You've hit your weekly limit · resets 2am (UTC)",
        createdAt: "2026-10-08T09:00:00Z",
      },
    }),
  ).toMatchObject({ resetsAt: null });
});

// witness: packages/client-runtime/src/data/projections/mateLimit.ts | source.refusal.resetsAt !== null && Date.parse(source.refusal.resetsAt) <= nowMs → source.refusal.resetsAt !== null && Date.parse(source.refusal.resetsAt) < nowMs
it("PJ95: A parked usage refusal reads limited until its provider deadline and expired from that instant, whether HQ's overview or the Mate's session carries it", () => {
  const deadline = "2026-10-08T10:00:01.000Z";
  const refused = {
    latestTurn: null,
    session: null,
    refusal: { turnId: TurnId.make("refused"), provider: "Claude", resetsAt: deadline },
  };
  expect(projectMateLimit(refused, Date.parse(deadline) - 1)).toEqual({
    kind: "limited",
    turnId: "refused",
    provider: "Claude",
    resetsAt: deadline,
  });
  expect(projectMateLimit(refused, Date.parse(deadline))).toEqual({
    kind: "expired",
    turnId: "refused",
    provider: "Claude",
    resetsAt: deadline,
  });
  const sessionRefused = {
    latestTurn: {
      turnId: "refused",
      state: "running",
      startedAt: "2026-10-08T10:00:00.000Z",
      completedAt: null,
    },
    session: {
      lastError: "You've hit your weekly limit",
      providerName: "claudeAgent",
      usageLimitResetAt: deadline,
      updatedAt: "2026-10-08T10:00:00.000Z",
    },
  };
  expect(projectMateLimit(sessionRefused, Date.parse(deadline) - 1)).toMatchObject({
    kind: "limited",
    turnId: "refused",
    resetsAt: deadline,
  });
  expect(projectMateLimit(sessionRefused, Date.parse(deadline))).toMatchObject({
    kind: "expired",
    turnId: "refused",
    resetsAt: deadline,
  });
});

// witness: packages/client-runtime/src/data/projections/mateLimit.ts | resetsAt: DateTime.formatIso(DateTime.makeUnsafe(Math.round(Number(epoch[1]) * 1000))), → resetsAt: DateTime.formatIso(DateTime.makeUnsafe(Math.round(Number(epoch[1])) * 1000)),
it("PJ108: A usage-limit deadline the session's error gives in provider seconds holds to the millisecond; breaks: the limit reads lifted before the provider reopens, and the next send is refused again", () => {
  const deadline = "2026-10-10T02:00:00.123Z";
  const refused = {
    latestTurn: { turnId: "refused", state: "running", startedAt: null, completedAt: null },
    session: { lastError: "Claude usage limit reached. |1791597600.123" },
    usagePause: null,
  };
  const reading = { turnId: "refused", provider: "Claude", resetsAt: deadline };
  expect([
    projectMateLimit(refused, Date.parse(deadline) - 1),
    projectMateLimit(refused, Date.parse(deadline)),
  ]).toEqual([
    { kind: "limited", ...reading },
    { kind: "expired", ...reading },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateLimit.ts |     const reset = row.pause?.resetsAt ?? null; →     const reset = row.state.kind === "paused" ? (row.state.resetsAt ?? null) : null;
it("PJ-LIMITPAUSE: A Mate's engine row paused for a usage limit reads limited until the reset its pause says, and expired from then, the paused state's own copy of the time unread; breaks: once servers stop sending that copy, every paused Mate reads as limited with no reset", () => {
  const resetsAt = Date.parse("2026-12-06T19:00:00Z");
  const source = {
    engineRow: engineRow("env-1", "c1", {
      state: { kind: "paused" },
      pause: { about: [], resetsAt },
    }),
    latestTurn: null,
    session: null,
  };
  expect([
    projectMateLimit(source, resetsAt - 1),
    projectMateLimit(source, resetsAt),
  ]).toMatchObject([
    { kind: "limited", resetsAt: "2026-12-06T19:00:00.000Z" },
    { kind: "expired", resetsAt: "2026-12-06T19:00:00.000Z" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateLimit.ts | if (row.state.kind !== "paused" && !underAsk) return NO_MATE_LIMIT; → if (row.state.kind !== "paused") return NO_MATE_LIMIT;
it("PJ-LIMITASK: Whatever is asked of the person over a usage-limit pause, the conversation reads the same limit until its reset, and expired from then, while its row reads the ask first; with a run at work there is none; breaks: under an open Board question the pause loses its reset and Continue, and a waiting message says only Queued", () => {
  const resetsAt = Date.parse("2026-12-06T19:00:00Z");
  const asks = [
    "approval",
    "question",
    "vault",
    "origin",
    "mirror",
    "start",
    "board",
    "plan",
  ] as const;
  for (const on of asks) {
    const read = (activeRunId: RunId | null, nowMs: number) =>
      projectMateLimit(
        {
          engineRow: engineRow("env-1", "c1", {
            state: { kind: "waiting", on, words: "Add a health page" },
            activeRunId,
            pause: { about: [], resetsAt },
          }),
          latestTurn: null,
          session: null,
        },
        nowMs,
      );
    expect(read(null, resetsAt - 1), on).toMatchObject({
      kind: "limited",
      resetsAt: "2026-12-06T19:00:00.000Z",
    });
    expect(read(null, resetsAt).kind, on).toBe("expired");
    expect(limitOnRow(read(null, resetsAt - 1)).kind, on).toBe("none");
    expect(read(RunId.make("run-1"), resetsAt - 1).kind, on).toBe("none");
  }
});
