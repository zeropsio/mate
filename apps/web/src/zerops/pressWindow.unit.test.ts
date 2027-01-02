import {
  appTaskWrites,
  makeAccountSettingsReads,
  makeAccountStore,
  readsOfState,
  type SavedChangePress,
  showTaskWrites,
  type SavedPress,
  type OperationExecutor,
} from "@t3tools/client-runtime/data";
import { HqError, type HqApi } from "@t3tools/client-runtime/zerops/hq";
import type { HqTaskPressRequests } from "@t3tools/shared/hqIntake";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { noticeDoor } from "~/lib/notices";
import { accountOperations } from "./accountOperations";
import { accountBrowser } from "./accountBrowser.testing";
import { browserPlatformSignals } from "./browserSignals";
import { taskPressPort } from "./taskPressPort";
import { sendTakeGiven } from "./useTaskSourceSettings";
import { accountLocalStorage, accountStorageKey, openAccountLifetime } from "./accountLifetime";

const values = accountBrowser();
const address = "https://hq.invalid:443/";
const link = { appId: "app", number: 3 };
const press: SavedChangePress = {
  kind: "accept-revision",
  orgId: "org",
  requestId: "one",
  sentAt: 1,
  link,
};
const next = {
  kind: "merge-reviewed-change",
  orgId: "org",
  link,
  variant: "code",
  basis: "merge",
  version: 2,
} as const;
const key = (id: string) => "hq-press:https%3A%2F%2Fhq.invalid:org:" + id;
const NOW = 1_800_000_000_000;
const realNow = Date.now;
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  Date.now = () => NOW;
});
afterEach(() => {
  Date.now = realNow;
});

function tab(orgId = "org", submit: OperationExecutor["submit"] = kitExecutors.hq.submit) {
  const registry = AtomRegistry.make();
  const asked: string[] = [];
  const said: string[] = [];
  const answers = new Map<string, (result: "done" | "refused" | "lost") => void>();
  const store = makeAccountStore(registry);
  const ops = accountOperations(store, registry, {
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
    store,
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
      expect(page.ops.pressId({ ...next, basis: "later", version: 3 }).requestId).toBe(requestId);
      await answer;
      expect(sent).toEqual([requestId, requestId]);
    } finally {
      globalThis.setTimeout = wait;
    }
    page.stop();
  }
});

// witness: apps/web/src/zerops/accountOperations.ts | held.kind === body.kind && → held.kind !== body.kind ||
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

// witness: apps/web/src/zerops/pressWindow.ts | if (kept.leave === undefined) check(kept); → if (kept) check(kept);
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
    basis: "1.text",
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

// witness: apps/web/src/zerops/accountOperations.ts | windowPresses?.sentElsewhere(before.requestId) === true → false
it("CDS-RELEASE-TWOTABS: A release pressed while another window sends the same one waits for its answer and then goes, so HQ decides; breaks: the second window says the release isn't confirmed though HQ holds its result", async () => {
  const release = {
    kind: "release",
    orgId: "org",
    appId: "app",
    tag: "v2",
    basis: "r1.x",
  } as const;
  const other = { ...release, requestId: "one", sentAt: NOW } satisfies SavedPress;
  const sent: string[] = [];
  const page = tab("org", (id) => {
    sent.push(id);
    return Effect.never;
  });
  accountLocalStorage.setItem(key("one"), JSON.stringify(other));
  window.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: accountStorageKey(key("one")),
      oldValue: null,
      newValue: JSON.stringify(other),
    }),
  );
  await turn();
  void page.ops.press({ ...release, groupHead: "m", entries: [] });
  await turn();
  expect(sent).toEqual([]);
  accountLocalStorage.removeItem(key("one"));
  letGo(other);
  await turn();
  await turn();
  expect(sent).toHaveLength(1);
  page.stop();
});

// witness: apps/web/src/zerops/accountOperations.ts | windowPresses?.ask(held.requestId); →
it("CDS-NOTNOWLOST: A Not now whose answer HQ could not give stands free and asks again when pressed; breaks: it says Answering with no word and no way on", async () => {
  const notNow = {
    kind: "decline-version-merge-ask",
    orgId: "org",
    link,
    basis: "decline",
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
      basis: head,
    }) as const;
  void page.ops.press(back("old"));
  await turn();
  expect((await page.ops.press(back("old"))).progress.stage).toBe("uncertain");
  expect((await page.ops.press(back("new"))).progress.stage).toBe("unsent");
  expect(sent).toHaveLength(1);
  page.stop();
  values.clear();
  // Sent by another tab: this one cannot tell of which version, so its own was not sent.
  const elsewhere = { ...press, kind: "send-back-draft" as const };
  accountLocalStorage.setItem(key("one"), JSON.stringify(elsewhere));
  const other = tab();
  await turn();
  expect((await other.ops.press(back("new"))).progress.stage).toBe("unsent");
  other.stop();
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
    basis: "1.new",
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

// witness: apps/web/src/zerops/pressWindow.ts | seen.delete(kept.press.requestId); →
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
    basis: "1.text",
    note: "private words",
  });
  await turn();
  const [kept] = [...values.values()];
  expect(JSON.parse(kept ?? "{}")).toMatchObject({ kind: "send-back-draft", withNote: true });
  expect(kept).not.toContain("private words");
  page.stop();
});

const lostDone: SavedPress = {
  kind: "task-source",
  orgId: "org",
  requestId: "one",
  sentAt: 1,
  appId: "app",
  write: { kind: "task-done", taskId: "tea", basis: "take-1" },
};

/** The Board's presses of one page, each send answered by `answer`. */
function boardOf(page: ReturnType<typeof tab>, answer: () => Promise<object>, orgId = "org") {
  const sent: Array<readonly [string, HqTaskPressRequests[keyof HqTaskPressRequests]]> = [];
  let ids = 0;
  const api = {
    pressAppTask: (_app: string, _task: string, verb: string, request: never) => {
      sent.push([verb, request]);
      return answer();
    },
    appTasks: () => new Promise(() => {}),
  } as unknown as HqApi;
  const scope = makeAccountSettingsReads(
    page.store,
    () => `press-${++ids}`,
    browserPlatformSignals,
    taskPressPort(page.store),
  ).show({ orgId, api });
  const host = scope?.settingsReadHost(api, "taskSources");
  if (!host) throw new Error("no task host");
  return { sent, host };
}
const TEA = { orgId: "org", appId: "app" };

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | if (held?.intent.kind === "task-source" && awaitsAnswer(held)) { → if (held?.intent.kind === "task-source" && !awaitsAnswer(held)) {
it("CDS-PRESSRETURN: A reloaded lost Done settles before another send; breaks: another Done leaves while HQ still has the first one's answer", async () => {
  accountLocalStorage.setItem(key("one"), JSON.stringify(lostDone));
  const page = tab();
  const { sent, host } = boardOf(page, async () => ({}));
  await turn();
  expect(page.asked).toEqual(["one"]);
  const again = await host.doneTask(TEA, "tea", "take-1");
  const other = await host.releaseTask(TEA, "tea", "take-1");
  expect([again.kind, other, sent]).toEqual([
    "unknown",
    { kind: "refused", words: "Mate is checking what happened." },
    [],
  ]);
  page.answers.get("one")?.("done");
  await turn();
  expect(accountLocalStorage.getItem(key("one"))).toBeNull();
  expect(await host.doneTask(TEA, "tea", "take-2")).toEqual({ kind: "done" });
  expect(sent).toEqual([["done", { requestId: "press-1", basis: "take-2" }]]);
  page.stop();
});

// witness: apps/web/src/zerops/accountOperations.ts | if (view === null) letTaskPressGo(store, press); → if (view === null) return;
it("CDS-TASKLETGO: A task's press another window let go of holds nothing here, and the next press on the task leaves; breaks: after a Take in one window its Put back in the other says Mate is checking until the page is loaded again", async () => {
  const taken: SavedPress = {
    ...lostDone,
    sentAt: NOW,
    write: { kind: "task-take", taskId: "tea", mateProjectId: "mate", wordsMark: "words" },
  };
  const page = tab();
  const { sent, host } = boardOf(page, async () => ({}));
  const body = JSON.stringify(taken);
  accountLocalStorage.setItem(key("one"), body);
  window.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: accountStorageKey(key("one")),
      oldValue: null,
      newValue: body,
    }),
  );
  expect((await host.releaseTask(TEA, "tea", "take-1")).kind).toBe("refused");
  accountLocalStorage.removeItem(key("one"));
  letGo(taken);
  expect(await host.releaseTask(TEA, "tea", "take-1")).toEqual({ kind: "done" });
  expect([page.asked, sent]).toEqual([
    [],
    [["release", { requestId: "press-1", basis: "take-1" }]],
  ]);
  page.stop();
});

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | if (held.submission !== "uncertain" && held.submission !== "uncertain-unasked") return; → if (held.submission !== "uncertain") return;
it("CDS-TASKUNASKED: A task's press another window let go of after HQ could not be asked about it here holds nothing here; breaks: after a Take in one window its Put back in the other sends nothing until the page is loaded again", async () => {
  const taken: SavedPress = {
    ...lostDone,
    sentAt: NOW - 120_000,
    write: { kind: "task-take", taskId: "tea", mateProjectId: "mate", wordsMark: "words" },
  };
  accountLocalStorage.setItem(key("one"), JSON.stringify(taken));
  const page = tab();
  const { sent, host } = boardOf(page, async () => ({}));
  await turn();
  expect(page.asked).toEqual(["one"]);
  page.answers.get("one")?.("lost");
  await turn();
  expect((await host.releaseTask(TEA, "tea", "take-1")).kind).toBe("refused");
  accountLocalStorage.removeItem(key("one"));
  letGo(taken);
  expect(await host.releaseTask(TEA, "tea", "take-1")).toEqual({ kind: "done" });
  expect(sent).toEqual([["release", { requestId: "press-1", basis: "take-1" }]]);
  page.stop();
});

// witness: packages/client-runtime/src/data/operations/boardRefusal.ts | if (cause.reason === "failure_moved") → if (cause.reason === "failure-moved")
it("CDS-PRESSREAD: A Retry whose answer was lost goes again for the failure the person saw, and only the next press starts on the latest; breaks: a new failure is retried by a press made on the one before it", async () => {
  const page = tab();
  const refused = new HqError({
    kind: "refused",
    code: "conflict",
    reason: "failure_moved",
    status: 409,
    message: "conflict",
  });
  const lost = new HqError({ kind: "uncertain", code: "uncertain", message: "lost" });
  const answers = [() => Promise.reject(lost), () => Promise.reject(refused), async () => ({})];
  const { sent, host } = boardOf(page, () => answers.shift()!());
  const wait = globalThis.setTimeout;
  globalThis.setTimeout = ((then: () => void) => wait(then, 0)) as typeof setTimeout;
  try {
    const first = host.retryTask(TEA, "tea", "failure-1");
    expect(await host.retryTask(TEA, "tea", "failure-2")).toEqual({
      kind: "refused",
      words: "This task failed again. Check the latest failure.",
    });
    expect((await first).kind).toBe("refused");
    expect(await host.retryTask(TEA, "tea", "failure-2")).toEqual({ kind: "done" });
  } finally {
    globalThis.setTimeout = wait;
  }
  expect(sent).toEqual([
    ["retry", { requestId: "press-1", basis: "failure-1" }],
    ["retry", { requestId: "press-1", basis: "failure-1" }],
    ["retry", { requestId: "press-2", basis: "failure-2" }],
  ]);
  page.stop();
});

// witness: packages/client-runtime/src/data/operations/coordinator.ts | if (refused) yield* settleFault(fault, requestId, intent); → if (press && kept) options.onPress?.(press, "forget"); if (refused) yield* settleFault(fault, requestId, intent);
it("CDS-RETRYREFUSED: A Retry whose answer was lost and which HQ then refuses says so on its task, whether the same press heard it or a later page asked; breaks: the press ends and the Board says nothing", async () => {
  const shown = (page: ReturnType<typeof tab>) =>
    appTaskWrites.derive(readsOfState(page.store.state()), { ...TEA, taskIds: ["tea"] })["tea"];
  const page = tab();
  const lost = new HqError({ kind: "uncertain", code: "uncertain", message: "lost" });
  const refused = new HqError({
    kind: "refused",
    code: "conflict",
    reason: "failure_moved",
    status: 409,
    message: "conflict",
  });
  const answers = [lost, refused];
  const { host } = boardOf(page, () => Promise.reject(answers.shift()));
  host.demandApp("hqAppTasks", TEA);
  const wait = globalThis.setTimeout;
  globalThis.setTimeout = ((then: () => void) => wait(then, 0)) as typeof setTimeout;
  try {
    await host.retryTask(TEA, "tea", "failure-1");
  } finally {
    globalThis.setTimeout = wait;
  }
  const same = shown(page);
  const kept = values.size;
  page.stop();

  const retry = { kind: "task-retry", taskId: "tea", basis: "failure-1" };
  accountLocalStorage.setItem(key("one"), JSON.stringify({ ...lostDone, write: retry }));
  const later = tab();
  boardOf(later, async () => ({})).host.demandApp("hqAppTasks", TEA);
  await turn();
  later.answers.get("one")?.("refused");
  await turn();
  expect({ same, kept, later: shown(later) }).toEqual({
    same: {
      kind: "failed",
      verb: "task-retry",
      words: "This task failed again. Check the latest failure.",
    },
    kept: 0,
    later: { kind: "failed", verb: "task-retry", words: expect.any(String) },
  });
  later.stop();
});

/** Runs `act` and names the notices it gave, none of them drawn. */
async function noticesOf(act: () => Promise<void>) {
  const { add } = noticeDoor;
  const told: unknown[] = [];
  Object.assign(noticeDoor, {
    add: ({ title, description }: Parameters<typeof add>[0]) => {
      told.push([title, description]);
      return "notice";
    },
  });
  try {
    await act();
  } finally {
    Object.assign(noticeDoor, { add });
  }
  return told;
}

// witness: apps/web/src/zerops/accountOperations.ts | if (press.kind === "task-source") return taskWritesShown(store, press); → if (press.kind === "task-source") return readsOfState(store.state()).demanded(settingScope("hqAppTasks", press));
it("CDS-REFUSEDUNSEEN: A lost press HQ then refuses is told in a notice unless a screen saying where that task's writes stand is open; breaks: a reading of the Board nobody sees passes for the person having read it", async () => {
  const told = (open: (page: ReturnType<typeof tab>) => void) =>
    noticesOf(async () => {
      accountLocalStorage.setItem(key("one"), JSON.stringify(lostDone));
      const page = tab();
      boardOf(page, async () => ({})).host.demandApp("hqAppTasks", TEA);
      open(page);
      await turn();
      page.answers.get("one")?.("refused");
      await turn();
      page.stop();
    });
  const show = (page: ReturnType<typeof tab>, taskId: string, says: "every" | "task-take") =>
    showTaskWrites(page.store, TEA, [taskId], says);
  const notice = [["Board", expect.any(String)]];
  expect({
    readOnly: await told(() => {}),
    shown: await told((page) => void show(page, "tea", "every")),
    closed: await told((page) => {
      show(page, "tea", "every")();
    }),
    anotherTask: await told((page) => void show(page, "cup", "every")),
    anotherPress: await told((page) => void show(page, "tea", "task-take")),
  }).toEqual({
    readOnly: notice,
    shown: [],
    closed: notice,
    anotherTask: notice,
    anotherPress: notice,
  });
});

// witness: apps/web/src/zerops/useTaskSourceSettings.ts | if (answer.kind !== "done") → if (answer.kind === "done")
it("CDS-TAKEGIVEN: A task taken where Needs you says it, which HQ refuses, is told once in a notice that names it; breaks: the ask leaves and nobody says why the Mate has no task", async () => {
  const take = (answer: () => Promise<object>) =>
    noticesOf(async () => {
      const page = tab();
      const { host } = boardOf(page, answer);
      await sendTakeGiven(host, page.store, TEA, {
        taskId: "tea",
        title: "Tea",
        mateProjectId: "mate",
        wordsMark: "words",
      });
      page.stop();
    });
  const refused = new HqError({
    kind: "refused",
    code: "conflict",
    reason: "task_taken",
    status: 409,
    message: "conflict",
  });
  expect([await take(() => Promise.reject(refused)), await take(async () => ({}))]).toEqual([
    [["Tea", expect.any(String)]],
    [],
  ]);
});

// witness: apps/web/src/zerops/taskPressPort.ts | return window.orgId === orgId ? window.pressSignal(orgId) : inactive; → return alone;
it("CDS-PRESSACCOUNT: A pending task press stays with its account and organisation; breaks: recovery crosses an account switch, or the old page sends after it", async () => {
  accountLocalStorage.setItem(key("one"), JSON.stringify(lostDone));
  const first = tab();
  const { sent, host } = boardOf(first, async () => ({}));
  await turn();
  first.stop();
  void host.releaseTask(TEA, "cup", "take-1");
  await turn();
  const elsewhere = tab("other");
  openAccountLifetime("another");
  const stranger = tab();
  first.answers.get("one")?.("done");
  await turn();
  expect([sent, elsewhere.asked, stranger.asked, values.size]).toEqual([[], [], [], 1]);
  openAccountLifetime("viewer");
  const back = tab();
  await turn();
  expect(back.asked).toEqual(["one"]);
  back.stop();
});
