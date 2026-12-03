import { expect, it } from "vite-plus/test";
import {
  compactRefusal,
  composerTop,
  type ComposerTopPlace,
  composerInputClosed,
  editorHolds,
  insertionRefused,
  sendRefusal,
} from "./pending.ts";

const noWaits = {
  approval: false,
  questions: false,
  answering: false,
  openQuestion: "none",
} as const;

// witness: packages/client-runtime/src/zerops/composer/pending.ts | if (waits.approval) → if (!waits.approval)
it("CP16: Under an approval the editor holds nothing and under a question it holds the answer, never the draft's words", () => {
  expect(editorHolds({ ...noWaits, approval: true, answering: true })).toBe("nothing");
  expect(editorHolds({ ...noWaits, answering: true })).toBe("answer");
  expect(editorHolds(noWaits)).toBe("draft");
});

// witness: packages/client-runtime/src/zerops/composer/pending.ts |         COMPOSER_TOP_PLACES.indexOf(left.place) - COMPOSER_TOP_PLACES.indexOf(right.place), →         0,
it("CP48: Everything that waits stands at the composer's top at once, top to bottom: the ask the Mate's turn stopped on, the other open asks, the crew's run, the Board proposals, and the changes nearest the editor; breaks: an ask or a proposal takes the changes' place, or the order follows what arrived last", () => {
  const item = (key: string, place: ComposerTopPlace) => ({
    key,
    place,
    waits: true,
    cardInView: false,
  });
  expect(
    composerTop([
      item("changes", "changes"),
      item("board", "proposals"),
      item("crew", "crew"),
      item("value", "ask"),
      item("approval", "turn"),
      item("sign-in", "ask"),
    ]).map(({ key }) => key),
  ).toEqual(["approval", "value", "sign-in", "crew", "board", "changes"]);
});

// witness: packages/client-runtime/src/zerops/composer/pending.ts |     .filter((item) => item.waits) →     .filter((item) => item.waits && !item.cardInView)
it("CP49: An item whose card is in view in the conversation keeps its place at the composer's top, only lit, and an item leaves only once what it stands for no longer waits; breaks: scrolling a card into view takes its item away, so the stack changes as the person reads", () => {
  expect(
    composerTop([
      { key: "changes", place: "changes", waits: true, cardInView: true },
      { key: "board", place: "proposals", waits: true, cardInView: false },
      { key: "crew", place: "crew", waits: false, cardInView: false },
    ]),
  ).toEqual([
    { key: "board", place: "proposals", inView: false },
    { key: "changes", place: "changes", inView: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/composer/pending.ts | facts.waits.openQuestion === "choice-only" → facts.waits.openQuestion === "own-words"
it("CP18: A question that takes only a listed choice closes the editor and the paperclip; one that takes the person's own words closes neither", () => {
  const choice = {
    connecting: false,
    projectMissing: false,
    waits: { ...noWaits, openQuestion: "choice-only" },
  } as const;
  const words = { ...choice, waits: { ...noWaits, openQuestion: "own-words" } } as const;
  expect(composerInputClosed("editor", choice)).toBe(true);
  expect(composerInputClosed("paperclip", choice)).toBe(true);
  expect(composerInputClosed("editor", words)).toBe(false);
  expect(composerInputClosed("paperclip", words)).toBe(false);
});

// witness: packages/client-runtime/src/zerops/composer/pending.ts | facts.waits.questions || facts.projectMissing → facts.projectMissing
it("CP19: Text is not inserted into the draft while an approval or a question waits", () => {
  const facts = { connecting: false, projectMissing: false, waits: noWaits };
  expect(insertionRefused({ ...facts, waits: { ...noWaits, questions: true } })).toBe(true);
  expect(insertionRefused({ ...facts, waits: { ...noWaits, approval: true } })).toBe(true);
  expect(insertionRefused(facts)).toBe(false);
});

// witness: packages/client-runtime/src/zerops/composer/pending.ts | return input.compressing ? → return !input.compressing ?
it("CP20: A send while a pasted image is still compressing is refused and says so; a held send is refused without that word", () => {
  const input = { providerPicked: true, sendBlocked: false, compressing: true };
  expect(sendRefusal(input)).toBe("compressing");
  expect(sendRefusal({ ...input, sendBlocked: true })).toBe("blocked");
  expect(sendRefusal({ ...input, providerPicked: false, compressing: false })).toBe("blocked");
  expect(sendRefusal({ ...input, compressing: false })).toBeNull();
});

// witness: packages/client-runtime/src/zerops/composer/pending.ts | input.running || → false ||
it("CP21: Compaction is refused while a question or an approval waits or the Mate's turn runs", () => {
  const clear = {
    compactDisabled: false,
    providerPicked: true,
    waits: noWaits,
    running: false,
    sendBusy: false,
    connecting: false,
    threadOpen: true,
    compressing: false,
  };
  expect(compactRefusal(clear)).toBeNull();
  expect(compactRefusal({ ...clear, waits: { ...noWaits, questions: true } })).toBe("blocked");
  expect(compactRefusal({ ...clear, waits: { ...noWaits, approval: true } })).toBe("blocked");
  expect(compactRefusal({ ...clear, running: true })).toBe("blocked");
  expect(compactRefusal({ ...clear, compressing: true })).toBe("compressing");
});
