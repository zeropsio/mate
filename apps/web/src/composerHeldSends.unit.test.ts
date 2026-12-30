import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { useComposerDraftStore, type ComposerImageAttachment } from "./composerDraftStore";
import { INLINE_FILE_PLACEHOLDER, INLINE_PICTURE_PLACEHOLDER } from "./lib/composerPictures";
import type { QueuedComposerMessage } from "./queuedMessageStore";
import { closeAccountLifetime, openAccountLifetime } from "./zerops/accountLifetime";
import {
  beginPictureReads,
  HELD_SEND_WAIT_MS,
  heldSendsKept,
  heldSendStep,
  holdSend,
  leaveHeldSends,
  leftQueued,
  leftSends,
  picturesBeingRead,
  pressedWords,
  takeHeldSend,
  takeKeptSends,
  type HeldSend,
} from "./composerHeldSends";

const drafts = useComposerDraftStore.getState;
const environmentId = EnvironmentId.make("mate");
let threads = 0;
const conversation = () => scopeThreadRef(environmentId, ThreadId.make(`held-send-${++threads}`));
const PRESS: HeldSend = { intent: "foreground", settingsKey: null, at: 0 };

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
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      localStorage: {
        get length() {
          return values.size;
        },
        key: (index: number) => [...values.keys()][index] ?? null,
        getItem: (name: string) => values.get(name) ?? null,
        setItem: (name: string, value: string) => values.set(name, value),
        removeItem: (name: string) => values.delete(name),
      },
      CustomEvent,
    }),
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
const ASKED_AS_OPUS: HeldSend = { intent: "foreground", settingsKey: "opus", at: 0 };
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
  expect(takeHeldSend(target)).toMatchObject({ intent: "foreground", settingsKey: null });
  expect(takeHeldSend(target)).toBeNull();
});

// witness: apps/web/src/composerHeldSends.ts | const next = (record[key] ?? 0) + by; → const next = by;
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

// The table of who makes a waiting send: its composer where the page shows one, else the app's layout.
// witness: apps/web/src/composerHeldSends.ts | (shown[key] ?? 0) === 0 → false
it("RP-LEFTSENDWHO: A waiting send whose composer left the page is the layout's to make, whatever took the person away; breaks: words sent in the instant of leaving stay a draft", () => {
  const rows = [
    { state: "its composer is on the page", shown: { a: 1 }, layout: false },
    { state: "two composers show it", shown: { a: 2 }, layout: false },
    { state: "the menu, back or a link led away", shown: {}, layout: true },
    { state: "another Mate's composer is on the page", shown: { b: 1 }, layout: true },
  ];
  const row = (state: string, layout: boolean) =>
    `${state}: ${layout ? "the layout" : "its composer"}`;
  expect(rows.map(({ state, shown }) => row(state, "a" in leftSends({ a: PRESS }, shown)))).toEqual(
    rows.map(({ state, layout }) => row(state, layout)),
  );
});

// witness: apps/web/src/composerHeldSends.ts | (isQueuedMessageDue(first) || first.againAt !== undefined) → isQueuedMessageDue(first)
it("RP-LEFTQUEUED: A message that said it sends itself is the layout's to send once its person is in another chat, and one that waits for their press stays theirs; breaks: it goes only when they open its chat again, or a message they stopped goes by itself", () => {
  const key = scopedThreadKey(conversation());
  const sendIds = { commandId: CommandId.make("c"), messageId: MessageId.make("m") };
  const message = (more: Partial<QueuedComposerMessage>): QueuedComposerMessage => ({
    ...{ id: "q", prompt: "Fix it", images: [], terminalContexts: [], reviewComments: [] },
    submissionIntent: "foreground",
    createdAt: "2026-12-29T00:00:00.000Z",
    ...more,
  });
  const goes = (more: Partial<QueuedComposerMessage>, shown = false) =>
    key in leftQueued({ [key]: [message(more)] }, () => shown);
  const again = { sendIds, holdUntilUserAction: true, againAt: 1 };
  expect(goes(again)).toBe(true);
  expect(goes({ sendIds, retries: 1 })).toBe(true);
  expect(goes(again, true)).toBe(false);
  expect(goes({ sendIds, holdUntilUserAction: true })).toBe(false);
  expect(goes({})).toBe(false);
});

// The table of a closed page: which marks the next page makes good.
// witness: apps/web/src/composerHeldSends.ts | words === pressedWords(drafts[key], aims[key]) → true
it("RP-LEFTSENDCLOSED: The next page makes a fresh waiting send whose words still stand as pressed; breaks: closing the tab loses the send, an old press goes by itself days later, or words nobody sent go", () => {
  const made = (after: number, happens: (target: ReturnType<typeof conversation>) => void) => {
    const target = conversation();
    const before = new Set(Object.keys(drafts().draftsByThreadKey));
    drafts().setPrompt(target, "Fix the header");
    const key = Object.keys(drafts().draftsByThreadKey).find((one) => !before.has(one)) ?? "";
    const words = pressedWords(drafts().draftsByThreadKey[key], undefined);
    const kept = { [key]: { settingsKey: null, at: 1_000, words } };
    happens(target);
    return key in heldSendsKept(kept, drafts(), 1_000 + after);
  };
  expect([
    ["opened again at once", made(0, () => {})],
    ["a minute later", made(HELD_SEND_WAIT_MS, () => {})],
    ["later still", made(HELD_SEND_WAIT_MS + 1, () => {})],
    ["the words are gone", made(0, (target) => drafts().setPrompt(target, ""))],
    [
      "another tab wrote other words",
      made(0, (target) => drafts().setPrompt(target, "A note of mine")),
    ],
    [
      "aimed at another Draft since",
      made(0, (target) =>
        drafts().aimComposer(target, { number: 12 } as Parameters<
          ReturnType<typeof drafts>["aimComposer"]
        >[1]),
      ),
    ],
  ]).toEqual([
    ["opened again at once", true],
    ["a minute later", true],
    ["later still", false],
    ["the words are gone", false],
    ["another tab wrote other words", false],
    ["aimed at another Draft since", false],
  ]);
});

// witness: apps/web/src/composerHeldSends.ts | { settingsKey, settings, at, words }] as const] → { settingsKey, at, words }] as const]
it("RP-LEFTSENDSETTINGS: A send left by a closing page goes on with the model and mode picked at the press; breaks: the next page sends it with the conversation's old model", () => {
  const settings = (model: string, runtimeMode: "approval-required" | "full-access") => ({
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model },
    runtimeMode,
  });
  const press = {
    picked: settings("picked", "full-access"),
    shown: settings("shown", "approval-required"),
  };
  const target = conversation();
  drafts().setPrompt(target, "Fix the header");
  holdSend(target, { intent: "foreground", settingsKey: "picked", settings: press });
  leaveHeldSends();
  expect(takeHeldSend(target)).toBeNull();
  takeKeptSends();
  expect(takeHeldSend(target)).toMatchObject({ settingsKey: "picked", settings: press });
});

// witness: apps/web/src/composerHeldSends.ts | ...persistedComposerFiles(draft?.files ?? []), → ...persistedComposerFiles([]),
it("RP-LEFTSENDATTACHMENTS: A waiting send resumes only with all its saved attachments unchanged; breaks: closing the tab loses a send or sends a different file", async () => {
  const rows = [
    "saved",
    "picture only",
    "file only",
    "unsaved picture",
    "uploading file",
    "changed picture",
    "changed file",
  ];
  const targets = rows.map((row) => {
    const target = conversation();
    const image = picture("photo");
    const savePicture = (dataUrl: string) =>
      drafts().syncPersistedAttachments(target, [
        { id: image.id, name: image.name, mimeType: image.mimeType, sizeBytes: 1, dataUrl },
      ]);
    let prompt = "Fix this ";
    if (row !== "file only") {
      prompt += INLINE_PICTURE_PLACEHOLDER;
      drafts().insertImage(target, prompt, image, 0);
      if (row !== "unsaved picture") savePicture("data:image/png;base64,MQ==");
    }
    const uploaded = { environmentId, attachmentId: "upload", uploadedAt: 1_000 };
    const file = {
      type: "file" as const,
      id: "document",
      name: "notes.txt",
      mimeType: "text/plain",
      sizeBytes: 1,
      file: new File(["1"], "notes.txt"),
      uploaded: row === "uploading file" ? null : uploaded,
    };
    if (row !== "picture only") {
      drafts().insertFile(target, prompt + INLINE_FILE_PLACEHOLDER, file, 0);
    }
    holdSend(target, PRESS);
    return {
      row,
      target,
      change() {
        if (row === "changed picture") savePicture("data:image/png;base64,Mg==");
        if (row === "changed file") {
          drafts().updateFile(target, {
            ...file,
            uploaded: { ...uploaded, attachmentId: "other" },
          });
        }
      },
    };
  });
  const take = () => targets.flatMap(({ row, target }) => (takeHeldSend(target) ? [row] : []));
  await Promise.resolve();
  leaveHeldSends();
  expect(take()).toEqual(["unsaved picture", "uploading file"]);
  for (const { change } of targets) change();
  await Promise.resolve();
  await closeAccountLifetime();
  openAccountLifetime("held-sends");
  takeKeptSends();
  expect(take()).toEqual(["saved", "picture only", "file only"]);
});

// The table of a page that goes and comes back whole (the browser's back): one owner at a time.
// witness: apps/web/src/composerHeldSends.ts | useHeldSends.setState({ byDraft: kept.reduce(without<HeldSend>, byDraft) }); → void kept;
it("RP-LEFTSENDONEOWNER: A page that goes gives its waiting sends away and takes back only those no other page took; breaks: a send cancelled in another tab goes at the browser's back", () => {
  const target = pressed();
  leaveHeldSends();
  const whileAway = takeHeldSend(target) !== null;
  takeKeptSends();
  const backFirst = takeHeldSend(target) !== null;

  holdSend(target, PRESS);
  leaveHeldSends();
  // Another tab opens the conversation, and its person presses Escape there.
  takeKeptSends();
  const inTheOther = takeHeldSend(target) !== null;
  takeKeptSends();
  expect({ whileAway, backFirst, inTheOther, backAfterIt: takeHeldSend(target) }).toEqual({
    whileAway: false,
    backFirst: true,
    inTheOther: true,
    backAfterIt: null,
  });
});
