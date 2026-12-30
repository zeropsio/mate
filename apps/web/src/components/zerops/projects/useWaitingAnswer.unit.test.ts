// @vitest-environment happy-dom

import type { PendingUserInput } from "@t3tools/client-runtime/pending-requests";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ApprovalRequestId, EnvironmentId, ThreadId } from "@t3tools/contracts";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { askedKey } from "~/components/chat/questionDraft.logic";
import { useComposerDraftStore } from "~/composerDraftStore";
import { openAccountLifetime } from "~/zerops/accountLifetime";
import { readQuestionDraft, writeQuestionDraft } from "~/zerops/draftStorage";

import { useWaitingQuestion } from "./useWaitingAnswer";

type Question = ReturnType<typeof useWaitingQuestion>;

/** The question of one conversation as its row under Needs you answers it, its Mate taking it or never saying so. */
async function answerIn(
  thread: string,
  asks: PendingUserInput["questions"],
  steps: (question: () => Question, press: (what: () => void) => Promise<void>) => Promise<void>,
  taken = true,
): Promise<{
  readonly sent: ReadonlyArray<unknown>;
  readonly draft: string;
}> {
  const environmentId = EnvironmentId.make("mate");
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(thread));
  const asked = {
    requestId: ApprovalRequestId.make(`ask-${thread}`),
    turnId: null,
    createdAt: "2026-01-01T08:00:00.000Z",
    questions: asks,
  } as unknown as PendingUserInput;
  const sent: unknown[] = [];
  const write = {
    act: { view: { busy: false }, which: null },
    answerAll: (
      _requestId: string,
      answers: unknown,
      onDone?: () => void,
      _which?: string,
      _onGoing?: unknown,
      attachments?: unknown,
    ) => {
      sent.push(attachments ? { answers, attachments } : answers);
      if (taken) onDone?.();
      return true;
    },
  } as unknown as Parameters<typeof useWaitingQuestion>[0]["write"];
  let question!: Question;
  function Row() {
    question = useWaitingQuestion({ asked, closed: false, threadRef, write });
    return null;
  }
  const flag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  try {
    const root = createRoot(document.createElement("div"));
    await act(() => root.render(createElement(Row)));
    await steps(
      () => question,
      (what) => act(async () => what()),
    );
    await act(() => root.unmount());
  } finally {
    if (flag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", flag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
  return {
    sent,
    draft: useComposerDraftStore.getState().getComposerDraft(threadRef)?.prompt ?? "",
  };
}

const ask = (id: string) => ({
  id,
  header: id,
  question: `Which ${id}?`,
  options: [
    { label: "Prague", description: "" },
    { label: "Vienna", description: "" },
  ],
});

// witness: apps/web/src/components/zerops/projects/useWaitingAnswer.ts | draftsWithAttachments(questions, drafts, files) → drafts
it("ARR-NEEDSFILES: A file attached in chat can answer its question alone in Needs you, and a failed upload blocks Send", async () => {
  openAccountLifetime("needs-you-files");
  const region = ask("region");
  const file = { type: "file", name: "map.pdf", mimeType: "application/pdf", sizeBytes: 512 };
  const fresh = Number.MAX_SAFE_INTEGER;
  for (const { thread, questions, uploadedAt, ready, taken } of [
    { thread: "file", questions: [region], uploadedAt: fresh, ready: true, taken: true },
    { thread: "waiting", questions: [region], uploadedAt: fresh, ready: true, taken: false },
    { thread: "expired", questions: [region], uploadedAt: 0, ready: false, taken: false },
    {
      thread: "missing",
      questions: [region, ask("plan")],
      uploadedAt: fresh,
      ready: false,
      taken: false,
    },
  ]) {
    const saved = {
      asked: askedKey({ turnId: null, questions }),
      files: [
        {
          ...file,
          id: thread,
          questionId: region.id,
          uploaded: { environmentId: "mate", attachmentId: "upload", uploadedAt },
        },
      ],
    };
    writeQuestionDraft("files", "mate", thread, saved);
    const { sent } = await answerIn(
      thread,
      questions,
      async (question, press) => {
        if (thread === "expired") await press(() => question().type(region, "See map"));
        expect(question().ready).toBe(ready);
        await press(() => question().submit());
      },
      taken,
    );
    expect(readQuestionDraft("files", "mate", thread)).toEqual(taken ? null : saved);
    expect(sent).toEqual(
      ready
        ? [{ answers: { region: "" }, attachments: { region: [{ ...file, id: "upload" }] } }]
        : [],
    );
  }
});

// witness: apps/web/src/components/zerops/projects/useWaitingAnswer.ts |       carryTypedAnswerToDraft(threadRef, draft.typedAnswer(requestId, question.id)); →
it("ARR-NEEDSTYPED: What was typed into a question under Needs you goes to its conversation's draft when a choice takes its place, whether or not the Mate says it took the answer; breaks: a paragraph written on a phone is gone with one tap on a choice", async () => {
  openAccountLifetime("needs-you-typed");
  const [region, plan] = [ask("region"), ask("plan")];
  const together = await answerIn("together", [region, plan], async (question, press) => {
    await press(() => question().type(region, "Near our people in Brno."));
    await press(() => question().pick(region, "Vienna"));
    expect(question().typed(region)).toBe("");
    await press(() => question().pick(region, "Prague"));
  });
  expect(together).toEqual({ sent: [], draft: "Near our people in Brno." });

  for (const taken of [true, false]) {
    const atOnce = await answerIn(
      `at-once-${taken}`,
      [region],
      async (question, press) => {
        await press(() => question().type(region, "Near our people."));
        await press(() => question().pick(region, "Vienna"));
        // Not known to be taken, the same choice is pressed again.
        if (!taken) await press(() => question().pick(region, "Vienna"));
      },
      taken,
    );
    expect(atOnce).toEqual({
      sent: taken ? [{ region: "Vienna" }] : [{ region: "Vienna" }, { region: "Vienna" }],
      draft: "Near our people.",
    });
  }
});
