import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import * as Schema from "effect/Schema";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { draftsUnsaved, saveComposerDrafts, useComposerDraftStore } from "./composerDraftStore";
import {
  type AskForWords,
  PRESS_ANSWER_MS,
  type PressedAs,
  takeBackPresses,
  type TakeBackPress,
  type WordsTaken,
} from "./composerTakeBack";
import { landWordsBack, takeWordsOut, useWordsBackReadStore } from "./composerWordsBack";
import { INLINE_PICTURE_PLACEHOLDER } from "./lib/composerPictures";
import { storedValue } from "./lib/storedState";
import { closeAccountLifetime, openAccountLifetime } from "./zerops/accountLifetime";

const environmentId = EnvironmentId.make("mate");
const windowBefore = Object.getOwnPropertyDescriptor(globalThis, "window");
/** What the browser's storage has no room for. */
let full: "nothing" | "drafts" | "anything" = "nothing";

beforeEach(() => {
  const values = new Map<string, string>();
  full = "nothing";
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      CustomEvent,
      localStorage: {
        get length() {
          return values.size;
        },
        key: (index: number) => [...values.keys()][index] ?? null,
        getItem: (name: string) => values.get(name) ?? null,
        removeItem: (name: string) => void values.delete(name),
        setItem: (name: string, value: string) => {
          if (full === "anything" || (full === "drafts" && name.includes("composer-drafts")))
            throw new Error("full");
          values.set(name, value);
        },
      },
    }),
  });
  timers = [];
  openAccountLifetime("take-back");
});
afterEach(async () => {
  await closeAccountLifetime();
  if (windowBefore) Object.defineProperty(globalThis, "window", windowBefore);
  else Reflect.deleteProperty(globalThis, "window");
});
/** Every page of the browser closes, and it opens again. */
const reload = async () => {
  await closeAccountLifetime();
  openAccountLifetime("take-back");
};
/** Everything already answered has been heard. */
const turn = async () => {
  for (let step = 0; step < 50; step += 1) await Promise.resolve();
};

/** The page's timers, run by hand. */
let now = 0;
let timers: ReadonlyArray<{ readonly at: number; readonly run: () => void }> = [];
const later = (run: () => void, ms: number) => {
  const timer = { at: now + ms, run };
  timers = [...timers, timer];
  return () => void (timers = timers.filter((other) => other !== timer));
};
const pass = async (ms: number) => {
  now += ms;
  const due = timers.filter(({ at }) => at <= now);
  timers = timers.filter(({ at }) => at > now);
  for (const { run } of due) run();
  await turn();
};

/** The browser's locks: a name is one page's at a time. */
const held = new Map<string, Promise<unknown>>();
const locks = {
  request: (name: string, run: () => unknown) => {
    const mine = (held.get(name) ?? Promise.resolve()).then(run);
    held.set(name, mine);
    return mine;
  },
} as unknown as Pick<LockManager, "request">;

const message = (
  messageId: string,
  text: string,
  ...pictures: ReadonlyArray<string>
): EngineWordsBack => ({
  messageId,
  runId: `run-${messageId}`,
  itemId: `run-${messageId}/i/1`,
  text,
  withdrawn: false,
  attachments: pictures.map((id) => ({
    type: "image",
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    sizeBytes: 3,
  })) as unknown as EngineWordsBack["attachments"],
});
const footer = message("m1", "Fix the footer");
const look = message("m1", "Look\n[Picture 1]", "t-a");

/** One page on one device's conversation. */
const openPage = (device = "here") => {
  const key = `mate:${device}`;
  const target = scopeThreadRef(environmentId, ThreadId.make(device));
  const takes = takeBackPresses(() => locks, later);
  const box = () => useComposerDraftStore.getState().getComposerDraft(target)?.prompt ?? "";
  return {
    target,
    box,
    type: (words: string) => useComposerDraftStore.getState().setPrompt(target, words),
    silent: () => takes.silent(key),
    saved: takes.saved,
    press: (back: ReadonlyArray<EngineWordsBack>, ask: AskForWords, as?: PressedAs) =>
      takes.press(
        key,
        back.map(({ messageId, runId, itemId }) => ({
          messageId,
          runId: runId ?? "",
          itemId: itemId ?? "",
        })),
        ask,
        as,
      ),
    /** The conversation is read: what it asks, and what then comes to the box. */
    read: async (back: ReadonlyArray<EngineWordsBack>, ask: AskForWords | null) => {
      const bring = () =>
        takes.bring({
          key,
          target,
          environmentId,
          back,
          boxHolds: box().length > 0,
          boxAimed: false,
        });
      takes.follow(key, target, ask);
      await turn();
      return bring();
    },
  };
};

/** The Mate: one take per message, and each ask's first answer again for the same id. */
const mate = () => {
  const receipts = new Map<string, WordsTaken>();
  const taken = new Set<string>();
  const asked: string[] = [];
  const decide = ({ commandId, messageId }: TakeBackPress): WordsTaken => {
    asked.push(commandId);
    const said = receipts.get(commandId) ?? (taken.has(messageId) ? "refused" : "taken");
    receipts.set(commandId, said);
    taken.add(messageId);
    return said;
  };
  return {
    asked,
    answers: async (press: TakeBackPress) => decide(press),
    /** It takes the words, and its answer never arrives. */
    mute: (press: TakeBackPress) => {
      decide(press);
      return new Promise<WordsTaken>(() => {});
    },
  };
};
const landPicture = async () => {
  const { reads } = useWordsBackReadStore.getState();
  expect(reads).toHaveLength(1);
  await landWordsBack(reads[0]!, new File(["png"], "t-a.png", { type: "image/png" }), null);
};

// witness: apps/web/src/composerTakeBack.ts | if (!remember(key, press) && asks) → if (false)
it("RP-TAKE-RELOAD: A page reloaded before the Mate's answer asks under the same id what became of the message and brings its words once; breaks: the Mate gave the words away and they vanish with the page", async () => {
  const { asked, mute, answers } = mate();
  const before = openPage();
  void before.press([footer], mute);
  expect(before.box()).toBe("");
  await reload();
  const page = openPage();
  await page.read([footer], answers);
  expect(page.box()).toBe("Fix the footer");
  expect(new Set(asked).size).toBe(1);
  page.saved();
  await page.read([footer], answers);
  await reload();
  const next = openPage();
  await next.read([footer], answers);
  expect(next.box()).toBe("Fix the footer");
  expect(asked).toHaveLength(2);
});

// witness: apps/web/src/composerTakeBack.ts | if (!current()) return "unanswered"; → void current;
it("RP-TAKE-LATE: An answer that arrives after the page closed settles nothing, and the next page brings the words once; breaks: the closed page settles the take, and nobody has the words", async () => {
  const { answers } = mate();
  let arrive = () => {};
  const late = openPage().press([footer], async (press) => {
    const said = await answers(press);
    await new Promise<void>((resolve) => (arrive = resolve));
    return said;
  });
  await turn();
  await reload();
  arrive();
  expect(await late).toBe("unanswered");
  const page = openPage();
  await page.read([footer], answers);
  expect(page.box()).toBe("Fix the footer");
});

// witness: apps/web/src/composerTakeBack.ts | if (said === "refused") forget(key, take); → if (said === "refused") take.state = "taken";
it("RP-TAKE-REFUSED: A take the Mate refuses brings nothing and is forgotten, also when a reload hears the refusal; breaks: another device's words come into this box too", async () => {
  const { asked, answers, mute } = mate();
  await openPage("phone").press([footer], answers);
  const page = openPage();
  expect(await page.press([footer], answers)).toBe("refused");
  await page.read([footer], answers);
  expect(page.box()).toBe("");
  expect(asked).toHaveLength(2);
  void page.press([footer], mute);
  await reload();
  const next = openPage();
  await next.read([footer], answers);
  await next.read([footer], answers);
  expect(next.box()).toBe("");
  expect(asked).toHaveLength(4);
});

// witness: apps/web/src/composerTakeBack.ts | if (now.page !== press.page) return takeOver(key, target, now); →
it("RP-TAKE-TWO-WINDOWS: Of two windows that find the take of a closed page only one asks and brings the words, and a window open beside the one that pressed never does; breaks: the same words stand in the box twice", async () => {
  const { asked, answers, mute } = mate();
  void openPage().press([footer], mute);
  const beside = openPage();
  await beside.read([footer], answers);
  expect(asked).toHaveLength(1);
  await reload();
  const [one, two] = [openPage(), openPage()];
  await Promise.all([one.read([footer], answers), two.read([footer], answers)]);
  await two.read([footer], answers);
  expect(one.box()).toBe("Fix the footer");
  expect(asked).toHaveLength(2);
});

// witness: apps/web/src/composerTakeBack.ts | if (landed) for (const { key, take } of ready) forget(key, take); → for (const { key, take } of ready) forget(key, take);
it("RP-TAKE-UNSTORED: Words in the box that the browser's storage has no room for come again after a reload, once; breaks: the storage is full, the page reloads, and the message is nowhere", async () => {
  const { answers } = mate();
  const page = openPage();
  full = "drafts";
  await page.press([footer], answers);
  await page.read([footer], answers);
  expect(page.box()).toBe("Fix the footer");
  page.saved();
  await reload();
  const next = openPage();
  expect(next.box()).toBe("");
  await next.read([footer], answers);
  expect(next.box()).toBe("Fix the footer");
});

// witness: apps/web/src/composerTakeBack.ts |   if (/^\[(Picture|File) \d+\]$/m.test(draft.prompt)) return false; →
it("RP-TAKE-UNREAD: A picture that could not be read is asked for again after a reload; breaks: its name alone stays in the box for good, though the Mate has it again", async () => {
  const { answers } = mate();
  const page = openPage();
  await page.press([look], answers);
  await page.read([look], answers);
  await landWordsBack(useWordsBackReadStore.getState().reads[0]!, null, null);
  page.saved();
  await reload();
  const next = openPage();
  expect(next.box()).toBe("Look\n[Picture 1]");
  await next.read([look], answers);
  await landPicture();
  expect(next.box()).toBe(`Look\n${INLINE_PICTURE_PLACEHOLDER}`);
});

// witness: apps/web/src/composerTakeBack.ts | const ready = inBoxes().filter(({ target }) => storable(target)); → const ready = inBoxes();
it("RP-TAKE-PICTURE: A picture that came back is read again into its place after a reload, whether it was still read or had landed and the browser did not have it yet; breaks: the words stand in the box without their picture, and the Mate gave it away", async () => {
  const { asked, answers } = mate();
  const page = openPage();
  await page.press([look], answers);
  await page.read([look], answers);
  page.saved();
  saveComposerDrafts();
  await reload();
  const second = openPage();
  expect(second.box()).toBe("Look\n[Picture 1]");
  await second.read([look], answers);
  await landPicture();
  expect(second.box()).toBe(`Look\n${INLINE_PICTURE_PLACEHOLDER}`);
  second.saved();
  saveComposerDrafts();
  await reload();
  const third = openPage();
  expect(third.box()).toBe("Look\n[Picture 1]");
  await third.read([look], answers);
  await landPicture();
  const draft = useComposerDraftStore.getState().getComposerDraft(third.target);
  const image = draft?.images[0];
  if (image === undefined) throw new Error("the picture did not land");
  useComposerDraftStore.getState().syncPersistedAttachments(third.target, [
    {
      id: image.id,
      name: image.name,
      mimeType: image.mimeType,
      sizeBytes: image.sizeBytes,
      dataUrl: "data:image/png;base64,cG5n",
    },
  ]);
  await turn();
  third.saved();
  await reload();
  const last = openPage();
  await last.read([look], answers);
  expect(last.box()).toBe(`Look\n${INLINE_PICTURE_PLACEHOLDER}`);
  expect(useWordsBackReadStore.getState().reads).toEqual([]);
  // Its words stood in the box: nobody was asked again.
  expect(asked).toHaveLength(1);
});

// witness: apps/web/src/composerTakeBack.ts | labelsBefore(messages, labelsIn(target)); → labelsBefore(messages, NO_LABELS);
it("RP-TAKE-TWO-DEVICES: Two devices press for the same words while one box holds other words and a picture still loading: one has them, and the other's box stays as it was; breaks: both keep them, or the box loses what it held", async () => {
  const { answers } = mate();
  const [desk, phone] = [openPage("desk"), openPage("phone")];
  const other = message("m0", "Mine\n[Picture 1]", "t-b");
  await desk.press([other], answers);
  await desk.read([other], answers);
  const ends = await Promise.all([desk.press([look], answers), phone.press([look], answers)]);
  expect(ends).toEqual(["taken", "refused"]);
  await desk.read([other, look], answers);
  await phone.read([other, look], answers);
  expect(phone.box()).toBe("");
  expect(desk.box()).toBe("Mine\n[Picture 1]\n\nLook\n[Picture 2]");
  saveComposerDrafts();
  await reload();
  const again = openPage("desk");
  await again.read([other, look], answers);
  expect(
    useWordsBackReadStore
      .getState()
      .reads.map(({ n, name }) => `${n} ${name}`)
      .toSorted(),
  ).toEqual(["1 t-b.png", "2 t-a.png"]);
});

// witness: apps/web/src/composerTakeBack.ts | take.press = { ...take.press, labels: before[index] ?? NO_LABELS }; →
it("RP-TAKE-PARTIAL: After one of three returned messages was sent again and the page reloaded, each picture still missing is read for its own message; breaks: the second message shows the third one's picture", async () => {
  const { answers } = mate();
  const page = openPage();
  const three = ["first", "second", "third"].map((id) => message(id, `${id}\n[Picture 1]`, id));
  await page.press(three, answers);
  await page.read(three, answers);
  expect(takeWordsOut(page.target, [three[0]!])).toBe(true);
  saveComposerDrafts();
  await reload();
  const next = openPage();
  await next.read(three, answers);
  for (const read of useWordsBackReadStore.getState().reads.toReversed())
    await landWordsBack(read, new File(["png"], read.name, { type: "image/png" }), null);
  const P = INLINE_PICTURE_PLACEHOLDER;
  expect(next.box()).toBe(`second\n${P}\n\nthird\n${P}`);
  const draft = useComposerDraftStore.getState().getComposerDraft(next.target);
  expect(draft?.images.map(({ name }) => name)).toEqual(["second.png", "third.png"]);
});

// witness: apps/web/src/composerTakeBack.ts | if (!standsIn(target, take.press.messageId)) forget(key, take); → void [key, target];
it("RP-TAKE-SENT: Words sent or thrown away from a box a full storage never kept do not come back after a reload; breaks: the message is sent twice", async () => {
  const { asked, answers } = mate();
  const page = openPage();
  full = "drafts";
  await page.press([footer], answers);
  await page.read([footer], answers);
  page.type("");
  await reload();
  const next = openPage();
  await next.read([footer], answers);
  expect(next.box()).toBe("");
  expect(asked).toHaveLength(1);
});

// witness: apps/web/src/composerTakeBack.ts | if (inBox) watch(); → if (inBox) return;
it("RP-TAKE-SENT-ASLEEP: Words in the box since before a reload and sent while the Mate sleeps do not come again once it wakes; breaks: the message is sent twice", async () => {
  const { asked, answers } = mate();
  const page = openPage();
  await page.press([look], answers);
  await page.read([look], answers);
  saveComposerDrafts();
  await reload();
  const asleep = openPage();
  await asleep.read([], null);
  expect(asleep.box()).toBe("Look\n[Picture 1]");
  asleep.type("");
  saveComposerDrafts();
  await reload();
  const awake = openPage();
  await awake.read([look], answers);
  expect(awake.box()).toBe("");
  expect(asked).toHaveLength(1);
});

// witness: apps/web/src/composerTakeBack.ts | }, PRESS_ANSWER_MS); → }, 1e9);
it("RP-TAKE-SILENT: A Mate that does not answer leaves the box empty and the page says so after a while; its late yes brings the words, and they are not sent unasked; breaks: the button works for ever, or a message goes long after its press", async () => {
  const page = openPage();
  let answer: (said: WordsTaken) => void = () => {};
  const end = page.press([footer], () => new Promise((resolve) => (answer = resolve)), {
    again: true,
  });
  await pass(PRESS_ANSWER_MS - 1);
  expect(page.silent()).toBe(false);
  await pass(1);
  expect(page.silent()).toBe(true);
  expect(await end).toBe("unanswered");
  expect(page.box()).toBe("");
  answer("taken");
  await turn();
  expect(page.silent()).toBe(false);
  expect(await page.read([footer], null)).toEqual({ prompt: "Fix the footer", again: false });
});

// witness: apps/web/src/composerTakeBack.ts | const again = !input.boxHolds && ready.every → const again = ready.every
it("RP-TAKE-TYPED: Words typed while the Mate answers stay, the returned ones join them once, and nothing is sent; breaks: what the person typed is lost or goes with the old message", async () => {
  const { answers } = mate();
  const page = openPage();
  const end = page.press([footer], answers, { again: true });
  page.type("And the header");
  await end;
  expect(await page.read([footer], answers)).toEqual({
    prompt: "And the header\n\nFix the footer",
    again: false,
  });
  expect(await page.read([footer], answers)).toBeNull();
  expect(page.box()).toBe("And the header\n\nFix the footer");
});

// witness: apps/web/src/composerTakeBack.ts | all.some((other) => other.batch === take.batch && other.state === "asking") → false
it("RP-TAKE-TOGETHER: Words sent again go from an empty box once the Mate gave them, and messages pressed together land together; breaks: the first goes alone and the second follows it into the box", async () => {
  const { answers } = mate();
  const page = openPage();
  let later = () => {};
  const both = [footer, message("m2", "Then the menu")];
  const end = page.press(
    both,
    async (press) => {
      if (press.messageId === "m2") await new Promise<void>((resolve) => (later = resolve));
      return answers(press);
    },
    { again: true },
  );
  expect(await page.read(both, answers)).toBeNull();
  later();
  await end;
  expect(await page.read(both, answers)).toEqual({
    prompt: "Fix the footer\n\nThen the menu",
    again: true,
  });
});

// witness: apps/web/src/composerTakeBack.ts | if (answer === undefined) void ask(key, take, askMate); → if (answer === undefined) continue;
it("RP-TAKE-AGAIN: A take with no answer stays remembered and is asked again under its own id, by the page or by the next press; breaks: a dropped connection loses the words, or a second press reads as another device's", async () => {
  const { asked, answers } = mate();
  const page = openPage();
  const dropped = async (press: TakeBackPress): Promise<WordsTaken> => {
    void answers(press);
    throw new Error("the connection closed");
  };
  expect(await page.press([footer], dropped)).toBe("unanswered");
  await page.read([footer], answers);
  expect(page.box()).toBe("Fix the footer");
  const other = message("m2", "Then the menu");
  expect(await page.press([other], dropped)).toBe("unanswered");
  expect(await page.press([other], answers)).toBe("taken");
  expect(asked).toHaveLength(4);
  expect(new Set(asked).size).toBe(2);
});

// witness: apps/web/src/composerTakeBack.ts | return stored.write(presses.length === 0 ? others : { ...others, [key]: presses }); → return stored.write({ ...others, [key]: presses.slice(-40) });
it("RP-TAKE-MANY: Each of many messages whose answer was lost comes back after a reload; breaks: the forty-first press forgets the first, whose words its Mate already gave away", async () => {
  const { answers, mute } = mate();
  const many = Array.from({ length: 41 }, (_, n) => message(`m${n}`, `Word ${n}`));
  void openPage().press(many, mute);
  await reload();
  const page = openPage();
  await page.read(many, answers);
  await page.read(many, answers);
  for (const { text } of many) expect(page.box().split("\n\n")).toContain(text);
});

/** What the page before this record left: `marked` words it put in a box that kept `draft`. */
const leftBefore = (page: ReturnType<typeof openPage>, marked: string, draft: string) => {
  storedValue(
    "mate:words-in-box:v1",
    Schema.Record(Schema.String, Schema.Array(Schema.String)),
    {},
  ).write({ "mate:here": [marked] });
  page.type(draft);
};

// witness: apps/web/src/composerTakeBack.ts | takeUpBefore(key, target, input.back); → void takeUpBefore;
it("RP-TAKE-UPDATE: Words the page before this build put in a box that did not have them whole yet are there after the update, whole and once; breaks: the update loses a message its Mate will offer nowhere", async () => {
  for (const [draft, expected, pictures] of [
    ["", "Look\n[Picture 1]", 1],
    ["Look", "Look\n[Picture 1]", 1],
    ["Look\n[Picture 1]", "Look\n[Picture 1]", 1],
    ["Look\n[Picture 1]\n\nAnd more", "Look\n[Picture 1]\n\nAnd more", 1],
  ] as const) {
    const { asked, answers } = mate();
    const page = openPage();
    leftBefore(page, "m1", draft);
    for (let times = 0; times < 3; times += 1) await page.read([look], answers);
    expect(page.box(), draft).toBe(expected);
    expect(asked, draft).toHaveLength(1);
    expect(useWordsBackReadStore.getState().reads, draft).toHaveLength(pictures);
    page.type("");
    await reload();
    await openPage().read([look], answers);
    expect(openPage().box(), draft).toBe("");
    expect(asked, draft).toHaveLength(1);
  }
});

// witness: apps/web/src/composerTakeBack.ts | if (!standsIn(take.target, take.press.messageId)) forget(key, take); → if (!standsIn(take.target, take.press.messageId)) delete take.target;
it("RP-TAKE-UPDATE-SENT: Words in the box since before the update and sent before their Mate answers do not come again; breaks: the message is sent twice", async () => {
  const page = openPage();
  leftBefore(page, "m1", "Fix the footer");
  await page.read([footer], null);
  expect(page.box()).toBe("Fix the footer");
  page.type("");
  const { answers } = mate();
  await page.read([footer], answers);
  await page.read([footer], answers);
  expect(page.box()).toBe("");
});

// witness: apps/web/src/composerTakeBack.ts | return Promise.resolve("unstored"); → void 0;
it("RP-TAKE-NO-ROOM: With no room to remember the press the Mate is not asked and the words stay with it; breaks: it gives them away and a reload loses them", async () => {
  const { asked, answers } = mate();
  const page = openPage();
  full = "anything";
  expect(await page.press([footer], answers)).toBe("unstored");
  await page.read([footer], answers);
  expect(asked).toEqual([]);
  expect(page.box()).toBe("");
});

// witness: apps/web/src/composerDraftStore.ts | (!saveComposerDrafts() || → (saveComposerDrafts() ||
it("RP-DRAFTSUNSAVED: Words in a composer hold a reload HQ asks for only while the browser's storage has no room for them; breaks: a page HQ refuses reloads and the message somebody was writing is nowhere, or no page with a draft ever reloads", () => {
  const chat = scopeThreadRef(environmentId, ThreadId.make("unsaved"));
  const drafts = useComposerDraftStore.getState();
  full = "anything";
  expect(draftsUnsaved()).toBe(false);
  drafts.setPrompt(chat, "Fix the footer");
  expect(draftsUnsaved()).toBe(true);
  full = "nothing";
  expect(draftsUnsaved()).toBe(false);
  full = "anything";
  drafts.setPrompt(chat, "");
  expect(draftsUnsaved()).toBe(false);
});

// witness: apps/web/src/composerDraftStore.ts | || !held().every(attachmentsStored) → || false
it("RP-DRAFTPICTURE: A picture the browser has not stored, or a file still uploading, holds a reload HQ asks for although the draft's words are saved; breaks: the page reloads and the pasted picture is gone from the message", async () => {
  const chat = scopeThreadRef(environmentId, ThreadId.make("picture"));
  const drafts = useComposerDraftStore.getState();
  const of = { mimeType: "image/png", sizeBytes: 1, file: new File(["1"], "look.png") };
  drafts.setPrompt(chat, "Look");
  drafts.addImage(chat, {
    type: "image",
    id: "look",
    name: "look.png",
    previewUrl: "blob:1",
    ...of,
  });
  expect(draftsUnsaved()).toBe(true);
  const dataUrl = "data:image/png;base64,cG5n";
  drafts.syncPersistedAttachments(chat, [
    { id: "look", name: "look.png", mimeType: "image/png", sizeBytes: 1, dataUrl },
  ]);
  await turn();
  expect(draftsUnsaved()).toBe(false);
  const menu = { type: "file", id: "menu", name: "menu.zip", ...of, uploaded: null } as const;
  drafts.insertFile(chat, "Look", menu, 0);
  expect(draftsUnsaved()).toBe(true);
});
