import {
  makeAccountStore,
  type SavedPress,
  type OperationExecutor,
} from "@t3tools/client-runtime/data";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { noticeDoor } from "~/lib/notices";
import { accountOperations } from "./accountOperations";
import {
  accountLocalStorage,
  accountStorageKey,
  openAccountLifetime,
  closeAccountLifetime,
} from "./accountLifetime";

const values = new Map<string, string>();
const original = Object.getOwnPropertyDescriptor(globalThis, "window");
const address = "https://hq.invalid:443/";
const link = { appId: "app", number: 3 };
const press = {
  kind: "accept-revision",
  orgId: "org",
  requestId: "one",
  sentAt: 1,
  link,
} as const satisfies SavedPress;
const next = { kind: "merge-reviewed-change", orgId: "org", link, expectedVersion: 2 } as const;
const key = (id: string) => "hq-press:https%3A%2F%2Fhq.invalid:org:" + id;
const NOW = 1_800_000_000_000;
const realNow = Date.now;
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  Date.now = () => NOW;
  values.clear();
  const localStorage = {
    get length() {
      return values.size;
    },
    key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
    removeItem: (k: string) => void values.delete(k),
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      localStorage,
      CustomEvent,
      document: new EventTarget(),
    }),
  });
  openAccountLifetime("viewer");
});
afterEach(async () => {
  Date.now = realNow;
  await closeAccountLifetime();
  if (original) Object.defineProperty(globalThis, "window", original);
  else Reflect.deleteProperty(globalThis, "window");
});

function tab(orgId = "org", submit: OperationExecutor["submit"] = kitExecutors.hq.submit) {
  const registry = AtomRegistry.make();
  const asked: string[] = [];
  const said: string[] = [];
  const answers = new Map<string, (result: "done" | "refused" | "lost") => void>();
  const ops = accountOperations(makeAccountStore(registry), registry, {
    ...kitExecutors,
    hq: {
      ...kitExecutors.hq,
      submit,
      // Written by hand until the settlement recordings arrive.
      settlePress: ({ requestId }) =>
        Effect.callback((resume) => {
          asked.push(requestId);
          answers.set(requestId, (result) =>
            resume(
              result === "lost"
                ? Effect.fail("retry" as const)
                : Effect.succeed(
                    result === "done"
                      ? { became: "done" }
                      : { became: "refused", code: "revision_moved", reason: "revision_moved" },
                  ),
            ),
          );
        }),
    },
  });
  ops.onPressAnswer(press, (message) => said.push(message));
  const stop = ops.observePresses(orgId, address);
  return {
    ops,
    stop,
    asked,
    said,
    answers,
    read: registry.get.bind(registry),
    view: () => registry.get(ops.lastChangePressOf(press)),
  };
}

// witness: apps/web/src/zerops/pressWindow.ts | if (name.startsWith(prefix)) acquire(name, readKept(name)); → if(name===prefix)acquire(name,readKept(name));
it("CDS-RETURNPRESS: A reopened page follows the outstanding change before offering a new press", async () => {
  for (const [requestId, body] of [
    ["invalid", { kind: "release" }],
    ["wrong", { orgId: "other" }],
    ["missing", { link: null }],
  ] as const)
    accountLocalStorage.setItem(key(requestId), JSON.stringify({ ...press, requestId, ...body }));
  accountLocalStorage.setItem(key("one"), JSON.stringify(press));
  const page = tab();
  expect(page.ops.pressId(next).requestId).toBe("one");
  await turn();
  expect(page.asked).toEqual(["one"]);
  page.answers.get("one")?.("done");
  await turn();
  expect(page.ops.pressId(next).requestId).not.toBe("one");
  expect(accountLocalStorage.getItem(key("one"))).toBeNull();
});

// witness: apps/web/src/zerops/pressWindow.ts | if (newValue) → if (!newValue)
it("CDS-TWOPRESSES: Two tabs retain both independently outstanding press IDs", async () => {
  accountLocalStorage.setItem(key("one"), JSON.stringify(press));
  const page = tab();
  const another = { ...press, requestId: "two" };
  window.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: accountStorageKey(key("two")),
      newValue: JSON.stringify(another),
      oldValue: null,
    }),
  );
  await turn();
  expect(page.asked).toEqual(["one", "two"]);
  page.answers.get("one")?.("done");
  await turn();
  expect(page.ops.pressId(next).requestId).toBe("two");
  page.answers.get("two")?.("done");
});

// witness: apps/web/src/zerops/pressWindow.ts | if (!present(press, event)) { → if(!accountLocalStorage.getItem(key(press.requestId)))return; if(!present(press,event)){
it("CDS-TWOREFUSALS: Both open cards show one recovered refusal even when one tab removes the shared key first", async () => {
  accountLocalStorage.setItem(key("one"), JSON.stringify(press));
  const a = tab(),
    b = tab();
  await turn();
  a.answers.get("one")?.("refused");
  await turn();
  expect(values.size).toBe(0);
  window.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: accountStorageKey(key("one")),
      oldValue: JSON.stringify(press),
      newValue: null,
    }),
  );
  b.answers.get("one")?.("refused");
  await turn();
  expect([a.said, b.said]).toEqual(
    Array(2).fill(["It changed since you saw it, so nothing was done."]),
  );
});

// witness: apps/web/src/zerops/pressWindow.ts | draw(entry.press, null, true); → finish(entry,true);
it("CDS-PRESSOWNER: A change of account or organisation hides the old press and fences a late answer", async () => {
  accountLocalStorage.setItem(key("one"), JSON.stringify(press));
  const a = tab();
  await turn();
  a.stop();
  const b = tab("other");
  a.answers.get("one")?.("refused");
  await turn();
  expect([a.said, b.asked]).toEqual([[], []]);
  openAccountLifetime("another");
  const c = tab();
  await turn();
  expect(c.asked).toEqual([]);
  expect(values.size).toBe(1);
});

// witness: apps/web/src/zerops/pressWindow.ts | pending.set(requestId, entry); → if(accountLocalStorage.getItem(key(requestId)))pending.set(requestId,entry);
it("CDS-PRESSFULL: A press leaves under its own ID even when browser storage is full or forbidden", async () => {
  for (const name of ["QuotaExceededError", "SecurityError"]) {
    window.localStorage.setItem = () => {
      throw new DOMException("Blocked", name);
    };
    const sent: string[] = [];
    const started = Promise.withResolvers<void>();
    const page = tab("org", (id) => {
      started.resolve();
      sent.push(id);
      if (sent.length === 1)
        return Effect.fail({ outcome: "uncertain-acceptance", message: "Lost" });
      return Effect.succeed({
        requestId: id,
        operationId: id,
        executor: "hq",
        affected: [],
        handles: [],
        acceptance: { kind: "accepted" },
        outcome: { kind: "pending" },
      });
    });
    const { requestId } = page.ops.pressId(next);
    const wait = globalThis.setTimeout;
    globalThis.setTimeout = ((then: () => void) => wait(then, 0)) as typeof setTimeout;
    try {
      const answer = page.ops.press(next);
      await started.promise;
      expect(page.ops.pressId({ ...next, expectedVersion: 3 }).requestId).toBe(requestId);
      await answer;
      expect(sent).toEqual([requestId, requestId]);
    } finally {
      globalThis.setTimeout = wait;
    }
    page.stop();
  }
});

// witness: apps/web/src/zerops/accountOperations.ts | held.kind === body.kind && → held.kind !== body.kind ||
// witness: apps/web/src/zerops/accountOperations.ts | if (!("link" in press)) return answeredHere.has(press.requestId); → if (!("link" in press)) return true;
it("CDS-RETURN-RELEASE: A reopened page asks how its release ended before another may leave, and says its no; breaks: Release pressed again on return makes a second release, or a refused one is never told", async () => {
  const release = {
    kind: "release",
    orgId: "org",
    appId: "app",
    tag: "v2",
    requestId: "one",
    sentAt: 1,
  } as const satisfies SavedPress;
  accountLocalStorage.setItem(key("one"), JSON.stringify(release));
  accountLocalStorage.setItem(key("two"), JSON.stringify({ ...release, basis: "r1.x" }));
  const sent: string[] = [];
  const { add, stacked } = noticeDoor;
  const told: unknown[] = [];
  Object.assign(noticeDoor, {
    stacked: (notice: { title: unknown; description: unknown }) => {
      told.push([notice.title, notice.description]);
      return {};
    },
    add: () => "notice",
  });
  const page = tab("org", (id, intent) => {
    sent.push(id);
    return kitExecutors.hq.submit(id, intent);
  });
  await turn();
  expect(page.asked).toEqual(["one"]);
  const back = {
    kind: "roll-back",
    orgId: "org",
    appId: "app",
    tag: "v1",
    basis: "rb1.x",
  } as const;
  expect(await page.ops.press(back)).toMatchObject({
    requestId: "one",
    progress: {
      stage: "unsent",
      reason: "Another release or roll back isn't confirmed yet. Try again once it is.",
    },
  });
  const again = {
    kind: "release",
    orgId: "org",
    appId: "app",
    groupHead: "m",
    entries: [],
  } as const;
  const stageOf = async (tag: string) =>
    (await page.ops.press({ ...again, tag, basis: "r1.x" })).progress.stage;
  expect([await stageOf("v2"), await stageOf("v3")]).toEqual(["uncertain", "unsent"]);
  expect(sent).toEqual([]);
  page.answers.get("one")?.("refused");
  await turn();
  Object.assign(noticeDoor, { add, stacked });
  expect(told).toEqual([
    ["v2 wasn't released", "It changed since you saw it, so nothing was done."],
  ]);
  expect(page.ops.pressId(back).requestId).not.toBe("one");
});

const letGo = (press: SavedPress) =>
  window.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: accountStorageKey(key(press.requestId)),
      oldValue: JSON.stringify(press),
      newValue: null,
    }),
  );

// witness: apps/web/src/zerops/pressWindow.ts | if (held.leave === undefined) check(held); → if (held) check(held);
it("CDS-TABENDED: A press its own window let go of holds nothing in another, which asks nothing; breaks: an ordinary press blocks a second window, or that window closes the ID of a press HQ never took and its next try is refused", async () => {
  const fresh = { ...press, sentAt: NOW };
  accountLocalStorage.setItem(key("one"), JSON.stringify(fresh));
  const page = tab();
  letGo({ ...fresh, requestId: "unknown" });
  await turn();
  expect(page.view()?.view).toBe("checking");
  accountLocalStorage.removeItem(key("one"));
  letGo(fresh);
  await turn();
  expect(page.asked).toEqual([]);
  expect(page.view()?.view).toBeUndefined();
  expect(page.ops.pressId(next).requestId).not.toBe("one");
});

// witness: apps/web/src/zerops/accountOperations.ts | held.kind === body.kind && → true &&
it("CDS-BACKWAITS: A Send back behind another act's unanswered press was not sent and goes after it; breaks: the Mate has the person's words and the Draft is never sent back", async () => {
  accountLocalStorage.setItem(key("one"), JSON.stringify(press));
  const sent: string[] = [];
  const page = tab("org", (id, intent) => {
    sent.push(intent.kind);
    return kitExecutors.hq.submit(id, intent);
  });
  const back = {
    kind: "send-back-draft",
    orgId: "org",
    link,
    expectedHeads: {},
    expectedText: "text",
  } as const;
  await turn();
  expect((await page.ops.press(next)).progress.stage).toBe("unsent");
  expect((await page.ops.press(back)).progress.stage).toBe("unsent");
  page.answers.get("one")?.("done");
  await turn();
  void page.ops.press(back);
  await turn();
  expect(sent).toEqual(["send-back-draft"]);
});

// witness: apps/web/src/zerops/pressWindow.ts | oldValue === null ? SENT_ELSEWHERE_MS : CHECK_AFTER_MS → CHECK_AFTER_MS
it("CDS-STILLSENDING: A press another window has just sent is left to that window for a minute; breaks: a second window settles it after ten seconds and the slow press it overtook is refused as gone", async () => {
  const page = tab();
  const sent = (requestId: string, ago: number) => {
    const body = JSON.stringify({ ...press, requestId, sentAt: NOW - ago });
    accountLocalStorage.setItem(key(requestId), body);
    window.dispatchEvent(
      Object.assign(new Event("storage"), {
        key: accountStorageKey(key(requestId)),
        oldValue: null,
        newValue: body,
      }),
    );
  };
  sent("slow", 20_000);
  sent("left", 60_000);
  await turn();
  expect(page.asked).toEqual(["left"]);
  page.stop();
});

// witness: apps/web/src/zerops/accountOperations.ts | windowPresses?.ask(held.requestId); →
it("CDS-NOTNOWLOST: A Not now whose answer HQ could not give stands free and asks again when pressed; breaks: it says Answering with no word and no way on", async () => {
  const notNow = {
    kind: "decline-version-merge-ask",
    orgId: "org",
    link,
    askedAt: "2026-12-30T10:00:00Z",
  } as const;
  accountLocalStorage.setItem(key("one"), JSON.stringify({ ...press, kind: notNow.kind }));
  const page = tab();
  const act = () => page.read(page.ops.actOf(notNow));
  await turn();
  expect(act()?.stage).toBe("working");
  page.answers.get("one")?.("lost");
  await turn();
  expect(act()?.stage).toBe("unconfirmed");
  await page.ops.press(notNow);
  await turn();
  expect(page.asked).toEqual(["one", "one"]);
  expect(act()?.stage).toBe("working");
  page.stop();
});

// witness: apps/web/src/zerops/accountOperations.ts | attempt.body === JSON.stringify(body) → true
it("CDS-BACKNEWER: A Send back of a newer version goes after the one on its way for the older; breaks: HQ refuses the older as moved and the newer stays ready to accept", async () => {
  const sent: string[] = [];
  const page = tab("org", (id) => {
    sent.push(id);
    return Effect.never;
  });
  const back = (head: string) =>
    ({
      kind: "send-back-draft",
      orgId: "org",
      link,
      expectedHeads: { code: head },
      expectedText: "text",
    }) as const;
  void page.ops.press(back("old"));
  await turn();
  expect((await page.ops.press(back("old"))).progress.stage).toBe("uncertain");
  expect((await page.ops.press(back("new"))).progress.stage).toBe("unsent");
  expect(sent).toHaveLength(1);
  page.stop();
});

// witness: apps/web/src/zerops/accountOperations.ts | : body.kind !== "send-back-draft") → : true)
it("CDS-BACKELSEWHERE: A Send back waits behind one another window sent, whose version this page does not know; breaks: it is taken for sent, the Mate has the words and the newer version stays ready to accept", async () => {
  accountLocalStorage.setItem(key("one"), JSON.stringify({ ...press, kind: "send-back-draft" }));
  const sent: string[] = [];
  const page = tab("org", (id) => {
    sent.push(id);
    return Effect.never;
  });
  const back = {
    kind: "send-back-draft",
    orgId: "org",
    link,
    expectedHeads: { code: "new" },
    expectedText: "text",
  } as const;
  await turn();
  const first = page.ops.press(back).then(({ progress }) => progress.stage);
  expect(await Promise.race([first, turn()])).toBe("unsent");
  page.answers.get("one")?.("done");
  await turn();
  void page.ops.press(back);
  await turn();
  expect(sent).toHaveLength(1);
  page.stop();
});

// witness: apps/web/src/zerops/pressWindow.ts | seen.delete(held.press.requestId); →
it("CDS-SENTAGAIN: A press let go of and sent again under its ID is followed again in a second window; breaks: the second window shows the change as free while it is being accepted", async () => {
  const fresh = { ...press, sentAt: NOW };
  const page = tab();
  const sent = () =>
    window.dispatchEvent(
      Object.assign(new Event("storage"), {
        key: accountStorageKey(key("one")),
        oldValue: null,
        newValue: JSON.stringify(fresh),
      }),
    );
  sent();
  letGo(fresh);
  expect(page.view()?.view).toBeUndefined();
  sent();
  expect(page.view()?.view).toBe("checking");
  page.stop();
});

// witness: packages/client-runtime/src/data/operations/coordinator.ts | Effect.sync(() => store.dispatch({ kind: "operation-lookup-failed", requestId })); → Effect.void;
it("CDS-LEFTORG: A press answered after its organization was left is asked about when pressed again there; breaks: the button says Accepting until the page is loaded anew", async () => {
  const answer = Promise.withResolvers<void>();
  const page = tab("org", (id) =>
    Effect.as(
      Effect.promise(() => answer.promise),
      {
        requestId: id,
        operationId: id,
        executor: "hq",
        affected: [],
        handles: [],
        acceptance: { kind: "accepted" },
        outcome: { kind: "pending" },
      } as const,
    ),
  );
  void page.ops.press(next);
  await turn();
  const { requestId } = page.ops.pressId(next);
  page.ops.observePresses("other", address);
  answer.resolve();
  await turn();
  values.clear();
  page.ops.observePresses("org", address);
  Date.now = () => NOW + 60_000;
  void page.ops.press(next);
  await turn();
  expect(page.asked).toEqual([requestId]);
  page.stop();
});

// witness: apps/web/src/zerops/pressWindow.ts | !press.withNote && → true &&
it("CDS-NOTEKEPT: A Send back with a note that the change moved under says so after a lost answer, and one whose words the Mate already has stays silent; breaks: the person's note is gone and nothing says it", async () => {
  const back = { ...press, kind: "send-back-draft" as const };
  for (const [saved, said] of [
    [{ ...back, withNote: true }, ["It changed since you saw it, so nothing was done."]],
    [back, []],
  ] as const) {
    accountLocalStorage.setItem(key("one"), JSON.stringify(saved));
    const page = tab();
    await turn();
    page.answers.get("one")?.("refused");
    await turn();
    expect(page.said).toEqual(said);
    page.stop();
  }
});

// witness: packages/client-runtime/src/data/operations/flowWrites.ts | "note" in intent && intent.note → false
it("CDS-NOTESAVED: A Send back with a note is saved as one that had words, without the words; breaks: a later visit cannot tell the lost note from a message the Mate has, or the note stays in the browser", async () => {
  const page = tab("org", () => Effect.never);
  void page.ops.press({
    kind: "send-back-draft",
    orgId: "org",
    link,
    expectedHeads: {},
    expectedText: "text",
    note: "private words",
  });
  await turn();
  const [kept] = [...values.values()];
  expect(JSON.parse(kept ?? "{}")).toMatchObject({ kind: "send-back-draft", withNote: true });
  expect(kept).not.toContain("private words");
  page.stop();
});
