// @vitest-environment happy-dom

import { EnvironmentId, ThreadId, type UserInputQuestion } from "@t3tools/contracts";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import {
  releaseAttachmentUploads,
  useAttachmentUploadStore,
} from "../../lib/attachmentUploadQueue";
import { closeAccountLifetime, openAccountLifetime } from "../../zerops/accountLifetime";
import { readQuestionDraft, writeQuestionDraft } from "../../zerops/draftStorage";
import { ComposerQuestionAttachments } from "./ComposerQuestionAttachments";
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

// witness: apps/web/src/components/chat/ComposerQuestionAttachments.tsx | <span style={{ overflowWrap: "anywhere" }}> → <span>
it("CS-ANSWER-FILENAME: A long filename wraps so Remove stays visible on a phone", () => {
  for (const type of ["image", "file"] as const) {
    const name = `${"W".repeat(120)}.jpeg`;
    const entries = [{ questionId: "0", attachment: { ...photo, type, name, file: null } }];
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      createElement(ComposerQuestionAttachments, {
        questionAttachments: {
          current: entries,
          entries,
          pending: 0,
          blocked: true,
          uploads: {},
          add: async () => {},
          remove: () => {},
          retry: () => {},
          forResponse: () => null,
          clear: () => {},
        },
      }),
    );
    const label = Array.from(host.querySelectorAll("span")).find(
      (span) => span.textContent === name,
    );
    expect(label?.style.getPropertyValue("overflow-wrap")).toBe("anywhere");
    expect(host.querySelector("button")?.getAttribute("aria-label")).toBe(
      `Remove ${name} from this answer`,
    );
  }
});

function questionPage(environmentId: EnvironmentId, threadId: ThreadId, asked: string) {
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
  return { Question, read: () => draft };
}

async function reopenAnswer(scenario: "in order" | "second first" | "full") {
  const environmentId = EnvironmentId.make(photo.uploaded.environmentId);
  const threadId = ThreadId.make("answer-uploads");
  const asked = askedKey(asks("Which door is it?"));
  const uploads = useAttachmentUploadStore.getState();
  const { Question, read } = questionPage(environmentId, threadId, asked);
  const root = createRoot(document.createElement("div"));
  const selected: string[] = [];
  function finish(index: number) {
    const id = selected[index]!;
    act(() => {
      useAttachmentUploadStore.setState(({ uploadsByImageId }) => ({
        uploadsByImageId: {
          ...uploadsByImageId,
          [id]: { status: "ready" as const, environmentId, attachmentId: `picture-${index}` },
        },
      }));
    });
  }
  openAccountLifetime("answer-uploads");
  try {
    writeQuestionDraft("files", environmentId, threadId, { asked, files: [photo] });
    act(() => root.render(createElement(Question)));
    const names = scenario === "full" ? ["before.jpeg"] : ["before.jpeg", "after.jpeg"];
    const files = names.map((name) => new File(["image"], name, { type: photo.mimeType }));
    await act(() => read().add(files));
    selected.push(
      ...read()
        .entries.slice(1)
        .map(({ attachment }) => attachment.id),
    );
    if (scenario === "full") {
      const storage = window.localStorage;
      const original = Object.getOwnPropertyDescriptor(window, "localStorage");
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        value: {
          getItem: storage.getItem.bind(storage),
          setItem() {
            throw Object.assign(new Error("Full"), { name: "QuotaExceededError" });
          },
        },
      });
      try {
        finish(0);
      } finally {
        if (original) Object.defineProperty(window, "localStorage", original);
        else Reflect.deleteProperty(window, "localStorage");
      }
      act(() => read().remove(photo.id));
    } else {
      finish(scenario === "second first" ? 1 : 0);
      const kept = keptFilesFor(readQuestionDraft("files", environmentId, threadId), asked);
      const other = {
        ...photo,
        id: "other",
        name: "other.jpeg",
        uploaded: { ...photo.uploaded, uploadedAt: Number.MAX_SAFE_INTEGER },
      };
      writeQuestionDraft("files", environmentId, threadId, { asked, files: [kept[1], other] });
      finish(scenario === "second first" ? 0 : 1);
    }
    act(() => root.render(null));
    useAttachmentUploadStore.setState(uploads);
    releaseAttachmentUploads(selected.map((id) => ({ id })));
    act(() => root.render(createElement(Question)));
    return read()
      .forResponse()
      ?.[photo.questionId]?.map((file) => file.name);
  } finally {
    act(() => root.unmount());
    writeQuestionDraft("files", environmentId, threadId, null);
    useAttachmentUploadStore.setState(uploads);
    await closeAccountLifetime();
  }
}

// witness: apps/web/src/components/chat/useQuestionAttachments.ts | next < 0 ? files.length : next → files.length
it("CS-ANSWER-ORDER: Reopening an answer keeps selection order and edits from another tab", async () => {
  for (const scenario of ["in order", "second first"] as const) {
    const names = await reopenAnswer(scenario);
    expect(names).toContain("other.jpeg");
    expect(names?.filter((name) => name !== "other.jpeg")).toEqual(["before.jpeg", "after.jpeg"]);
  }
});

// witness: apps/web/src/components/chat/useQuestionAttachments.ts | if (writeQuestionDraft("files", environmentId, threadId, { asked, files })) → if (writeQuestionDraft("files", environmentId, threadId, { asked, files }) !== undefined)
it("CS-ANSWER-RETRY: Removing an older photo saves a ready photo that did not fit before", async () => {
  expect(await reopenAnswer("full")).toEqual(["before.jpeg"]);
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
  const { Question, read } = questionPage(environmentId, threadId, asked);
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
      const { clear, remove, forResponse } = read();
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
