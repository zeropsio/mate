import { describe, expect, it } from "vite-plus/test";

import { MessageId, VOICE_CALL_FACT_MAX_CHARS } from "@t3tools/contracts";

import {
  type EngineLiveCall,
  type EngineRunCard,
  engineWorkOf,
  NO_ENGINE_WORK,
} from "@t3tools/client-runtime/data";
import type { PendingUserInput } from "@t3tools/client-runtime/pending-requests";

import type { ChatMessage } from "~/types";

import { hereOf, lastRun, toldResult, workNow } from "./callWork";

const said = (id: string, role: ChatMessage["role"], text: string): ChatMessage => ({
  id: MessageId.make(id),
  role,
  text,
  streaming: false,
  turnId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
});

describe("what a call may be told of a result", () => {
  // witness: apps/web/src/zerops/voice/call/callWork.ts | if (message.role !== "user" && message.role !== "assistant") return []; → if (message.role === "system") return [];
  it("VCH-NOTHOUGHTS: What the agent thinks is no word of the Mate's and never reaches the call", () => {
    const { messages } = workNow({
      mateName: "Nova",
      messages: [
        said("1", "user", "Zmenši nadpis."),
        said("2", "reasoning", "He wants it smaller, I guess."),
        said("3", "assistant", "Zmenšuju ho."),
      ],
      work: NO_ENGINE_WORK,
      approvals: [],
      userInputs: [],
    });
    expect(messages.map(({ by, text }) => [by, text])).toEqual([
      ["person", "Zmenši nadpis."],
      ["mate", "Zmenšuju ho."],
    ]);
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | if (NOT_THEIRS.some( → if ([].some(
  it("VCH-ONLYTHEIRS: What another Mate, a task or a page put into the chat is not told as the person's words", () => {
    const { messages } = workNow({
      mateName: "Nova",
      messages: [
        { ...said("1", "user", "From another Mate."), mateMessage: {} as never },
        { ...said("2", "user", "Asked by a page."), fromPanel: {} as never },
        said("3", "user", "Zmenši nadpis."),
      ],
      work: NO_ENGINE_WORK,
      approvals: [],
      userInputs: [],
    });
    expect(messages.map(({ text }) => text)).toEqual(["Zmenši nadpis."]);
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | message.queued === true ? → true ?
  it("VCH-HELD: A message waits for the call only while it waits behind other work, not while its own session opens; breaks: the call says 'after the running work' of a message that starts now", () => {
    const { messages } = workNow({
      mateName: "Nova",
      messages: [
        { ...said("1", "user", "Teď."), heldRunId: "r/1" },
        { ...said("2", "user", "Pak."), heldRunId: "r/2", queued: true },
      ],
      work: NO_ENGINE_WORK,
      approvals: [],
      userInputs: [],
    });
    expect(messages.map(({ heldBy }) => heldBy)).toEqual([null, "r/2"]);
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | [...whole.matchAll(ASKED)].at(-1)?.index → undefined as number | undefined
  it("VCH-ASKSAFTERCUT: What its person has to do is told even past the cut", () => {
    const told = toldResult(
      `Hotovo. ${"Dlouhý popis. ".repeat(200)}\n\n> [!IMPORTANT]\n> Doplň klíč.`,
    );
    expect(told).toMatch(/^Hotovo\./u);
    expect(told).toMatch(/Doplň klíč\.$/u);
    expect(told.length).toBeLessThanOrEqual(VOICE_CALL_FACT_MAX_CHARS);
  });
});

type Run = EngineRunCard["runs"][number];
const run = (id: string, ordinal: number, more: Record<string, unknown>) =>
  ({
    id,
    ordinal,
    startedAt: 1,
    end: null,
    summary: { answerItemId: null },
    ...more,
  }) as never as Run;
const card = (runs: ReadonlyArray<Run>, more: Partial<EngineRunCard> = {}): EngineRunCard => ({
  runs,
  limitWaits: [],
  liveCalls: [],
  ...more,
});
const note = (id: string, text: string, turnId: string) =>
  ({ ...said(id, "assistant", text), turnId }) as ChatMessage;
const stands = (
  cards: Readonly<Record<string, EngineRunCard>>,
  {
    messages = [],
    userInputs = [],
  }: Partial<Pick<Parameters<typeof workNow>[0], "messages" | "userInputs">> = {},
) => workNow({ mateName: "Nova", messages, work: engineWorkOf(cards), approvals: [], userInputs });

describe("which work a call takes for the one that runs", () => {
  const A = run("a", 1, { state: "running" });
  const queued = run("b", 2, { state: "queued", startedAt: null });

  // witness: packages/client-runtime/src/data/projections/engineWork.ts | run.state === "queued" ? !busy : → run.state === "queued" ? true :
  it("VCH-QUEUED: A message waiting behind the running work is not the work that runs", () => {
    const messages = [note("n", "Kontroluju platbu.", "card-a")];
    const work = stands({ "card-a": card([A]), "card-b": card([queued]) }, { messages });
    expect(lastRun(work)?.card).toBe("card-a");
    expect(hereOf(work, 0).last_remark).toBe("Kontroluju platbu.");
    // Alone, it is the work being taken up.
    expect(lastRun(stands({ "card-b": card([queued]) }))?.on).toBe(true);
  });

  // witness: packages/client-runtime/src/data/projections/engineWork.ts | run.startedAt !== null || run.end?.kind !== "stopped" → true
  it("VCH-WITHDRAWN: A message taken back before its turn stops no work", () => {
    const back = run("b", 2, {
      state: "ended",
      startedAt: null,
      end: { kind: "stopped", by: { kind: "person", subject: "" } },
    });
    const work = stands({ "card-a": card([A]), "card-b": card([back]) });
    expect(lastRun(work)).toMatchObject({ card: "card-a", on: true });
    expect(hereOf(work, 0).work).toMatch(/^working/u);
  });

  // witness: packages/client-runtime/src/data/projections/engineWork.ts | !on && end?.kind === "completed" ? → !on ?
  it("VCH-NORESULT: What a stopped or failed work said last is a remark, never its result", () => {
    const messages = [note("n", "Teď nasazuju.", "card-a")];
    for (const end of [
      { kind: "stopped", by: { kind: "person", subject: "" } },
      { kind: "failed", reason: "", next: null },
    ]) {
      const ended = run("a", 1, { state: "ended", end, summary: { answerItemId: "n" } });
      expect(hereOf(stands({ "card-a": card([ended]) }, { messages }), 0)).toMatchObject({
        last_remark: "Teď nasazuju.",
        last_result: null,
      });
    }
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | userInputs.find(({ dismissible }) => !dismissible) ?? →
  it("VCH-BLOCKSFIRST: The question that stops the work comes before one it does not wait on, and only that one is waited for", () => {
    const asks = (requestId: string, dismissible: boolean) =>
      ({
        requestId,
        turnId: null,
        createdAt: "",
        dismissible,
        questions: [{ id: "0", header: "", question: requestId, options: [] }],
      }) as never as PendingUserInput;
    const cards = { "card-a": card([A]) };
    const both = stands(cards, { userInputs: [asks("later", true), asks("now", false)] });
    expect(both.waits).toMatchObject({ id: "now", optional: false });
    expect(hereOf(both, 0).work).toBe("waiting for them");
    const one = stands(cards, { userInputs: [asks("later", true)] });
    expect(hereOf(one, 0)).toMatchObject({
      work: expect.stringMatching(/^working/u),
      question: { text: "later", work_goes_on_meanwhile: true },
    });
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | && runs.at(-1)?.on === true →
  it("VCH-REASKED: Once the work broke off, the question asked again is what it waits for", () => {
    const asks = {
      requestId: "again",
      turnId: null,
      createdAt: "",
      dismissible: true,
      questions: [{ id: "0", header: "", question: "Kam?", options: [] }],
    } as never as PendingUserInput;
    const broke = run("a", 1, { state: "ended", end: { kind: "crashed", reason: "" } });
    const work = stands({ "card-a": card([broke]) }, { userInputs: [asks] });
    expect(work.waits).toMatchObject({ optional: false });
    expect(hereOf(work, 0).work).toBe("waiting for them");
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | unseenSince === null → true
  it("VCH-UNSEEN: With no word from the work, it is told how it stood and since when nobody knows", () => {
    const { work } = hereOf(stands({ "card-a": card([A]) }), 200_000, 20_000);
    expect(work).toMatch(/^not known now.*3 min ago.*working/u);
  });

  const calls = (...steps: ReadonlyArray<readonly [step: string, toolName?: string]>) =>
    steps.map(([step, toolName = "Bash"], index): EngineLiveCall => ({
      id: `call-${index}`,
      startedAt: "1970-01-01T00:01:00.000Z",
      words: "cat /secret/path",
      step,
      toolName,
    }));

  // witness: packages/client-runtime/src/data/projections/engineWork.ts | stepOf(calls.at(-1)) → stepOf(calls.at(0))
  it("VCH-DOESNOW: Asked in the middle of a silent work, the voice knows the kind of its newest step and since when, and nothing of the step itself", () => {
    const at = (liveCalls: ReadonlyArray<EngineLiveCall>) =>
      hereOf(stands({ "card-a": card([A], { liveCalls }) }), 100_000).work;
    expect(at(calls(["edit"], ["command"]))).toBe(
      "working; right now running a command, for 40 s already",
    );
    expect(at(calls(["tool", "mcp__zerops__zerops_deploy"]))).toContain("deploying");
    expect(at(calls(["mcp", "secret_tool"]))).toContain("using a tool");
    expect(at([])).toBe("working; right now thinking or writing");
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | step: held ? null : work.step → step: work.step
  it("VCH-HELDNOSTEP: Work that waits for its person does nothing meanwhile", () => {
    const asks = {
      requestId: "now",
      turnId: null,
      createdAt: "",
      dismissible: false,
      questions: [{ id: "0", header: "", question: "Kam?", options: [] }],
    } as never as PendingUserInput;
    const cards = { "card-a": card([A], { liveCalls: calls(["tool"]) }) };
    expect(stands(cards, { userInputs: [asks] }).step).toBeNull();
  });
});
