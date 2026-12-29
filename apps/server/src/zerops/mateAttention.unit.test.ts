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

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | state.kind === "idle" || state.kind === "failed" → state.kind === "idle" || state.kind === "failed" || state.kind === "paused"
it("RH10: Attention counts working, questions and results from engine rows, and a paused row counts as none; breaks: Needs you asks a person to act on a usage pause", () => {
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
        { kind: "paused" },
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
    { threadId: "failed", turnId: "t-failed", completedAt: minute(6) },
  ]);
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | sends.push({ ...card, threadId: thread.id }) → sends.push({ ...card, threadId: chats[0]!.shell.id })
it("RH-SENDS: Attention lists the questions to other Mates that stand on cards, each by the chat that shows it, newest first, and names none where there is none; breaks: a question waits for a person's Send and nobody who may send it is told", () => {
  const card = (id: string, minutes: number) => ({ id, to: "dispo", since: minute(minutes) });
  const attention = mateAttentionOf(
    [
      { ...chat("main", {}), sends: [card("first", 1), card("last", 5)] },
      { ...chat("draft", {}, WORKING), sends: [card("middle", 3)] },
    ],
    undefined,
    SOURCE,
  );
  assert.deepStrictEqual<unknown>(attention.sends, [
    { ...card("last", 5), threadId: "main" },
    { ...card("middle", 3), threadId: "draft" },
    { ...card("first", 1), threadId: "main" },
  ]);
  assert.isFalse("sends" in mateAttentionOf([chat("main", {})], undefined, SOURCE));
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | repos.push({ ...each, threadId: thread.id }) → repos.push({ ...each, threadId: chats[0]!.shell.id })
it("RH-REPOS: Attention lists the open questions about a repository's GitHub, each by the chat that shows it, newest first, and names none where there is none; breaks: a question only an Owner or Admin may answer reaches none of them", () => {
  const asked = (id: string, minutes: number) => ({
    id,
    on: "origin" as const,
    repo: "shop",
    url: "https://github.com/acme/shop",
    since: minute(minutes),
  });
  const attention = mateAttentionOf(
    [
      { ...chat("main", {}), repos: [asked("first", 1)] },
      { ...chat("draft", {}, WORKING), repos: [asked("last", 3)] },
    ],
    undefined,
    SOURCE,
  );
  assert.deepStrictEqual<unknown>(attention.repos, [
    { ...asked("last", 3), threadId: "draft" },
    { ...asked("first", 1), threadId: "main" },
  ]);
  assert.isFalse("repos" in mateAttentionOf([chat("main", {})], undefined, SOURCE));
});
