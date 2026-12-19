import { expect, it } from "vite-plus/test";
import { AtomRegistry } from "effect/reactivity";
import type {
  HqFollow,
  HqFollowLevel,
  HqFollowRequest,
  HqFollowSetting,
  HqFollowValue,
} from "@t3tools/shared/hqFollow";
import { HqError } from "../../zerops/hq/client.ts";
import { followSettings } from "../projections/hqFollow.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeFollow } from "./hqFollow.ts";

type FollowApi = Parameters<typeof makeFollow>[0]["api"];
const ORG: { orgId: string } & HqFollowLevel = { orgId: "v1", level: "organisation" };
const APP: { orgId: string } & HqFollowLevel = { orgId: "v1", level: "application", appId: "v2" };
const MATE: { orgId: string } & HqFollowLevel = { orgId: "v1", level: "mate", projectId: "v3" };

/** An HQ that holds one afterAccept per level and answers each level with what holds there. */
function fakeHq() {
  const held: Record<string, HqFollowValue | null> = {
    organisation: null,
    application: null,
    mate: null,
  };
  const order = ["mate", "application", "organisation"] as const;
  const setting = (
    level: HqFollowLevel["level"],
    fallback: HqFollowValue,
    choices: HqFollowValue[],
  ): HqFollowSetting => {
    const from = order.slice(order.indexOf(level)).find((at) => held[at] !== null);
    return {
      set: held[level] ?? null,
      value: from === undefined ? fallback : (held[from] as HqFollowValue),
      from: from ?? "default",
      setBy: from === undefined ? null : "v4",
      setAt: from === undefined ? null : "2026-12-19T14:00:00.000Z",
      choices,
    };
  };
  const answer = (at: HqFollowLevel): HqFollow => ({
    afterAccept: setting(at.level, "build-once", ["build-once", "follow-main"]),
    afterMerge: {
      set: null,
      value: "every-push",
      from: "default",
      setBy: null,
      setAt: null,
      choices: ["every-push", "manual"],
    },
    may: ["set"],
  });
  return { held, answer };
}

function account(api: FollowApi) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  let id = 0;
  const host = makeFollow({ store, api, makeId: () => `v-request-${++id}` });
  return {
    host,
    read: (key: typeof ORG) => followSettings.derive(readsOfState(store.state()), key),
    until: (ready: () => boolean) =>
      new Promise<void>((resolve) => {
        const stop = store.subscribe(() => check());
        const check = () => {
          if (ready()) {
            stop();
            resolve();
          }
        };
        check();
      }),
    close: () => {
      host.close();
      registry.dispose();
    },
  };
}

/** Lets pending work run until ready holds or a bounded number of turns has passed; the expect after it decides. */
async function settle(ready: () => boolean) {
  for (let turn = 0; turn < 200 && !ready(); turn++)
    await new Promise<void>((next) => setImmediate(next));
}

const valueOf = (read: ReturnType<ReturnType<typeof account>["read"]>) =>
  read.follow.state === "known" ? read.follow.follow.afterAccept : undefined;

// witness: packages/client-runtime/src/data/adapters/hqFollow.ts | reads.againEvery("hqFollow", (other) => other !== id); → ;
it("AD-FOLLOW: A level's save shows HQ's answer there, the levels that inherit it read again and show the new value with where it comes from, and a refused save keeps what HQ holds with HQ's words", async () => {
  const fake = fakeHq();
  let refuse = false;
  const hq = account({
    follow: async (at) => fake.answer(at),
    setFollow: async (at, request: HqFollowRequest) => {
      if (refuse)
        throw new HqError({
          kind: "refused",
          code: "conflict",
          reason: "mate_cannot_hold_stage",
          message: "This Mate cannot hold its main's preview.",
        });
      fake.held[at.level] = request.value;
      return fake.answer(at);
    },
  });
  const stops = [ORG, APP, MATE].map((key) => hq.host.demand(key));
  await hq.until(() => [ORG, APP, MATE].every((key) => hq.read(key).follow.state === "known"));
  expect(valueOf(hq.read(MATE))).toMatchObject({ value: "build-once", from: "default", set: null });

  await hq.host.save(ORG, { setting: "afterAccept", value: "follow-main" });
  expect(hq.read(ORG).action).toEqual({ kind: "done", verb: "save" });
  expect(valueOf(hq.read(ORG))).toMatchObject({
    value: "follow-main",
    from: "organisation",
    set: "follow-main",
  });
  await settle(() => valueOf(hq.read(MATE))?.value === "follow-main");
  expect(valueOf(hq.read(MATE))?.value).toBe("follow-main");
  expect(valueOf(hq.read(MATE))).toMatchObject({ from: "organisation", set: null });
  expect(valueOf(hq.read(APP))).toMatchObject({ value: "follow-main", from: "organisation" });

  await hq.host.save(APP, { setting: "afterAccept", value: "build-once" });
  await settle(() => valueOf(hq.read(MATE))?.from === "application");
  expect(valueOf(hq.read(MATE))?.from).toBe("application");
  expect(valueOf(hq.read(MATE))).toMatchObject({ value: "build-once", set: null });
  expect(valueOf(hq.read(ORG))).toMatchObject({ value: "follow-main", from: "organisation" });

  refuse = true;
  await hq.host.save(MATE, { setting: "afterAccept", value: "follow-main" });
  expect(valueOf(hq.read(MATE))).toMatchObject({ value: "build-once", from: "application" });
  expect(hq.read(MATE).action).toMatchObject({
    kind: "failed",
    words: expect.stringContaining("main's preview"),
  });
  for (const stop of stops) stop();
  hq.close();
});
