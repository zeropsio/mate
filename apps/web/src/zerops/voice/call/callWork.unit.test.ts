import { describe, expect, it } from "vite-plus/test";

import { MessageId, VOICE_CALL_FACT_MAX_CHARS } from "@t3tools/contracts";

import type { EngineRunCard } from "@t3tools/client-runtime/data";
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
      cards: {},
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
      cards: {},
      approvals: [],
      userInputs: [],
    });
    expect(messages.map(({ text }) => text)).toEqual(["Zmenši nadpis."]);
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
) => workNow({ mateName: "Nova", messages, cards, approvals: [], userInputs });

describe("which work a call takes for the one that runs", () => {
  const A = run("a", 1, { state: "running" });
  const queued = run("b", 2, { state: "queued", startedAt: null });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | run.state === "queued" ? !busy : → run.state === "queued" ? true :
  it("VCH-QUEUED: A message waiting behind the running work is not the work that runs", () => {
    const messages = [note("n", "Kontroluju platbu.", "card-a")];
    const work = stands({ "card-a": card([A]), "card-b": card([queued]) }, { messages });
    expect(lastRun(work)?.card).toBe("card-a");
    expect(hereOf(work, 0).last_remark).toBe("Kontroluju platbu.");
    // Alone, it is the work being taken up.
    expect(lastRun(stands({ "card-b": card([queued]) }))?.on).toBe(true);
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | run.startedAt !== null || run.end?.kind !== "stopped" → true
  it("VCH-WITHDRAWN: A message taken back before its turn stops no work", () => {
    const back = run("b", 2, {
      state: "ended",
      startedAt: null,
      end: { kind: "stopped", by: { kind: "person", subject: "" } },
    });
    const work = stands({ "card-a": card([A]), "card-b": card([back]) });
    expect(lastRun(work)).toMatchObject({ card: "card-a", on: true });
    expect(hereOf(work, 0).work).toBe("working");
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | !on && end?.kind === "completed" ? → !on ?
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
      work: "working",
      question: { text: "later", work_goes_on_meanwhile: true },
    });
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | unseenSince === null → true
  it("VCH-UNSEEN: With no word from the work, it is told how it stood and since when nobody knows", () => {
    const { work } = hereOf(stands({ "card-a": card([A]) }), 200_000, 20_000);
    expect(work).toMatch(/^not known now.*3 min ago.*working$/u);
  });
});
