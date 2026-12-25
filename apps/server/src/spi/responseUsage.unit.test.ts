import { expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";
import * as AcpWireSchema from "effect-acp/schema-v1";

import askWire from "../provider/testFixtures/antigravityAskQuestionWire.json" with { type: "json" };
import codexResumedUsageWire from "../provider/testFixtures/codexResumedUsageWire.json" with { type: "json" };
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

// A thread's running total as Codex says it, in answers of 100 tokens in and 10 out each.
const codexTotal = (threadId: string, turnId: string, answers: number, model?: string) => ({
  threadId,
  turnId,
  ...(model === undefined ? {} : { model }),
  tokenUsage: { total: codexAnswers(answers), last: codexAnswers(1) },
});
const codexAnswers = (answers: number) => ({
  inputTokens: 100 * answers,
  cachedInputTokens: 40 * answers,
  cacheWriteInputTokens: 0,
  outputTokens: 10 * answers,
  reasoningOutputTokens: 2 * answers,
  totalTokens: 110 * answers,
});

// witness: apps/server/src/spi/responseUsage.ts | totals.set(threadId, now); → totals.delete(threadId);
it("SP7: A Codex conversation is counted whole across a restart of its Mate: each turn holds what its model billed, a subagent's under its own thread, nothing twice from the total said again on resuming or around a compaction; breaks: after every update of its Mate a conversation shows no usage, or its past again", () => {
  const counted = [codexResumedUsageWire.started, codexResumedUsageWire.resumed].map((process) => {
    const read = makeCodexTurnUsage();
    return process.flatMap(({ method, params }) =>
      read(method, params).map(({ nativeThreadId, nativeTurnId, models }) => [
        nativeThreadId,
        nativeTurnId,
        ...models.map(({ components }) => components),
      ]),
    );
  });
  // The pretend model billed its nth answer n × 1000 tokens in, of them n × 100 from the cache and
  // n × 10 written to it, and 50 + n out, of them n of reasoning.
  const billed = (...answers: ReadonlyArray<number>) => {
    const sum = answers.reduce((total, n) => total + n, 0);
    const output = answers.length * 50 + sum;
    return {
      uncachedInput: String(sum * 890),
      cachedInput: String(sum * 100),
      cacheCreation: String(sum * 10),
      output: String(output),
      reasoning: String(sum),
      inclusiveTotal: String(sum * 1000 + output),
    };
  };
  expect(counted).toEqual([
    [
      ["thread-1", "turn-1", billed(1, 2)],
      ["thread-2", "turn-3", billed(5, 6)],
      ["thread-1", "turn-2", billed(3, 4, 7)],
    ],
    [
      ["thread-1", "turn-4", billed(8, 9)],
      ["thread-1", "turn-5", billed(10)],
      ["thread-3", "turn-7", billed(13, 14)],
      ["thread-1", "turn-6", billed(11, 12, 15)],
    ],
  ]);
});

// witness: apps/server/src/spi/responseUsage.ts | values.some((value) => value?.startsWith("-")) → values.some((value) => value === undefined)
it("SP-CODEXSMALLER: A Codex total set anew to less counts nothing and the count goes on from it, and tokens told after their turn ended are an error; breaks: a turn is billed less than nothing, or tokens vanish without a word", () => {
  const read = makeCodexTurnUsage();
  read("usage/threadTotal", codexTotal("thread", "turn-a", 5));
  read("usage/threadTotal", codexTotal("thread", "turn-a", 2));
  read("usage/threadTotal", codexTotal("thread", "turn-a", 4));
  const ended = { threadId: "thread", turn: { id: "turn-a" } };
  const [fact] = read("usage/turnCompleted", ended);
  // Its first total holds more than its last answer: what came before was another process's to count.
  expect(fact?.models.map((line) => line.components.inclusiveTotal)).toEqual(["330"]);
  expect(read("turn/completed", ended)).toEqual([]);
  // The same total said again bills nothing, whenever it comes.
  expect(read("usage/threadTotal", codexTotal("thread", "turn-a", 4))).toEqual([]);
  expect(() => read("usage/threadTotal", codexTotal("thread", "turn-a", 5))).toThrow();
});

// witness: apps/server/src/spi/responseUsage.ts | const model = text(envelope.model); → const model = null;
it("SP-CODEXMODEL: A Codex turn counts its tokens under the model Codex ran its thread on, one line per model; breaks: every Codex turn reads as an unknown, unpriced model", () => {
  const read = makeCodexTurnUsage();
  read("usage/threadTotal", codexTotal("thread", "turn-a", 1, "gpt-a"));
  read("usage/threadTotal", codexTotal("thread", "turn-a", 2, "gpt-a"));
  read("usage/threadTotal", codexTotal("thread", "turn-a", 3, "gpt-b"));
  const [fact] = read("usage/turnCompleted", { threadId: "thread", turn: { id: "turn-a" } });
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
