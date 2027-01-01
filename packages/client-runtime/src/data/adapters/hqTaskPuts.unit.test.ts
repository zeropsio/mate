import type { HqPutTaskRequest, HqWebhookView } from "@t3tools/shared/hqIntake";
import { taskPicturePath } from "@t3tools/shared/taskPictures";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { HqError } from "../../zerops/hq/client.ts";
import { appTaskPut, taskSourceSetting } from "../projections/hqTaskSources.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeTaskSourceSettings } from "./hqTaskSources.ts";

type TaskSourceApi = Parameters<typeof makeTaskSourceSettings>[0]["api"];
const APP = { orgId: "org", appId: "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b" };
const FROM = { mateProjectId: "mate", conversationId: "talk" };
const ASK: HqPutTaskRequest = { title: "Fix the header", brief: "It is cut", from: FROM };
const lost = () => new HqError({ kind: "uncertain", code: "uncertain", message: "No answer." });
const refusal = () =>
  new HqError({ kind: "refused", code: "conflict", status: 409, message: "Not now." });

/** A clock whose every wait is over at once, its time moved on by it. */
function waitsOver(): Clock.Clock {
  let now = 0;
  return {
    ...Clock.Clock.defaultValue(),
    currentTimeMillisUnsafe: () => now,
    currentTimeMillis: Effect.sync(() => now),
    sleep: (wait) =>
      Effect.sync(() => {
        now += Duration.toMillis(wait);
      }),
  };
}

/** An HQ that answers only the calls given; every other call fails. */
function hqWith(faked: Partial<TaskSourceApi>) {
  const store = makeAccountStore(AtomRegistry.make());
  let next = 0;
  const sources = makeTaskSourceSettings({
    store,
    clock: waitsOver(),
    makeId: () => `press-${++next}`,
    api: new Proxy(faked, {
      get: (target, name) => Reflect.get(target, name) ?? (() => Promise.reject(new Error("v0"))),
    }) as TaskSourceApi,
  });
  return {
    sources,
    store,
    close: () => {
      sources.close();
      store.close();
    },
  };
}

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | const requestId = open ?? newId; → const requestId = newId;
it("AD-CARDAGAIN: A card whose press never got an answer asks for that answer when pressed again, and after a refusal it puts its task as a new press of the same card", async () => {
  const sent: Array<HqPutTaskRequest & { readonly pressId: string }> = [];
  let answer: "lost" | "refused" | "made" = "lost";
  const hq = hqWith({
    putAppTask: async (_app, request) => {
      sent.push(request);
      if (answer === "lost") throw lost();
      if (answer === "refused") throw refusal();
      return { taskId: "t1", made: true };
    },
  });
  try {
    const first = hq.sources.putTask(APP, "ask-1", ASK);
    expect(await first).toBeNull();
    const asked = sent.length;
    expect(asked).toBeGreaterThan(1);
    const action = () =>
      appTaskPut.derive(readsOfState(hq.store.state()), { ...APP, card: "ask-1" }).kind;
    expect(action()).toBe("unresolved");

    answer = "refused";
    expect(await hq.sources.putTask(APP, "ask-1", ASK)).toBeNull();
    expect(action()).toBe("failed");
    expect(new Set(sent.map((request) => request.pressId))).toEqual(new Set(["press-1"]));

    answer = "made";
    expect(await hq.sources.putTask(APP, "ask-1", ASK)).toEqual({ taskId: "t1", made: true });
    expect(sent.at(-1)?.pressId).not.toBe("press-1");
    expect(new Set(sent.map((request) => request.requestId)).size).toBe(1);
  } finally {
    hq.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | from: { ...write.request.from, itemId: undefined } → from: write.request.from
it("AD-CARDMOVED: A card whose answer was lost asks for that answer when pressed again though the conversation went on since, and with other words it is a new press; breaks: the person is told that what they wrote is not in the task that holds exactly their words", async () => {
  const sent: string[] = [];
  const hq = hqWith({
    putAppTask: async (_app, request) => {
      sent.push(request.pressId ?? "");
      throw lost();
    },
  });
  const put = async (itemId: string, brief: string) => {
    const from = { ...FROM, itemId };
    const answer = hq.sources.putTask(APP, "ask-1", { ...ASK, brief, from });
    await answer;
  };
  try {
    await put("m-1", "It is cut");
    await put("m-2", "It is cut");
    expect(new Set(sent)).toEqual(new Set(["press-1"]));
    await put("m-2", "It is cut on phones");
    expect(sent.at(-1)).not.toBe("press-1");
  } finally {
    hq.close();
  }
});

// witness: packages/client-runtime/src/data/operations/executors/hqTaskSources.ts | if (paths.length > 0) picturePaths.set(requestId, paths); → if (paths.length > 9) picturePaths.set(requestId, paths);
it("AD-PICTUREONCE: A put sent again after a lost answer names the pictures it already sent, and sends none again", async () => {
  const briefs: string[] = [];
  let kept = 0;
  const hq = hqWith({
    putTaskPicture: async (appId) => {
      const id = `9e8d7c6b-5a49-4382-b1a0-f9e8d7c6b5a${++kept}`;
      return { appId, id, path: taskPicturePath(appId, id) };
    },
    putAppTask: async (_app, request) => {
      briefs.push(request.brief);
      if (briefs.length === 1) throw lost();
      return { taskId: "t1", made: false };
    },
  });
  try {
    const picture = new Blob(["a"], { type: "image/png" });
    const put = hq.sources.putTask(APP, "draft", { ...ASK, brief: "[Picture 1]" }, [picture]);
    expect(await put).toEqual({ taskId: "t1", made: false });
    expect(briefs).toHaveLength(2);
    expect(briefs[1]).toBe(briefs[0]);
    expect(kept).toBe(1);
  } finally {
    hq.close();
  }
});

// witness: packages/client-runtime/src/data/operations/executors/hqTaskSources.ts | options.answeredPlan(requestId, { taskIds: put.taskIds, made: put.made }); → options.answeredPlan(requestId, { taskIds: put.taskIds.toSorted(), made: put.made });
it("AD-PLANRETURN: A plan whose answer was lost comes back with all its tasks in the order they were put", async () => {
  const sent: unknown[] = [];
  const hq = hqWith({
    planAppTasks: async (_app, request) => {
      sent.push(request);
      if (sent.length === 1) throw lost();
      return { taskIds: ["t3", "t1", "t2"], made: false };
    },
  });
  try {
    const plan = hq.sources.planTasks(APP, "ask-1", {
      from: FROM,
      tasks: ["c", "a", "b"].map((key) => ({ key, title: key, brief: key, needs: [] })),
    });
    expect(await plan).toEqual({ taskIds: ["t3", "t1", "t2"], made: false });
    expect(sent[1]).toEqual(sent[0]);
  } finally {
    hq.close();
  }
});

// witness: packages/client-runtime/src/data/operations/hqTaskSources.ts | replayByRequestId: ({ write }) => isReplayedWrite(write), → replayByRequestId: ({ write }) => isReplayedWrite(write) && write.kind !== "webhook-make",
it("AD-HOOKLOST: A webhook whose answer was lost shows its original secret once HQ answers the same request, and no operation keeps it", async () => {
  const hook: HqWebhookView = {
    id: "w1",
    name: "Builds",
    url: "https://hq.example/w1",
    secret: "v-secret",
  } as HqWebhookView;
  const sent: string[] = [];
  const hq = hqWith({
    webhooks: async () => [],
    makeWebhook: async (_app, request) => {
      sent.push(request.requestId);
      if (sent.length === 1) throw lost();
      return hook;
    },
  });
  const close = hq.sources.holdWebhooks(APP);
  try {
    const making = hq.sources.write(APP, { kind: "webhook-make", name: "Builds" });
    await making;
    const shown = taskSourceSetting.derive(readsOfState(hq.store.state()), {
      ...APP,
      family: "hqAppWebhooks",
    }).revealed;
    expect(shown).toEqual(hook);
    expect(sent).toEqual(["press-1", "press-1"]);
    expect(JSON.stringify([...hq.store.state().operations])).not.toContain("v-secret");
  } finally {
    close();
    hq.close();
  }
});
