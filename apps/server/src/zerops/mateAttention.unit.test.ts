import { assert, it } from "@effect/vitest";
import { EnvironmentId, OrchestrationThreadShell } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import type { EngineChat } from "./engineOverview.ts";
import { mateAttentionOf } from "./zeropsAttentionValue.ts";

const decodeShell = Schema.decodeUnknownSync(OrchestrationThreadShell);
const SOURCE = { environmentId: EnvironmentId.make("env-1"), epoch: 1, incarnation: "boot-1" };
const WORKING = { kind: "working", waitsOnHelpers: false, since: 1 } satisfies EngineChat["state"];
const APPROVAL = { kind: "waiting", on: "approval", words: null } satisfies EngineChat["state"];
const INPUT = { kind: "waiting", on: "question", words: null } satisfies EngineChat["state"];
const FAILED = { kind: "failed", errorLine: "Turn broke off" } satisfies EngineChat["state"];

const minute = (minutes: number) => `2026-10-01T00:0${minutes}:00Z`;

const turn = (turnId: string, state: string, completedAt: string | null = null) => ({
  turnId,
  state,
  requestedAt: minute(0),
  startedAt: minute(0),
  completedAt,
  assistantMessageId: null,
});

const chat = (
  id: string,
  extra: object,
  state: EngineChat["state"] = { kind: "idle" },
): EngineChat => ({
  state,
  shell: decodeShell({
    id,
    projectId: "project-1",
    title: id,
    modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5" },
    runtimeMode: "full-access",
    branch: null,
    worktreePath: null,
    latestTurn: null,
    createdAt: minute(0),
    updatedAt: minute(0),
    session: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    ...extra,
  }),
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | state.kind === "idle" && thread.latestTurn?.completedAt != null → (state.kind === "idle" || state.kind === "paused") && thread.latestTurn?.completedAt != null
it("RH+1: Attention counts working, questions and results from engine rows, and a paused row counts as none; breaks: Needs you asks a person to act on a usage pause", () => {
  const attention = mateAttentionOf(
    [
      chat("running", { latestTurn: turn("t-run", "running") }, WORKING),
      chat(
        "helper",
        { latestTurn: turn("t-helper", "error", minute(2)) },
        { ...WORKING, waitsOnHelpers: true },
      ),
      chat("queued", { latestTurn: turn("t-queued", "running") }, { kind: "queued", since: 1 }),
      chat("approval", { updatedAt: minute(3) }, APPROVAL),
      chat("plan", { updatedAt: minute(4) }, { kind: "waiting", on: "plan", words: null }),
      chat("input", { updatedAt: minute(5) }, INPUT),
      chat(
        "failed",
        { updatedAt: minute(6), latestTurn: turn("t-failed", "error", minute(6)) },
        FAILED,
      ),
      chat(
        "paused",
        { latestTurn: turn("t-paused", "interrupted", minute(7)) },
        { kind: "paused", resetsAt: null },
      ),
      chat("idle", { latestTurn: turn("t-idle", "completed", minute(8)) }),
      chat(
        "unknown",
        { latestTurn: turn("t-unknown", "completed", minute(9)) },
        { kind: "unknown" },
      ),
    ],
    undefined,
    SOURCE,
  );
  assert.deepStrictEqual([attention.working, attention.waiting], [3, 4]);
  assert.deepStrictEqual<unknown>(attention.questions, [
    { threadId: "failed", turnId: "t-failed", kind: "failed" },
    { threadId: "input", turnId: null, kind: "input" },
    { threadId: "plan", turnId: null, kind: "planReady" },
    { threadId: "approval", turnId: null, kind: "approval" },
  ]);
  assert.deepStrictEqual<unknown>(attention.results, [
    { threadId: "idle", turnId: "t-idle", completedAt: minute(8) },
  ]);
});
