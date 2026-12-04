import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { draftModeLiterals } from "../../zerops/__fixtures__/draftModes.ts";
import { draftModeRows } from "../../zerops/draftModes.ts";
import { makeHqApi } from "../../zerops/hq/client.ts";
import { makeAccountStore } from "../store.ts";
import { makeOperations } from "./coordinator.ts";
import { makeHqExecutor } from "./executors/hq.ts";
import { draftModeHintWrite, draftModeWrite, saveDraftModeHint } from "./hqModes.ts";
import { runToEnd } from "./runToEnd.ts";

const target = { orgId: "org", appId: "shop" };

function modesSetup(respond: (path: string) => Response) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const writes: Array<{ path: string; method: string | undefined; body: unknown }> = [];
  const expiresAt = "2026-11-29T10:00:00Z";
  const api = makeHqApi({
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

// witness: packages/client-runtime/src/data/operations/hqModes.ts | || answer === "cancel" || (row.lowering && answer !== "confirm") → || (row.lowering && answer === undefined)
it.effect(
  "OP127: Cancelling a lower mode sends nothing and confirming sends its value; breaks: a cancelled press stops waiting merges",
  () =>
    Effect.gen(function* () {
      const { draftMode } = draftModeLiterals.all;
      const { operations, writes, store } = modesSetup(() => Response.json({ draftMode }));
      const { draftMode: held, automaticSteps } = draftModeLiterals.waiting;
      const row = draftModeRows(held, automaticSteps)?.rows.find(
        ({ mode }) => mode === "step-by-step",
      );
      if (row === undefined) throw new Error("The lowering choice is missing");
      const cancelled = draftModeWrite(target, row, "cancel");
      if (cancelled !== undefined) yield* operations.submit(cancelled);
      expect(writes).toEqual([]);
      const confirmed = draftModeWrite(target, row, "confirm");
      expect(confirmed).toBeDefined();
      if (confirmed === undefined) return;
      const id = yield* operations.submit(confirmed);
      expect(writes).toEqual([
        { path: "/api/apps/shop/draft-mode", method: "PUT", body: { mode: "step-by-step" } },
      ]);
      expect(store.state().operations.get(id)?.receipt?.acceptance).toEqual({
        kind: "accepted",
        result: { draftMode },
      });
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | putAppMode(appId, "automatic-steps", { value }) → putAppMode(appId, "automatic-steps", { value: "allowed" })
it.effect(
  "OP128: The switch PUT repeats only its value after a lost answer and returns HQ's answer; breaks: retry turns automatic steps back on",
  () =>
    Effect.gen(function* () {
      const { automaticSteps } = draftModeLiterals.off;
      let lost = true;
      const { operations, writes, store } = modesSetup(() => {
        if (lost) {
          lost = false;
          throw new Error("The response was lost");
        }
        return Response.json({ automaticSteps });
      });
      const id = yield* operations.submit({ kind: "set-automatic-steps", ...target, value: "off" });
      expect(writes).toHaveLength(1);
      yield* operations.retry(id);
      const put = { path: "/api/apps/shop/automatic-steps", method: "PUT", body: { value: "off" } };
      expect(writes).toEqual([put, put]);
      expect(store.state().operations.get(id)?.receipt?.acceptance).toEqual({
        kind: "accepted",
        result: { automaticSteps },
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/hqModes.ts | requestId: `draft-mode-hint/${encodeURIComponent(target.orgId)}/${encodeURIComponent(target.appId)}`, → requestId: undefined,
it.effect("OP129: Repeated presses for the same draft mode hint send one seen PUT", () =>
  Effect.gen(function* () {
    const { operations, writes } = modesSetup(() => new Response(null, { status: 204 }));
    const { intent, requestId } = draftModeHintWrite(target);
    yield* operations.submit(intent, requestId);
    yield* operations.submit(intent, requestId);
    expect(writes).toEqual([
      { path: "/api/apps/shop/draft-mode/hint", method: "PUT", body: { seen: true } },
    ]);
  }),
);

// witness: packages/client-runtime/src/data/operations/hqModes.ts | await run(mode, { orgId, unobserved: "HQ did not confirm your draft mode." }); → await run(mode, { orgId, unobserved: "HQ did not confirm your draft mode." }).catch(() => undefined);
it("OP138: Save records the first Checked mode hint only after HQ confirms the selected mode", async () => {
  const { draftMode } = draftModeLiterals.all;
  const choices = draftModeRows(draftMode, undefined)!.rows;
  const current = choices.find(({ chosen }) => chosen)!;
  const combined = choices.find(({ mode }) => mode === "accept-and-merge")!;
  const modeWrite = {
    path: "/api/apps/shop/draft-mode",
    method: "PUT",
    body: { mode: "accept-and-merge" },
  };
  const hintWrite = { path: "/api/apps/shop/draft-mode/hint", method: "PUT", body: { seen: true } };
  const kept = modesSetup(() => new Response(null, { status: 204 }));
  await saveDraftModeHint(kept.run, target, current);
  expect(kept.writes).toEqual([hintWrite]);

  const applied = modesSetup((path) =>
    path === modeWrite.path
      ? Response.json({ draftMode: { ...draftMode, value: combined.mode } })
      : new Response(null, { status: 204 }),
  );
  await saveDraftModeHint(applied.run, target, combined);
  expect(applied.writes).toEqual([modeWrite, hintWrite]);

  const refused = modesSetup((path) =>
    path === modeWrite.path
      ? Response.json({ code: "forbidden", reason: "mode_not_allowed" }, { status: 403 })
      : new Response(null, { status: 204 }),
  );
  const reason = await saveDraftModeHint(refused.run, target, combined).catch(
    (cause: unknown) => cause,
  );
  expect(refused.writes).toEqual([modeWrite]);
  expect(reason).toMatchObject({ code: "mode_not_allowed" });
});

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | catch: (failure) => faultOf(failure, true), → catch: (failure) => faultOf(failure),
it.effect(
  "OP130: A mode refusal retains HQ's reason and retry sends nothing; breaks: the rejected choice can be sent again without a new press",
  () =>
    Effect.gen(function* () {
      const { operations, writes, store } = modesSetup(() =>
        Response.json({ code: "forbidden", reason: "mode_not_allowed" }, { status: 403 }),
      );
      const id = yield* operations.submit({
        kind: "set-draft-mode",
        ...target,
        mode: "straight-to-main",
      });
      expect(store.state().operations.get(id)?.receipt?.acceptance).toMatchObject({
        kind: "refused",
        code: "mode_not_allowed",
      });
      yield* operations.retry(id);
      expect(writes).toEqual([
        { path: "/api/apps/shop/draft-mode", method: "PUT", body: { mode: "straight-to-main" } },
      ]);
    }),
);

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
