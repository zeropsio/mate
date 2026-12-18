import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { makeHqApi } from "../../zerops/hq/client.ts";
import { makeAccountStore } from "../store.ts";
import { makeOperations } from "./coordinator.ts";
import { makeHqExecutor } from "./executors/hq.ts";
import { runToEnd } from "./runToEnd.ts";

const target = { orgId: "org", appId: "shop" };

function modesSetup(respond: (path: string) => Response) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const writes: Array<{ path: string; method: string | undefined; body: unknown }> = [];
  const expiresAt = "2026-11-29T10:00:00Z";
  const api = makeHqApi({
    reloadRequired: () => {},
    orgId: target.orgId,
    address: "https://hq.example",
    now: () => Date.parse("2026-11-28T10:00:00Z"),
    accessToken: async () => ({ token: "person-token", expiresAt }),
    openSocket: () => {
      throw new Error("This write requires no socket");
    },
    fetch: async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/api/door") return Response.json({ session: "session", expiresAt });
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      writes.push({ path, method: init?.method, body });
      return respond(path);
    },
  });
  let next = 0;
  const operations = makeOperations({
    store,
    makeId: () => `write-${++next}`,
    executors: { hq: makeHqExecutor({ apiOf: () => api, store }) },
  });
  return { operations, writes, store, run: runToEnd({ operations, store, registry }) };
}

// witness: packages/client-runtime/src/zerops/hq/client.ts | putAppMode(appId, "new-work-start", { value }) → putAppMode(appId, "new-work-start", { value: "ask" })
it.effect(
  "OP131: The new work start PUT sends the choice and keeps HQ's answer; breaks: the setting claims a value HQ does not hold",
  () =>
    Effect.gen(function* () {
      const newWorkStart = { value: "main" } as const;
      const { operations, writes, store } = modesSetup(() => Response.json({ newWorkStart }));
      const id = yield* operations.submit({
        kind: "set-new-work-start",
        ...target,
        value: "newest",
      });
      expect(writes).toEqual([
        { path: "/api/apps/shop/new-work-start", method: "PUT", body: { value: "newest" } },
      ]);
      expect(store.state().operations.get(id)?.receipt?.acceptance).toEqual({
        kind: "accepted",
        result: { newWorkStart },
      });
    }),
);
