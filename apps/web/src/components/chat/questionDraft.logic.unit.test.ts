import type { UserInputQuestion } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { askedKey, keptFilesFor } from "./questionDraft.logic";

const question = (id: string, words: string): UserInputQuestion => ({
  id,
  header: "Photo",
  question: words,
  options: [],
  multiSelect: false,
});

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
it("ANSWER-PHOTO-KEPT: a photo begun for a question is found again when the Mate asks the same one anew, and never lands in another; breaks: an answer loses its photo to an update, or carries another question's", () => {
  const asked = askedKey([question("0", "Which door is it?")]);
  const record = JSON.parse(JSON.stringify({ asked, files: [photo] })) as unknown;
  expect(keptFilesFor(record, askedKey([question("0", "Which door is it?")]))).toEqual([photo]);
  expect(keptFilesFor(record, askedKey([question("0", "Which lock is it?")]))).toEqual([]);
  expect(keptFilesFor({ asked }, asked)).toEqual([]);
});
