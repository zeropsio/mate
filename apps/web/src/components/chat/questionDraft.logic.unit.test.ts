// @vitest-environment happy-dom

import { EnvironmentId, ThreadId, type UserInputQuestion } from "@t3tools/contracts";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { useAttachmentUploadStore } from "../../lib/attachmentUploadQueue";
import { closeAccountLifetime, openAccountLifetime } from "../../zerops/accountLifetime";
import { readQuestionDraft, writeQuestionDraft } from "../../zerops/draftStorage";
import { askedKey, keptFilesFor, questionHead } from "./questionDraft.logic";
import { useQuestionAttachments } from "./useQuestionAttachments";

const question = (id: string, words: string): UserInputQuestion => ({
  id,
  header: "Photo",
  question: words,
  options: [],
  multiSelect: false,
});

const asks = (words: string, turnId = "turn-1") => ({ turnId, questions: [question("0", words)] });

const photo = {
  questionId: "0",
  type: "image" as const,
  id: "local-1",
  name: "IMG_1.jpeg",
  mimeType: "image/jpeg",
  sizeBytes: 1024,
  uploaded: { environmentId: "environment-1", attachmentId: "upload-1", uploadedAt: 1 },
};

// witness: apps/web/src/components/chat/questionDraft.logic.ts | kept?.asked === asked → kept !== null
it("CS-ANSWER-PHOTO-KEPT: A photo begun for a question is found again when the Mate asks the same one anew in its turn, and never lands in another, nor in the same words asked in a later turn; breaks: an answer loses its photo to an update, or carries another question's", () => {
  const asked = askedKey(asks("Which door is it?"));
  const record = JSON.parse(JSON.stringify({ asked, files: [photo] })) as unknown;
  expect(keptFilesFor(record, askedKey(asks("Which door is it?")))).toEqual([photo]);
  expect(keptFilesFor(record, askedKey(asks("Which lock is it?")))).toEqual([]);
  expect(keptFilesFor(record, askedKey(asks("Which door is it?", "turn-2")))).toEqual([]);
  expect(keptFilesFor({ asked }, asked)).toEqual([]);
});

// witness: apps/web/src/components/chat/useQuestionAttachments.ts | !ids.has(file.id) → ids.has(file.id)
it("CS-ANSWER-FILES: Removing a file or finishing an answer keeps files added in another tab", async () => {
  const environmentId = EnvironmentId.make(photo.uploaded.environmentId);
  const threadId = ThreadId.make("answer-files");
  const asked = askedKey(asks("Which door is it?"));
  const other = {
    ...photo,
    id: "local-2",
    uploaded: { ...photo.uploaded, attachmentId: "upload-2" },
  };
  let draft!: ReturnType<typeof useQuestionAttachments>;
  function Question() {
    draft = useQuestionAttachments({
      environmentId,
      threadId,
      asked,
      questionId: photo.questionId,
      onError: (message) => {
        throw new Error(message);
      },
    });
    return null;
  }
  const uploads = useAttachmentUploadStore.getState();
  openAccountLifetime("answer-files");
  try {
    for (const action of ["remove", "send"] as const) {
      const initial =
        action === "remove"
          ? [photo, other]
          : [{ ...photo, uploaded: { ...photo.uploaded, uploadedAt: Number.MAX_SAFE_INTEGER } }];
      writeQuestionDraft("files", environmentId, threadId, { asked, files: initial });
      const root = createRoot(document.createElement("div"));
      act(() => root.render(createElement(Question)));
      const { clear, remove, forResponse } = draft;
      if (action === "send") {
        expect(forResponse()?.[photo.questionId]?.[0]?.id).toBe(photo.uploaded.attachmentId);
        act(() => root.unmount());
      }
      const added = {
        ...photo,
        id: "local-3",
        uploaded: { ...photo.uploaded, attachmentId: "upload-3" },
      };
      writeQuestionDraft("files", environmentId, threadId, { asked, files: [initial[0], added] });
      if (action === "remove") {
        act(() => remove(photo.id));
        act(() => root.unmount());
      } else {
        clear();
      }
      expect(keptFilesFor(readQuestionDraft("files", environmentId, threadId), asked)).toEqual([
        added,
      ]);
    }
  } finally {
    writeQuestionDraft("files", environmentId, threadId, null);
    useAttachmentUploadStore.setState(uploads);
    await closeAccountLifetime();
  }
});

// witness: apps/web/src/components/chat/questionDraft.logic.ts |   answers ? → true ?
it('CS-QUESTION-WHOSE: A question\'s card tells the one who answers it that it waits for their answer, and a colleague reading along that it waits for an answer; breaks: a colleague reads "your answer" beside "Waiting for" somebody else, on a card they cannot answer', () => {
  expect(questionHead("Ana", true)).toBe("Ana waits for your answer");
  expect(questionHead("Ana", false)).toBe("Ana waits for an answer");
});
