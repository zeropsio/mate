import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { useComposerDraftStore, type ComposerImageAttachment } from "./composerDraftStore";
import { createMemoryStorage } from "./lib/storage";
import { closeAccountLifetime, openAccountLifetime } from "./zerops/accountLifetime";
import {
  beginPictureReads,
  heldSendStep,
  holdSend,
  picturesBeingRead,
  takeHeldSend,
  type HeldSend,
} from "./composerHeldSends";

const drafts = useComposerDraftStore.getState;
const environmentId = EnvironmentId.make("mate");
let threads = 0;
const conversation = () => scopeThreadRef(environmentId, ThreadId.make(`held-send-${++threads}`));
const PRESS: HeldSend = { intent: "foreground", settingsKey: null };

const picture = (id: string): ComposerImageAttachment => ({
  type: "image",
  id,
  name: `${id}.png`,
  mimeType: "image/png",
  sizeBytes: 1,
  previewUrl: `blob:${id}`,
  file: new File(["1"], `${id}.png`, { type: "image/png" }),
});

/** A conversation whose person wrote words and pressed Send while it could not go. */
const pressed = (send: HeldSend = PRESS) => {
  const target = conversation();
  drafts().setPrompt(target, "Fix the header");
  holdSend(target, send);
  return target;
};

// A page of its own, as the product always has: the account's close writes the drafts' waiting save
// there, never into whatever test runs next.
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeEach(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage: createMemoryStorage() }),
  });
  openAccountLifetime("held-sends");
});
afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

// The table of the decision: what a waiting send does in each state its composer can stand in.
const OPENING = {
  held: PRESS,
  answering: false,
  uploadFailed: false,
  pressWaits: false,
  attachmentsWait: false,
  settingsKey: "opus",
  blocked: false,
};
const ASKED_AS_OPUS: HeldSend = { intent: "foreground", settingsKey: "opus" };
const STATES: ReadonlyArray<{
  readonly state: string;
  readonly facts: Partial<Parameters<typeof heldSendStep>[0]>;
  readonly step: "wait" | "go" | "take-back";
}> = [
  {
    state: "the page still opens or its link is on the way",
    facts: { pressWaits: true },
    step: "wait",
  },
  {
    state: "the page still opens and shows a refusal that may not stand",
    facts: { pressWaits: true, blocked: true },
    step: "wait",
  },
  { state: "the link is open and the conversation read", facts: {}, step: "go" },
  { state: "its pictures are still going up", facts: { attachmentsWait: true }, step: "wait" },
  {
    state: "its pictures are going up and hold Send themselves",
    facts: { attachmentsWait: true, blocked: true },
    step: "wait",
  },
  {
    state: "its pictures are up, the model as pressed",
    facts: { held: ASKED_AS_OPUS },
    step: "go",
  },
  {
    state: "a new view of the conversation has not read its model yet",
    facts: { held: ASKED_AS_OPUS, settingsKey: "guess", pressWaits: true },
    step: "wait",
  },
  {
    state: "the person picked another model",
    facts: { held: ASKED_AS_OPUS, settingsKey: "sonnet" },
    step: "take-back",
  },
  {
    state: "an upload failed",
    facts: { uploadFailed: true, pressWaits: true },
    step: "take-back",
  },
  {
    state: "a question took the composer",
    facts: { answering: true, pressWaits: true },
    step: "take-back",
  },
  { state: "the agent has to be signed in first", facts: { blocked: true }, step: "take-back" },
];

const WHAT_IT_DOES = { wait: "waits on", go: "goes", "take-back": "is the person's again" };

// witness: apps/web/src/composerHeldSends.ts | if (input.pressWaits) return "wait"; → if (input.pressWaits && !input.blocked) return "wait";
it("RP-WAITINGSENDSTATES: A send that waits goes, waits on or is the person's again as its composer stands; breaks: a press while the page opens is dropped, or goes with another model", () => {
  const table = STATES.map(
    ({ state, facts }) => `${state}: ${WHAT_IT_DOES[heldSendStep({ ...OPENING, ...facts })]}`,
  );
  expect(table).toEqual(STATES.map(({ state, step }) => `${state}: ${WHAT_IT_DOES[step]}`));
});

// What happens to the draft while no composer need be on the page: does the send still stand?
const EVENTS: ReadonlyArray<{
  readonly event: string;
  readonly happens: (target: ReturnType<typeof conversation>) => void;
  readonly stands: boolean;
}> = [
  { event: "the page is replaced and drawn again", happens: () => {}, stands: true },
  {
    event: "another conversation's words are edited",
    happens: () => drafts().setPrompt(conversation(), "Other words"),
    stands: true,
  },
  {
    event: "the same words are written again by a new view",
    happens: (target) => drafts().setPrompt(target, "Fix the header"),
    stands: true,
  },
  {
    event: "a picture it waits for lands",
    happens: (target) => drafts().addImage(target, picture("landed")),
    stands: true,
  },
  {
    event: "the person edits the words",
    happens: (target) => drafts().setPrompt(target, "Fix the footer"),
    stands: false,
  },
  {
    event: "the words went from another tab",
    happens: (target) => drafts().setPrompt(target, ""),
    stands: false,
  },
  {
    event: "the person takes a picture out",
    happens: (target) => drafts().removeImage(target, "before"),
    stands: false,
  },
  {
    event: "the composer is aimed at another Draft",
    happens: (target) =>
      drafts().aimComposer(target, { number: 12 } as Parameters<
        ReturnType<typeof drafts>["aimComposer"]
      >[1]),
    stands: false,
  },
  {
    event: "a comment on the code joins it",
    happens: (target) =>
      drafts().addReviewComment(target, {
        id: "comment",
        sectionId: "section",
        sectionTitle: "Changes",
        filePath: "header.css",
        startIndex: 0,
        endIndex: 0,
        rangeLabel: "1",
        text: "Smaller",
        diff: "",
      }),
    stands: false,
  },
  {
    event: "the account closes",
    happens: () => void closeAccountLifetime(),
    stands: false,
  },
];

// witness: apps/web/src/composerHeldSends.ts | return !landed && (after?.prompt ?? "") !== (before?.prompt ?? ""); → return false;
it("RP-WAITINGSENDEVENTS: A waiting send outlives its page and ends with the person's own change; breaks: a press is lost with its page, or changed words go by themselves", () => {
  const row = (event: string, stands: boolean) =>
    `${event}: it ${stands ? "stands" : "is taken back"}`;
  const table = EVENTS.map(({ event, happens }) => {
    openAccountLifetime("held-sends");
    const target = conversation();
    drafts().setPrompt(target, "Fix the header");
    drafts().addImage(target, picture("before"));
    holdSend(target, PRESS);
    happens(target);
    return row(event, takeHeldSend(target) !== null);
  });
  expect(table).toEqual(EVENTS.map(({ event, stands }) => row(event, stands)));
});

// witness: apps/web/src/composerHeldSends.ts | useHeldSends.setState(({ byDraft }) => ({ byDraft: without(byDraft, key) })); → useHeldSends.setState(({ byDraft }) => ({ byDraft }));
it("RP-WAITINGSENDONCE: A waiting send is taken once, and only by its own conversation; breaks: words go twice, or to another Mate", () => {
  const target = pressed();
  expect(takeHeldSend(conversation())).toBeNull();
  expect(takeHeldSend(target)).toEqual(PRESS);
  expect(takeHeldSend(target)).toBeNull();
});

// witness: apps/web/src/composerHeldSends.ts | const next = (picturesRead[key] ?? 0) + by; → const next = by;
it("RP-WAITINGSENDPICTURES: Pictures being read are counted by their draft until each read is done once; breaks: a send goes without its picture", () => {
  const target = conversation();
  const first = beginPictureReads(target, 2);
  const second = beginPictureReads(target, 1);
  second();
  second();
  expect(picturesBeingRead(target)).toBe(true);
  expect(picturesBeingRead(conversation())).toBe(false);
  first();
  expect(picturesBeingRead(target)).toBe(false);
});
