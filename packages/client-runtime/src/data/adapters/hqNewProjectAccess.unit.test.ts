import { expect, it } from "@effect/vitest";
import { AtomRegistry } from "effect/reactivity";

import { makeHqApi } from "../../zerops/hq/client.ts";
import { newProjectAccessScope } from "../families/hqNewProjectAccess.ts";
import { newProjectAccess } from "../projections/hqNewProjectAccess.ts";
import { streamOf } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeNewProjectAccess } from "./hqNewProjectAccess.ts";

// witness: packages/client-runtime/src/data/families/hqNewProjectAccess.ts | demand: "detail" → demand: "navigation"
it("AD-REACHFRESH: A creation dialog opened again draws who would reach the project only once HQ answers it anew; breaks: someone taken off the app since the last dialog is still shown on the new project", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org", appId: "shop", kind: "stage" } as const;
  const answers: Array<
    (access: ReadonlyArray<{ clientUserId: string; roleCode: string }>) => void
  > = [];
  const host = makeNewProjectAccess({
    store,
    api: { newProjectAccess: () => new Promise((resolve) => answers.push(resolve)) },
  });
  const now = () => newProjectAccess.derive(readsOfState(store.state()), key);
  const until = (done: () => boolean) =>
    new Promise<void>((resolve) => {
      const check = () => {
        if (!done()) return;
        stop();
        resolve();
      };
      const stop = store.subscribe(check);
      queueMicrotask(check);
    });
  const ada = [{ clientUserId: "ada", roleCode: "ADMIN" }];

  const first = host.demand(key);
  expect(now()).toEqual({ kind: "reading" });
  await expect.poll(() => answers.length).toBe(1);
  answers[0]?.(ada);
  await until(() => now().kind === "ready");
  expect(now()).toEqual({ kind: "ready", access: ada });
  first();
  await until(() => !streamOf(store.state(), newProjectAccessScope(key)).demanded);
  expect(now()).toEqual({ kind: "reading" });

  const second = host.demand(key);
  expect(now()).toEqual({ kind: "reading" });
  await expect.poll(() => answers.length).toBe(2);
  expect(now()).toEqual({ kind: "reading" });
  answers[1]?.([]);
  await until(() => now().kind === "ready");
  expect(now()).toEqual({ kind: "ready", access: [] });
  second();
  host.close();
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | ).access, → ).access.slice(1),
it("AD-REACHWIRE: Who would reach a new Mate is drawn as HQ sends it; breaks: HQ's answer is refused as unreadable and the dialog says the people can't be read", async () => {
  // Production HQ's answer to an organization owner's Add a Mate, the person's id shortened.
  const answer = { access: [{ clientUserId: "owner", roleCode: "OWNER" }] };
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org", appId: "shop", kind: "mate" } as const;
  const host = makeNewProjectAccess({
    store,
    api: makeHqApi({
      reloadRequired: () => {},
      address: "https://hq.invalid",
      orgId: "org",
      fetch: () => Promise.resolve(Response.json(answer)),
      accessToken: () => Promise.resolve({ token: "access", expiresAt: "2099-01-01T00:00:00Z" }),
      openSocket: () => {
        throw new Error("no socket");
      },
      now: () => 0,
      kept: {
        read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
        keep: () => {},
        forget: () => {},
      },
    }),
  });
  const release = host.demand(key);
  const now = () => newProjectAccess.derive(readsOfState(store.state()), key);
  await expect.poll(() => now().kind).toBe("ready");
  expect(now()).toEqual({ kind: "ready", access: answer.access });
  release();
  host.close();
});
