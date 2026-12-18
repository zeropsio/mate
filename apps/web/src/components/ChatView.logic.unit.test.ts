import { EngineOperationFailed } from "@t3tools/client-runtime/data/fixtures";
import { OrchestrationDispatchCommandError } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";

import { composerWithWordsBack, queuedSendOutcome } from "./ChatView.logic";

/** A send the engine refused with its code, as a queued send's failure carries it. */
const refused = (code: string, message: string) => ({
  kind: "error" as const,
  error: new OrchestrationDispatchCommandError({
    message,
    cause: new EngineOperationFailed({ outcome: "refused", message, code }),
  }),
});

// witness: apps/web/src/zerops/sendRefusal.ts |   return code !== null && TOO_LATE.has(code); →   return false;
it("RPB-STALEPRESS: A queued Try again or Continue the engine refuses as too late (a run already went on with the run that broke off, or newer work came after it) is dropped with the engine's words, while any other refusal is held for the person to retry; breaks: a stale Continue sits in the queue as Didn't send, and each retry is refused again", () => {
  expect(queuedSendOutcome(refused("run-continued", "It already went on."), 0)).toEqual({
    action: "drop",
    reason: "It already went on.",
  });
  expect(queuedSendOutcome(refused("nothing-to-continue", "Newer work came after it."), 0)).toEqual(
    { action: "drop", reason: "Newer work came after it." },
  );
  expect(queuedSendOutcome(refused("run-ended", "That turn is over."), 0)).toEqual({
    action: "hold",
    reason: "That turn is over.",
  });
});

// witness: apps/web/src/components/ChatView.logic.ts | : `${text.trimEnd()}\n\n${parts.words}`; → : `${parts.words}\n\n${text.trimEnd()}`;
it("RPB-STOP-ORDER: Two messages a Stop took back return to the composer oldest first, after what the person typed, with the newest one's Draft aimed again; a refused send goes back only into an empty composer; breaks: the composer reads the second message above the first", () => {
  const about = { kind: "change" as const, appId: "app-1", number: 7 };
  const back = [
    { messageId: "m1", text: "Fix the footer", withdrawn: true, attachments: [] },
    { messageId: "m2", text: "Also the header", withdrawn: true, about, attachments: [] },
  ];
  expect(
    composerWithWordsBack({
      prompt: "",
      back,
      takenBackHere: new Set(["m1", "m2"]),
      sentHere: new Set(),
    }),
  ).toEqual({ text: "Fix the footer\n\nAlso the header", withdrawn: true, about });
  expect(
    composerWithWordsBack({
      prompt: "and the logo\n",
      back,
      takenBackHere: new Set(["m1", "m2"]),
      sentHere: new Set(),
    })?.text,
  ).toBe("and the logo\n\nFix the footer\n\nAlso the header");
  // Taken once: the same answer read again changes nothing.
  const takenBackHere = new Set(["m1"]);
  composerWithWordsBack({ prompt: "", back, takenBackHere, sentHere: new Set() });
  expect(
    composerWithWordsBack({ prompt: "", back, takenBackHere, sentHere: new Set() }),
  ).toBeNull();
  const refused = [{ messageId: "m3", text: "Start work", withdrawn: false, attachments: [] }];
  expect(
    composerWithWordsBack({
      prompt: "typed",
      back: refused,
      takenBackHere: new Set(),
      sentHere: new Set(["m3"]),
    }),
  ).toBeNull();
  expect(
    composerWithWordsBack({
      prompt: "",
      back: refused,
      takenBackHere: new Set(),
      sentHere: new Set(["m3"]),
    }),
  ).toEqual({ text: "Start work", withdrawn: false });
});

// witness: apps/web/src/components/ChatView.logic.ts |     words: pictureWords(back.text, images, kept.length - images), →     words: back.text,
it('RPB-STOP-ATTACH: A message a Stop took back brings its picture and its file back with its words, to be read and attached anew, the picture by its stored copy and its kept original left with the message, and the words without the labels the send wrote for them; breaks: the composer gets "[Picture 1]" and "[File 1]" as words beside the attachments that come back', () => {
  const attachments = [
    { type: "file", id: "t-notes", name: "notes.txt", mimeType: "text/plain", sizeBytes: 5 },
    {
      type: "image",
      id: "t-shot",
      name: "shot.png",
      mimeType: "image/png",
      sizeBytes: 9,
      asset: { id: "occ-shot" },
    },
    { type: "file", id: "t-shot-original", name: "shot.png", mimeType: "image/png", sizeBytes: 20 },
  ] as unknown as EngineWordsBack["attachments"];
  const restored = composerWithWordsBack({
    prompt: "",
    back: [
      {
        messageId: "m1",
        text: "Look at this\n[File 1]\n[Picture 1]\nthe footer",
        withdrawn: true,
        attachments,
      },
    ],
    takenBackHere: new Set(["m1"]),
    sentHere: new Set(),
  });
  expect(restored?.text).toBe("Look at this\nthe footer");
  expect(restored?.attachments?.map((attachment) => attachment.resource)).toEqual([
    { _tag: "attachment", attachmentId: "t-notes", fileName: "notes.txt", mimeType: "text/plain" },
    {
      _tag: "attachment",
      attachmentId: "t-shot",
      fileName: "shot.png",
      mimeType: "image/png",
      occurrenceId: "occ-shot",
    },
  ]);
});
