import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { afterAll, afterEach, expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "../composerDraftStore";
import { noticeDoor } from "../lib/notices";
import { accountStorageKeyOf, closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import { closeBoxWords, hideBoxWords, keepBoxWords, setBoxWords } from "./boxWords";
import { heldWordsGoing, heldWordsStep, holdMateWords, useHeldWords } from "./heldWords";
import { endHeldWords, heldWordsFailure } from "./heldWordsEnd";

const threadRef = scopeThreadRef(EnvironmentId.make("env-ada"), ThreadId.make("talk-ada"));
const TEXT = "Check the totals";
const drafts = () => useComposerDraftStore.getState();
const draft = () => drafts().getComposerDraft(threadRef)?.prompt ?? "";
/** The notices given, none of them drawn. */
const told: Array<Parameters<typeof noticeDoor.add>[0]> = [];
const { add } = noticeDoor;
Object.assign(noticeDoor, {
  add: (input: Parameters<typeof noticeDoor.add>[0]) => {
    told.push(input);
    return "notice";
  },
});
afterAll(() => {
  Object.assign(noticeDoor, { add });
});
const reset = () => {
  told.length = 0;
  setBoxWords(null);
  useHeldWords.setState({ byProject: {} });
  drafts().takeSendRequest(threadRef);
  drafts().setPrompt(threadRef, "");
};
afterEach(reset);

/** Ada's words pressed Send in the box, which closes as the app's does. */
function pressed() {
  const box = { closed: 0 };
  const write = (text: string, projectId = "p-ada") =>
    setBoxWords({
      projectId,
      name: projectId === "p-ada" ? "Ada" : "Ben",
      threadRef: projectId === "p-ada" ? threadRef : null,
      text,
      close: () => {
        box.closed += 1;
        closeBoxWords();
      },
    });
  write(TEXT);
  holdMateWords({ projectId: "p-ada", name: "Ada", threadId: "talk-ada", text: TEXT });
  const held = useHeldWords.getState().byProject["p-ada"]!;
  return { box, held, write };
}

type Box = ReturnType<typeof pressed>;
const BOXES: Record<string, (at: Box) => void> = {
  "on the words": () => {},
  "on other words": ({ write }) => write("And the dates"),
  "on another Mate": ({ write }) => write("Hello", "p-ben"),
  "back to finding": () => hideBoxWords(),
  "folded by itself": () => keepBoxWords(),
  "closed by its person": () => closeBoxWords(),
};
const STEPS = ["sent", "failed", "unsure", "late", "read-only", "choice", "first", "gone"] as const;

/** Where the words are once their send ended so: in the box, in Ada's message, on their way, told. */
function ends(box: string, step: (typeof STEPS)[number]): string {
  reset();
  const at = pressed();
  const going = step === "failed" || step === "unsure" || step === "sent";
  if (going) heldWordsGoing(at.held, "command-1");
  BOXES[box]!(at);
  endHeldWords(going ? useHeldWords.getState().byProject["p-ada"]! : at.held, step, {
    threadRef,
    failure: "Not sent.",
    open: () => {},
  });
  const message =
    drafts().takeSendRequest(threadRef) !== null
      ? "sends it"
      : useHeldWords.getState().byProject["p-ada"]?.text === TEXT
        ? "held"
        : draft() === TEXT
          ? "draft"
          : draft();
  const closed = at.box.closed > 0 ? "box closes" : "";
  const says = told.length > 0 ? "notice" : "";
  return [message, closed, says].filter((part) => part !== "").join(", ") || "lost";
}

// witness: apps/web/src/zerops/boxWords.ts | typed?.shown === true && typed.projectId → typed?.projectId
it("CDS-HELDWORDS-END: Words sent from the jump box end with their Mate, wait in the Mate's message with a notice, stand in the notice of a deleted Mate, or stay held while the box still shows them and says it, and only a box showing them closes; breaks: a send fails after its box went away and the message is gone, or the next one being typed is.", () => {
  const away = {
    sent: "notice",
    failed: "draft, notice",
    unsure: "draft, notice",
    late: "draft, notice",
    "read-only": "draft, notice",
    choice: "draft, notice",
    first: "draft, notice",
    gone: "notice",
  };
  const table = Object.fromEntries(
    Object.keys(BOXES).map((box) => [
      box,
      Object.fromEntries(STEPS.map((step) => [step, ends(box, step)])),
    ]),
  );
  expect(table).toEqual({
    "on the words": {
      sent: "box closes, notice",
      failed: "held",
      unsure: "held",
      late: "draft, box closes, notice",
      "read-only": "draft, box closes, notice",
      choice: "draft, box closes",
      first: "sends it, box closes",
      gone: "box closes, notice",
    },
    "on other words": away,
    "on another Mate": away,
    "back to finding": away,
    "folded by itself": away,
    "closed by its person": away,
  });
});

// witness: apps/web/src/zerops/heldWordsEnd.ts | reason ?? "Try again." → reason === null ? "Not sent. Try again." : `Not sent: ${reason}`
it("CDS-SENDREASON: A refused message notice says it was not sent once and gives the reason or a retry step", () => {
  for (const [reason, why] of [
    ["The conversation is closed.", "The conversation is closed."],
    [null, "Try again."],
  ] as const) {
    reset();
    const { held } = pressed();
    heldWordsGoing(held, "command-1");
    closeBoxWords();
    endHeldWords(useHeldWords.getState().byProject[held.projectId]!, "failed", {
      threadRef,
      failure: heldWordsFailure({ code: null, reason }),
      open: () => {},
    });
    expect(told[0]?.title).toBe(`Not sent to ${held.name}`);
    expect(told[0]?.description).toContain(why);
    expect(told[0]?.description).not.toContain("Not sent");
  }
});

/** Ada's words sent, and their send's end; `text` as the box has them. */
function send(step: "failed" | "sent", text = TEXT): void {
  holdMateWords({ projectId: "p-ada", name: "Ada", threadId: "talk-ada", text });
  heldWordsGoing(useHeldWords.getState().byProject["p-ada"]!, "command-1");
  const held = useHeldWords.getState().byProject["p-ada"]!;
  endHeldWords(held, step, { threadRef, failure: "Not sent.", open: () => {} });
}

// witness: apps/web/src/zerops/boxWords.ts | if (reason === "gone") → if (reason === "gone" && words.threadRef === null)
it("CDS-BOXWORDS-GONE: When the recipient leaves the menu, a persistent notice lets you copy unsent words even after a failed send.", () => {
  const text = "Check the totals\n  and the dates";
  for (const failed of [false, true]) {
    reset();
    if (failed) {
      const box = pressed();
      send("failed");
      box.write(text);
    } else {
      setBoxWords({ projectId: "p", name: "Target", threadRef, text, close: () => {} });
    }
    hideBoxWords();
    keepBoxWords("gone");
    keepBoxWords("gone");
    expect(told).toMatchObject([{ type: "error", description: text, timeout: 0 }]);
    expect(draft()).toBe("");
    expect(useHeldWords.getState().byProject).toEqual({});
  }
});

// witness: apps/web/src/zerops/boxWords.ts | if (text === "") dropHeldWords(held, "erased"); → if (text === "") return;
it("CDS-BOXWORDS-FAILED: Words whose send failed under the box's field are held as the field has them and stand in no draft; once the box goes away they go to the message of the conversation it writes to, and what a person wrote there stays; breaks: a message after a failed send is thrown away, or a sentence of the person's own draft is.", () => {
  const later = scopeThreadRef(EnvironmentId.make("env-ada"), ThreadId.make("talk-ada-2"));
  const seen: Record<string, readonly [box: string, draft: string]> = {};
  const play = (name: string, before: string, events: (box: Box) => void) => {
    reset();
    drafts().setPrompt(threadRef, before);
    const box = pressed();
    send("failed");
    events(box);
    seen[name] = [useHeldWords.getState().byProject["p-ada"]?.text ?? "", draft()];
  };
  const own = `A\n\n${TEXT}\n\nB`;
  play("nothing more", "Hi", () => {});
  play("back to finding", "Hi", () => hideBoxWords());
  play("the box closes", "Hi", () => closeBoxWords());
  play("the box goes by itself", "Hi", () => keepBoxWords());
  play("another Mate", "Hi", ({ write }) => write("Hello", "p-ben"));
  play("changed", own, ({ write }) => write("Check them"));
  play("changed, the box closes", own, ({ write }) => {
    write("Check them");
    closeBoxWords();
  });
  play("erased, the box closes", own, ({ write }) => {
    write("");
    closeBoxWords();
  });
  play("sent again", own, ({ write }) => {
    write("Check them");
    send("sent", "Check them");
  });
  play("sent again, failed, the box closes", "Hi", ({ write }) => {
    write("Check them");
    send("failed", "Check them");
    closeBoxWords();
  });
  // The first fails while the next is being typed, then the next one fails too.
  play("two messages failed", "", ({ write }) => {
    send("sent");
    write("The first");
    holdMateWords({ projectId: "p-ada", name: "Ada", threadId: "talk-ada", text: "The first" });
    heldWordsGoing(useHeldWords.getState().byProject["p-ada"]!, "command-1");
    const first = useHeldWords.getState().byProject["p-ada"]!;
    write("The second");
    endHeldWords(first, "failed", { threadRef, failure: "Not sent.", open: () => {} });
    send("failed", "The second");
    closeBoxWords();
  });
  play("a new conversation", "Hi", ({ write }) => {
    setBoxWords({
      projectId: "p-ada",
      name: "Ada",
      threadRef: later,
      text: TEXT,
      close: () => {},
    });
    expect(useHeldWords.getState().byProject["p-ada"]?.threadId).toBe("talk-ada-2");
    closeBoxWords();
    write("");
  });
  expect(drafts().getComposerDraft(later)?.prompt).toBe(TEXT);
  drafts().setPrompt(later, "");
  expect(seen).toEqual({
    "nothing more": [TEXT, "Hi"],
    "back to finding": [TEXT, "Hi"],
    "the box closes": ["", `Hi\n\n${TEXT}`],
    "the box goes by itself": ["", `Hi\n\n${TEXT}`],
    "another Mate": ["", `Hi\n\n${TEXT}`],
    changed: ["Check them", own],
    "changed, the box closes": ["", `${own}\n\nCheck them`],
    "erased, the box closes": ["", own],
    "sent again": ["", own],
    "sent again, failed, the box closes": ["", "Hi\n\nCheck them"],
    "two messages failed": ["", "The first\n\nThe second"],
    "a new conversation": ["", "Hi"],
  });
});

/** Ada's conversation, read and without the words. */
const READ = {
  nowMs: 2_000,
  placed: true,
  gone: false,
  read: true,
  live: true,
  has: false,
  act: { pressed: false, busy: false, failure: null, line: null },
  readOnly: false,
  started: true,
  decision: undefined,
  ended: "unsaid" as const,
};

const settled = () => new Promise((resolve) => setImmediate(resolve));

/** The browser's storage and page locks; `other-tab` lives until `other` resolves. */
function stubBrowser() {
  const values = new Map<string, string>();
  const other = Promise.withResolvers<void>();
  /** The words looked for after each write, the moments they stood nowhere, and the room there is. */
  const at = { watched: [] as ReadonlyArray<string>, nowhere: [] as string[], limit: Infinity };
  const size = (rows: Iterable<readonly [string, string]>) =>
    [...rows].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  const look = (after: string) => {
    for (const text of at.watched)
      if (![...values].some(([key, raw]) => key.includes("ann") && raw.includes(text)))
        at.nowhere.push(`${text} after ${after}`);
  };
  const globals = ["window", "navigator"] as const;
  const originals = globals.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const stub = (name: (typeof globals)[number], value: unknown) =>
    Object.defineProperty(globalThis, name, { configurable: true, value });
  stub("window", {
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    CustomEvent,
    localStorage: {
      get length() {
        return values.size;
      },
      key: (index: number) => [...values.keys()][index] ?? null,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        const others = [...values].filter(([name]) => name !== key);
        if (size([...others, [key, value]]) > at.limit) throw new Error("QuotaExceededError");
        values.set(key, value);
        look(`a write of ${key}`);
      },
      removeItem: (key: string) => {
        values.delete(key);
        look(`a removal of ${key}`);
      },
    },
  });
  stub("navigator", {
    locks: {
      request: async (name: string, ...rest: ReadonlyArray<unknown>) => {
        if (name.endsWith(":other-tab")) await other.promise;
        return (rest.at(-1) as () => unknown)();
      },
    },
  });
  const restore = async () => {
    at.watched = [];
    at.limit = Infinity;
    await closeAccountLifetime();
    globals.forEach((name, index) => {
      const original = originals[index];
      if (original === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, original);
    });
  };
  return { values, other, at, used: () => size(values), restore };
}

// witness: apps/web/src/zerops/boxWords.ts | handToDraft(held, () => placeInComposer(threadRef, held.text)); → void (placeInComposer(threadRef, held.text), dropHeldWords(held, "taken"));
it("CDS-BOXWORDS-STORED: Words whose send failed stand in their account's storage at every moment, held or as a draft, whatever ends the page, the account or another tab of it; breaks: a phone ends the page as the box closes and the message is nowhere, or it turns up at the next account's Mate.", async () => {
  const browser = stubBrowser();
  const { values, other } = browser;
  const theirs = accountStorageKeyOf("ann", "mate:held-words:other-tab");
  const inOtherTab = {
    ...{ projectId: "p-ada", name: "Ada", threadId: "talk-ada" },
    ...{ text: "From the other tab", at: 1_000, sending: "yes" },
  };
  try {
    // Another tab of the account has its box open on a failed message too.
    values.set(theirs, JSON.stringify({ "p-ada": inOtherTab }));
    openAccountLifetime("ann");
    await settled();
    const { write } = pressed();
    browser.at.watched = [TEXT, inOtherTab.text];
    send("failed");
    closeBoxWords();
    expect(draft()).toBe(TEXT);
    expect(values.has(theirs)).toBe(true);

    // That tab ends: this one leaves its words at Ada too, under its own.
    other.resolve();
    await settled();
    endHeldWords(useHeldWords.getState().byProject["p-ada"]!, "unsure", {
      threadRef,
      failure: null,
      open: () => {},
    });
    expect(draft()).toBe(`${TEXT}\n\n${inOtherTab.text}`);

    // The next account signs in under the open box.
    write("And the dates");
    send("failed", "And the dates");
    browser.at.watched = [...browser.at.watched, "And the dates"];
    await closeAccountLifetime();
    openAccountLifetime("bob");
    await settled();
    keepBoxWords();
    await settled();
    expect([...values.keys()].filter((key) => key.includes("bob") && key.includes("ada"))).toEqual(
      [],
    );
    expect(draft()).toBe("");
    await closeAccountLifetime();
    openAccountLifetime("ann");
    await settled();
    expect(useHeldWords.getState().byProject["p-ada"]).toMatchObject({
      text: "And the dates",
      sending: "lost",
    });
    expect(browser.at.nowhere).toEqual([]);
  } finally {
    await browser.restore();
  }
});

// witness: apps/web/src/zerops/heldWords.ts | if (saveComposerDrafts() || page === null) { → if (saveComposerDrafts() || page !== null) {
it("CDS-HELDWORDS-LETGO: Words leave their hold only once storage has their draft, a closed tab's only once it has them under this one, and those left beside a draft are never sent by themselves; breaks: a nearly full storage or a second tab ends a message whose send failed.", async () => {
  const browser = stubBrowser();
  const { values, other, at } = browser;
  const stored = (kind: string, text: string) =>
    [...values].some(([key, raw]) => key.includes(kind) && raw.includes(text));
  const heldNow = () => useHeldWords.getState().byProject["p-ada"];
  const theirs = accountStorageKeyOf("ann", "mate:held-words:other-tab");
  const long = "x".repeat(2_000);
  const inOtherTab = "From the other tab".repeat(20);
  const reopen = async () => {
    await closeAccountLifetime();
    openAccountLifetime("ann");
    await settled();
  };
  try {
    values.set(
      theirs,
      JSON.stringify({
        "p-ada": {
          ...{ projectId: "p-ada", name: "Ada", threadId: "talk-ada" },
          ...{ text: inOtherTab, at: 1_000, sending: "yes" },
        },
      }),
    );
    openAccountLifetime("ann");
    await settled();
    // No room for a draft beside the hold: they stay held, whatever the next box writes to Ada.
    const { write } = pressed();
    write(long);
    send("failed", long);
    at.watched = [long, inOtherTab];
    at.limit = browser.used() + 500;
    closeBoxWords();
    write("And the dates");
    write("");
    closeBoxWords();
    expect([stored("held-words", long), stored("composer", long)]).toEqual([true, false]);

    // Room again: the next page leaves them at Ada.
    at.limit = Infinity;
    await reopen();
    expect(heldNow()?.sending).toBe("lost");
    endHeldWords(heldNow()!, "unsure", { threadRef, failure: null, open: () => {} });
    expect([stored("held-words", long), stored("composer", long)]).toEqual([false, true]);

    // The other tab closes while there is no room for its words twice: they stay under it.
    at.limit = browser.used() + 100;
    other.resolve();
    await settled();
    expect([heldNow(), values.has(theirs)]).toEqual([undefined, true]);

    // Room again, but this tab's box has a failed message: the other's come once that one left.
    at.limit = Infinity;
    write("And the dates");
    send("failed", "And the dates");
    expect(heldNow()?.text).toBe("And the dates");
    closeBoxWords();
    expect(heldNow()).toMatchObject({ text: inOtherTab, sending: "lost" });

    // Never sent, and no room for their draft: the next page does not send them either.
    holdMateWords({ projectId: "p-ada", name: "Ada", threadId: "talk-ada", text: inOtherTab });
    at.limit = browser.used() + 100;
    endHeldWords(heldNow()!, "choice", { threadRef, failure: null, open: () => {} });
    at.limit = Infinity;
    await reopen();
    expect(heldNow()).toMatchObject({ text: inOtherTab, sending: "lost" });
    expect(at.nowhere).toEqual([]);
  } finally {
    await browser.restore();
  }
});

// witness: apps/web/src/zerops/heldWords.ts | input.ended === "refused" || held.refused !== undefined ? → input.ended === "refused" ?
it("CDS-HELDWORDS-REFUSED: Words a Mate refused are still not sent on the next page, with the Mate's reason, and ones whose answer was lost may be there; breaks: a reload says a Mate may have a message it refused.", async () => {
  const browser = stubBrowser();
  const heldNow = () => useHeldWords.getState().byProject["p-ada"]!;
  const afterReload = async (step: "failed" | "unsure", failure: string | null) => {
    pressed();
    heldWordsGoing(heldNow(), "command-1");
    endHeldWords(heldNow(), step, { threadRef, failure, open: () => {} });
    await closeAccountLifetime();
    openAccountLifetime("ann");
    await settled();
    return [heldNow().refused, heldWordsStep({ ...READ, held: heldNow() })];
  };
  try {
    openAccountLifetime("ann");
    await settled();
    expect(await afterReload("failed", "Ada is archived.")).toEqual(["Ada is archived.", "failed"]);
    expect(await afterReload("unsure", null)).toEqual([undefined, "unsure"]);
  } finally {
    await browser.restore();
  }
});
