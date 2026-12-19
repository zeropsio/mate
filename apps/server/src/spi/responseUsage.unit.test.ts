import { expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";
import * as AcpWireSchema from "effect-acp/schema-v1";

import askWire from "../provider/testFixtures/antigravityAskQuestionWire.json" with { type: "json" };
import {
  makeAcpTurnUsage,
  makeClaudeTurnUsage,
  makeCodexTurnUsage,
  makeOpenCodeTurnUsage,
} from "./responseUsage.ts";

const usd = (amount: string) => ({
  amount,
  scale: 9,
  currency: "USD",
  basis: "provider-reported-estimate",
});

// One model's line in Claude's cumulative native ledger (`modelUsage`).
const claudeModel = (input: number, output: number, cacheRead: number, costUSD: number) => ({
  inputTokens: input,
  outputTokens: output,
  cacheReadInputTokens: cacheRead,
  cacheCreationInputTokens: 0,
  thinkingTokens: 0,
  costUSD,
});

// witness: apps/server/src/spi/responseUsage.ts | ? subtract(line.components, old.components) → ? line.components
it("SP5: Claude turn usage counts its own and its child models' tokens and cost once, from the native ledger, without restored history or the assistant, Task and main-only meters", () => {
  // The resumed session already spent this before the turn.
  const read = makeClaudeTurnUsage({
    session: {
      model_usage: { "claude-opus": claudeModel(1000, 100, 4000, 0.5) },
      total_cost_usd: 0.5,
    },
  });
  const meters = [
    { type: "assistant", session_id: "native", message: { usage: { input_tokens: 7000 } } },
    { type: "stream_event", session_id: "native", usage: { input_tokens: 7000 } },
    {
      type: "system",
      subtype: "task_progress",
      session_id: "native",
      usage: { total_tokens: 900 },
    },
  ];
  expect(meters.flatMap((message) => read(message))).toEqual([]);

  // The turn's own model went on, and a Task subagent ran on another model.
  const result = {
    type: "result",
    session_id: "native",
    uuid: "turn-1",
    modelUsage: {
      "claude-opus": claudeModel(1400, 160, 4500, 0.7),
      "claude-haiku": claudeModel(300, 20, 0, 0.05),
    },
    total_cost_usd: 0.75,
    // The main agent's own meter, which leaves the subagent out.
    usage: { input_tokens: 400, output_tokens: 60 },
  };
  expect(read(result)).toEqual([
    {
      nativeThreadId: "native",
      nativeTurnId: "turn-1",
      parentId: null,
      nativeCost: usd("250000000"),
      models: [
        {
          model: "claude-haiku",
          components: {
            uncachedInput: "300",
            cachedInput: "0",
            cacheCreation: "0",
            output: "20",
            reasoning: "0",
            inclusiveTotal: null,
          },
          nativeCost: usd("50000000"),
        },
        {
          model: "claude-opus",
          components: {
            uncachedInput: "400",
            cachedInput: "500",
            cacheCreation: "0",
            output: "60",
            reasoning: "0",
            inclusiveTotal: null,
          },
          nativeCost: usd("200000000"),
        },
      ],
    },
  ]);
  // The same result told again counts nothing more.
  expect(read(result)).toEqual([]);
});

// One OpenCode step: one model call, its assistant message's own, and its meter.
const openCodeStep = (
  assistantMessageID: string,
  model: string,
  tokens: { input: number; output: number; reasoning: number; read: number; write: number },
  cost: number,
) => {
  const [providerID, id] = model.split("/");
  return [
    {
      type: "session.step.started",
      data: { sessionID: "ses-main", assistantMessageID, model: { id, providerID } },
    },
    {
      type: "session.step.ended",
      data: {
        sessionID: "ses-main",
        assistantMessageID,
        finish: "stop",
        cost,
        tokens: {
          input: tokens.input,
          output: tokens.output,
          reasoning: tokens.reasoning,
          cache: { read: tokens.read, write: tokens.write },
        },
      },
    },
  ] as const;
};

// witness: apps/server/src/spi/responseUsage.ts | nativeCost: charge === null || charge.amount === "0" ? null : charge, → nativeCost: charge,
it("SP6: An OpenCode turn counts each step once under the model that ran it, subagents included; a step without a cost leaves its model's cost unknown, never free", () => {
  const usage = makeOpenCodeTurnUsage();
  const [started, ended] = openCodeStep(
    "msg-1",
    "anthropic/claude-sonnet",
    { input: 100, output: 20, reasoning: 5, read: 50, write: 10 },
    0.01,
  );
  usage.observe(started);
  usage.observe(ended);
  usage.observe(ended);
  for (const event of openCodeStep(
    "msg-2",
    "anthropic/claude-sonnet",
    { input: 10, output: 2, reasoning: 0, read: 0, write: 0 },
    0.002,
  )) {
    usage.observe(event);
  }
  // A subagent's step, on a model OpenCode has no price for.
  for (const event of openCodeStep(
    "msg-sub",
    "openai/gpt-mini",
    { input: 40, output: 8, reasoning: 0, read: 0, write: 0 },
    0,
  )) {
    usage.observe(event);
  }

  const facts = usage.complete("ses-main", "turn-1");
  expect(facts.map((fact) => [fact.nativeThreadId, fact.nativeTurnId])).toEqual([
    ["ses-main", "turn-1"],
  ]);
  expect(facts[0]?.models).toEqual([
    {
      model: "anthropic/claude-sonnet",
      // OpenCode's output excludes reasoning; the line's output includes it.
      components: {
        uncachedInput: "110",
        cachedInput: "50",
        cacheCreation: "10",
        output: "27",
        reasoning: "5",
        inclusiveTotal: "197",
      },
      nativeCost: usd("12000000"),
    },
    {
      model: "openai/gpt-mini",
      components: {
        uncachedInput: "40",
        cachedInput: "0",
        cacheCreation: "0",
        output: "8",
        reasoning: "0",
        inclusiveTotal: "48",
      },
      nativeCost: null,
    },
  ]);
  // A step already counted, told again in the next turn, counts nothing.
  usage.observe(ended);
  expect(usage.complete("ses-main", "turn-2")).toEqual([]);
});

// One Codex response's exact meter.
const codexResponse = (
  threadId: string,
  turnId: string,
  responseId: string,
  usage: { input: number; cached: number; output: number; reasoning: number },
  parentThreadId?: string,
) => ({
  threadId,
  turnId,
  responseId,
  ...(parentThreadId === undefined ? {} : { parentThreadId }),
  usage: {
    inputTokens: usage.input,
    cachedInputTokens: usage.cached,
    cacheWriteInputTokens: 0,
    outputTokens: usage.output,
    reasoningOutputTokens: usage.reasoning,
    totalTokens: usage.input + usage.output,
  },
});

// witness: apps/server/src/spi/responseUsage.ts | if (JSON.stringify(old.components) !== JSON.stringify(components)) → if (JSON.stringify(old.components) === JSON.stringify(components))
it("SP7: A Codex turn counts each of its own responses once, and conflicting retries fail instead of inflating the count", () => {
  const read = makeCodexTurnUsage();
  const first = codexResponse("thread", "turn-a", "resp-1", {
    input: 500,
    cached: 200,
    output: 30,
    reasoning: 10,
  });
  read("rawResponse/completed", first);
  expect(() =>
    read(
      "rawResponse/completed",
      codexResponse("thread", "turn-a", "resp-1", {
        input: 500,
        cached: 200,
        output: 90,
        reasoning: 10,
      }),
    ),
  ).toThrow();
  read("rawResponse/completed", first);
  read(
    "rawResponse/completed",
    codexResponse("thread", "turn-a", "resp-2", {
      input: 100,
      cached: 100,
      output: 10,
      reasoning: 0,
    }),
  );
  // A subagent's response belongs to its own thread's turn.
  read(
    "rawResponse/completed",
    codexResponse(
      "child",
      "turn-c",
      "resp-c",
      { input: 70, cached: 0, output: 5, reasoning: 0 },
      "thread",
    ),
  );

  const completed = { threadId: "thread", turn: { id: "turn-a", status: "completed" } };
  expect(read("turn/completed", completed)).toEqual([
    {
      nativeThreadId: "thread",
      nativeTurnId: "turn-a",
      parentId: null,
      nativeCost: null,
      models: [
        {
          model: null,
          components: {
            uncachedInput: "300",
            cachedInput: "300",
            cacheCreation: "0",
            output: "40",
            reasoning: "10",
            inclusiveTotal: "640",
          },
          nativeCost: null,
        },
      ],
    },
  ]);
  expect(read("turn/completed", completed)).toEqual([]);
});

// witness: apps/server/src/spi/responseUsage.ts | turn.responses.set(responseId, { model: text(envelope.model), components }); → turn.responses.set(responseId, { model: null, components });
it("SP-CODEXMODEL: A Codex turn counts each response under the model Codex reported for it, one line per model; breaks: every Codex turn reads as an unknown, unpriced model", () => {
  const read = makeCodexTurnUsage();
  const usage = { input: 100, cached: 40, output: 10, reasoning: 2 };
  read("rawResponse/completed", {
    ...codexResponse("thread", "turn-a", "r1", usage),
    model: "gpt-a",
  });
  read("rawResponse/completed", {
    ...codexResponse("thread", "turn-a", "r2", usage),
    model: "gpt-a",
  });
  read("rawResponse/completed", {
    ...codexResponse("thread", "turn-a", "r3", usage),
    model: "gpt-b",
  });
  const [fact] = read("turn/completed", { threadId: "thread", turn: { id: "turn-a" } });
  expect(fact?.models.map((line) => [line.model, line.components.inclusiveTotal])).toEqual([
    ["gpt-a", "220"],
    ["gpt-b", "110"],
  ]);
});

const decodePromptResponse = Schema.decodeUnknownSync(AcpWireSchema.PromptResponse);
const decodeSessionNotification = Schema.decodeUnknownSync(AcpWireSchema.SessionNotification);
const unknownComponents = {
  uncachedInput: null,
  cachedInput: null,
  cacheCreation: null,
  output: null,
  reasoning: null,
  inclusiveTotal: null,
};

// witness: apps/server/src/spi/responseUsage.ts | meters.set(turnId, before ? normalizeComponents(add(before, components)) : components); → meters.set(turnId, components);
it("SP-ACPTURN: An ACP turn counts each of its prompts' meters once, an answered question's prompt included, under its session's model; a completed turn whose agent reported no meter is recorded as of unknown consumption and a cancelled one as nothing; breaks: Antigravity and Grok turns never reach the ledger, or count only their last prompt", () => {
  const read = makeAcpTurnUsage();
  // The recorded turn: agy asks a question, and the person's answer is the turn's second prompt.
  for (const { from, message } of askWire.recordings.answered.messages) {
    const { method, params, result } = message as {
      method?: string;
      params?: unknown;
      result?: unknown;
    };
    if (from !== "agent") continue;
    if (result !== undefined) read.prompt("turn-1", decodePromptResponse(result).usage);
    else if (method === "session/update") {
      const { update } = decodeSessionNotification(params);
      if (update.sessionUpdate === "usage_update") read.observe(update);
    }
  }
  expect(
    read.complete({
      nativeThreadId: "session-1",
      nativeTurnId: "turn-1",
      model: "gemini-model",
      completed: true,
    }),
  ).toEqual([
    {
      nativeThreadId: "session-1",
      nativeTurnId: "turn-1",
      parentId: null,
      nativeCost: null,
      models: [
        {
          model: "gemini-model",
          components: {
            uncachedInput: "11606",
            cachedInput: "7215",
            cacheCreation: "0",
            output: "290",
            reasoning: "244",
            inclusiveTotal: "19111",
          },
          nativeCost: null,
        },
      ],
    },
  ]);
  const turn = (nativeTurnId: string, completed: boolean) =>
    read.complete({ nativeThreadId: "session-1", nativeTurnId, model: "gemini-model", completed });
  expect(turn("turn-2", true)).toEqual([
    {
      nativeThreadId: "session-1",
      nativeTurnId: "turn-2",
      parentId: null,
      nativeCost: null,
      models: [{ model: "gemini-model", components: unknownComponents, nativeCost: null }],
    },
  ]);
  expect(turn("turn-3", false)).toEqual([]);
});
