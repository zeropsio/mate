import { expect, it } from "vite-plus/test";
import {
  attachmentDestination,
  attachmentRefusal,
  attachmentSendBlock,
  attachmentsLand,
} from "./attachments.ts";
import type { ComposerWaits } from "./facts.ts";

const noWaits: ComposerWaits = {
  approval: false,
  questions: false,
  answering: false,
  openQuestion: "none",
};

// witness: packages/client-runtime/src/zerops/composer/attachments.ts | waits.questions ? → waits.answering ?
it("CP22: While a question waits, a picture is not added to the draft message", () => {
  expect(attachmentRefusal({ ...noWaits, questions: true })).toBe("question-waits");
});

// witness: packages/client-runtime/src/zerops/composer/attachments.ts | input.picturesBlock ?? input.uploadBlock → input.uploadBlock ?? input.picturesBlock
it("CP25: A picture still preparing takes precedence over an unfinished upload when holding a send", () => {
  expect(attachmentSendBlock({ picturesBlock: "preparing", uploadBlock: "upload" })).toBe(
    "preparing",
  );
  expect(attachmentSendBlock({ picturesBlock: null, uploadBlock: "upload" })).toBe("upload");
  expect(attachmentSendBlock({ picturesBlock: null, uploadBlock: null })).toBeNull();
});

// witness: packages/client-runtime/src/zerops/composer/attachments.ts | return "answer"; → return "message";
it("CP26: A file attached while a question takes an answer in the person's own words goes with the answer, not into the draft message", () => {
  expect(
    attachmentDestination({
      ...noWaits,
      questions: true,
      answering: true,
      openQuestion: "own-words",
    }),
  ).toBe("answer");
  expect(attachmentDestination(noWaits)).toBe("message");
});

// witness: packages/client-runtime/src/zerops/composer/attachments.ts | return "nowhere"; → return "answer";
it("CP27: A file attached while a question takes only a listed choice goes nowhere", () => {
  expect(
    attachmentDestination({
      ...noWaits,
      questions: true,
      answering: true,
      openQuestion: "choice-only",
    }),
  ).toBe("nowhere");
});

// witness: packages/client-runtime/src/zerops/composer/attachments.ts | "message" && attachmentRefusal(waits) === null → "message"
it("CP-SHAREWAITS: Files shared to the app wait while a question waits, and land in the message, also under an approval; breaks: a photo shared to a Mate that asks a question is refused, or goes into an answer that forgets it", () => {
  expect(attachmentsLand(noWaits)).toBe(true);
  expect(attachmentsLand({ ...noWaits, approval: true })).toBe(true);
  expect(attachmentsLand({ ...noWaits, questions: true })).toBe(false);
  const answering = { ...noWaits, questions: true, answering: true };
  expect(attachmentsLand({ ...answering, openQuestion: "own-words" })).toBe(false);
  expect(attachmentsLand({ ...answering, openQuestion: "choice-only" })).toBe(false);
});
