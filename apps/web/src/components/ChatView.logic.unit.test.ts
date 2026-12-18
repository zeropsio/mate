import { EngineOperationFailed } from "@t3tools/client-runtime/data/fixtures";
import { OrchestrationDispatchCommandError } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";

import { composerWordsBack, queuedSendOutcome, wordsBackHere } from "./ChatView.logic";
import { INLINE_FILE_PLACEHOLDER } from "../lib/composerFiles";
import { INLINE_PICTURE_PLACEHOLDER, materializePicturePrompt } from "../lib/composerPictures";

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

// witness: apps/web/src/components/ChatView.logic.ts |       aim = back.about ?? null; →       if (back.about !== undefined) aim = back.about;
it("RPB-STOP-ORDER: Two messages a Stop took back return to the composer oldest first, after what the person typed, aimed where the newest one was aimed, at no Draft when it was aimed at none; a refused send goes back only into an empty composer; breaks: a Stop over a message aimed at Draft #7 and a newer one aimed at none leaves the composer aimed at #7", () => {
  const about = { kind: "change" as const, appId: "app-1", number: 7 };
  const plain = { messageId: "m1", text: "Fix the footer", withdrawn: true, attachments: [] };
  const aimed = {
    messageId: "m2",
    text: "Also the header",
    withdrawn: true,
    about,
    attachments: [],
  };
  const here = (back: ReadonlyArray<EngineWordsBack>, composerHolds = false) =>
    wordsBackHere({
      composerHolds,
      back,
      takenBackHere: new Set(back.map((message) => message.messageId)),
      sentHere: new Set(),
    });
  const both = here([plain, aimed]);
  expect(both?.aim).toEqual(about);
  expect(both?.withdrawn).toBe(true);
  expect(composerWordsBack(both?.items ?? [], new Set())).toBe("Fix the footer\n\nAlso the header");
  // The inverse order: the newest taken back was aimed at no Draft, so the composer is aimed at none.
  expect(here([aimed, plain])?.aim).toBeNull();
  // Taken once: the same answer read again changes nothing.
  const takenBackHere = new Set(["m1"]);
  wordsBackHere({ composerHolds: false, back: [plain], takenBackHere, sentHere: new Set() });
  expect(
    wordsBackHere({ composerHolds: false, back: [plain], takenBackHere, sentHere: new Set() }),
  ).toBeNull();
  const refused = [{ messageId: "m3", text: "Start work", withdrawn: false, attachments: [] }];
  expect(
    wordsBackHere({
      composerHolds: true,
      back: refused,
      takenBackHere: new Set(),
      sentHere: new Set(["m3"]),
    }),
  ).toBeNull();
  const refusedHere = wordsBackHere({
    composerHolds: false,
    back: refused,
    takenBackHere: new Set(),
    sentHere: new Set(["m3"]),
  });
  expect(refusedHere?.withdrawn).toBe(false);
  expect(refusedHere?.aim).toBeUndefined();
  expect(composerWordsBack(refusedHere?.items ?? [], new Set())).toBe("Start work");
});

// witness: apps/web/src/components/ChatView.logic.ts |               ...(image !== undefined && landed.has(image.id) ? [INLINE_PICTURE_PLACEHOLDER] : []), →               ...[],
it('RPB-STOP-ATTACH: A message a Stop took back brings its pictures and its file back to be read and attached anew, each at the place its label stood, the picture by its stored copy and its kept original left with the message; one that could not be read leaves its label with it; breaks: "Replace [Picture 1] with [Picture 2]" comes back with both pictures piled at the caret', () => {
  const attachments = [
    { type: "file", id: "t-notes", name: "notes.txt", mimeType: "text/plain", sizeBytes: 5 },
    {
      type: "image",
      id: "t-old",
      name: "old.png",
      mimeType: "image/png",
      sizeBytes: 9,
      asset: { id: "occ-old" },
    },
    { type: "file", id: "t-old-original", name: "old.png", mimeType: "image/png", sizeBytes: 20 },
    { type: "image", id: "t-new", name: "new.png", mimeType: "image/png", sizeBytes: 9 },
  ] as unknown as EngineWordsBack["attachments"];
  const here = wordsBackHere({
    composerHolds: false,
    back: [
      {
        messageId: "m1",
        text: "Replace\n[Picture 1]\nwith\n[Picture 2]\nsee\n[File 1]",
        withdrawn: true,
        attachments,
      },
    ],
    takenBackHere: new Set(["m1"]),
    sentHere: new Set(),
  });
  expect(here?.items[0]?.attachments.map((attachment) => attachment.resource)).toEqual([
    { _tag: "attachment", attachmentId: "t-notes", fileName: "notes.txt", mimeType: "text/plain" },
    {
      _tag: "attachment",
      attachmentId: "t-old",
      fileName: "old.png",
      mimeType: "image/png",
      occurrenceId: "occ-old",
    },
    { _tag: "attachment", attachmentId: "t-new", fileName: "new.png", mimeType: "image/png" },
  ]);
  const items = here?.items ?? [];
  const P = INLINE_PICTURE_PLACEHOLDER;
  const F = INLINE_FILE_PLACEHOLDER;
  expect(composerWordsBack(items, new Set(["t-notes", "t-old", "t-new"]))).toBe(
    `Replace\n${P}\nwith\n${P}\nsee\n${F}`,
  );
  // Sent again, each picture's label stands where it stood.
  expect(
    materializePicturePrompt(
      composerWordsBack(items, new Set(["t-notes", "t-old", "t-new"])),
      [{}, {}],
      [{}],
    ),
  ).toBe("Replace\n[Picture 1]\nwith\n[Picture 2]\nsee\n[File 1]");
  // The first picture could not be read: its label goes, and the second is the only one placed.
  expect(composerWordsBack(items, new Set(["t-notes", "t-new"]))).toBe(
    `Replace\nwith\n${P}\nsee\n${F}`,
  );
});
