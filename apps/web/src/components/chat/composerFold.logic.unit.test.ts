import { expect, it } from "vite-plus/test";
import { composerFolded, composerFoldsOnBlur, foldedComposerEnd } from "./composerFold.logic";

// witness: apps/web/src/components/chat/composerFold.logic.ts | !at.opening && !at.picking → !at.opening
it("CS39: A phone's composer stays open while its file picker is open, though the picker took focus from it, and folds on a blur once the picker closed; breaks: on an iPhone a picked picture is never attached, the folded composer having dropped the picker's input", () => {
  const blur = { phone: true, opening: false, focusWithin: false };
  expect(composerFoldsOnBlur({ ...blur, picking: true })).toBe(false);
  expect(composerFoldsOnBlur({ ...blur, picking: false })).toBe(true);
});

// witness: apps/web/src/components/chat/composerFold.logic.ts | at.running || at.backgroundWork || at.sending → at.sending
it("CS-FOLDEDSTOP: A phone's folded composer carries Stop while the Mate works or its background work runs, and Send otherwise; breaks: a person on a phone sees a dead Send arrow and no way to stop the Mate", () => {
  const still = { chat: true, running: false, backgroundWork: false, sending: false };
  expect(foldedComposerEnd({ ...still, running: true })).toBe("work");
  expect(foldedComposerEnd({ ...still, backgroundWork: true })).toBe("work");
  expect(foldedComposerEnd(still)).toBe("send");
  expect(foldedComposerEnd({ ...still, chat: false, running: true })).toBe("send");
});

// witness: apps/web/src/components/chat/composerFold.logic.ts | at.running || at.backgroundWork || at.sending → at.running || at.backgroundWork
it("CS-FOLDEDSENDING: A phone's folded composer shows a pressed send still on its way; breaks: a waiting message reads as one never sent", () => {
  const still = { chat: true, running: false, backgroundWork: false };
  expect(foldedComposerEnd({ ...still, sending: true })).toBe("work");
  expect(foldedComposerEnd({ ...still, sending: false })).toBe("send");
});

// witness: apps/web/src/components/chat/composerFold.logic.ts | !at.focused && !at.taskWritten → !at.focused
it("CS-TASKSTAYSOPEN: A phone's composer with a task written in it stays open when focus leaves it; breaks: the folded row's Send gives the Mate a half-written task as a message, without its title", () => {
  const left = { phone: true, heldOpen: false, focused: false };
  expect(composerFolded({ ...left, taskWritten: true })).toBe(false);
  expect(composerFolded({ ...left, taskWritten: false })).toBe(true);
  expect(composerFolded({ ...left, phone: false, taskWritten: false })).toBe(false);
});
