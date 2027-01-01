import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";

import { makeHqApi } from "../../zerops/hq/client.ts";
import { ORG } from "../__fixtures__/account.ts";
import { afterResends } from "../__fixtures__/operations.ts";
import { operationProgress } from "../projections/operation.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeOperations, type PressEvent } from "./coordinator.ts";
import { makeHqExecutor } from "./executors/hq.ts";
import type { SavedPress } from "./kind.ts";
import { OPERATION_KINDS } from "./kinds.ts";
import { keptProjectPress, PROJECT_PRESS_KINDS, projectRecordOf } from "./projectPress.ts";

const stage = (id: string, name = "Shop - Stage") =>
  ({
    kind: "start-environment",
    orgId: ORG,
    appId: "shop",
    start: { id, tier: "stage", create: { name, access: { changes: [] } } },
  }) as const;
const removal = (id: string, environmentId: string) =>
  ({
    kind: "start-stage-removal",
    orgId: ORG,
    appId: "shop",
    name: "preview",
    id,
    deleteProject: true,
    environmentId,
  }) as const;

/** HQ as one tab reaches it: `respond` answers a request, or throws where its answer is lost. */
function hq(respond: (path: string, body: { readonly id?: string }) => Response) {
  const store = makeAccountStore(AtomRegistry.make());
  const calls: string[] = [];
  const events: Array<readonly [SavedPress, PressEvent]> = [];
  const expiresAt = "2026-11-29T10:00:00Z";
  const api = makeHqApi({
    reloadRequired: () => {},
    orgId: ORG,
    address: "https://hq.example",
    now: () => Date.parse("2026-11-28T10:00:00Z"),
    accessToken: async () => ({ token: "person-token", expiresAt }),
    openSocket: () => {
      throw new Error("The operation does not need a socket");
    },
    fetch: async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/api/door") return Response.json({ session: "session", expiresAt });
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      calls.push(`${path} ${body.id ?? body.requestId ?? ""}`.trim());
      return respond(path, body);
    },
  });
  const executor = makeHqExecutor({ apiOf: () => api, store });
  const operations = makeOperations({
    store,
    onPress: (press, event) => events.push([press, event]),
    makeId: () => "r1",
    executors: { hq: executor },
  });
  return {
    store,
    calls,
    events,
    executor,
    operations,
    progress: () => operationProgress.derive(readsOfState(store.state()), "r1"),
  };
}
const SETTLE = "/api/presses/settle";
const LOST = () => {
  throw new Error("Lost answer");
};

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | return { ...started(...declared), keptPress: keptProjectPress }; → return started(...declared);
it("OP-PRESS-EIGHT: Exactly the eight starts HQ keeps an answer for are followed across a reload, with no name a person wrote kept in the browser; breaks: a reload loses what became of a start, or HQ is asked about a press it never keeps", () => {
  const followed = OPERATION_KINDS.filter(({ kind, keptPress }) => {
    if (keptPress === undefined) return false;
    return PROJECT_PRESS_KINDS.some((each) => each === kind);
  }).map(({ kind }) => kind);
  expect(followed.sort()).toEqual([
    "create-birth",
    "delete-birth",
    "start-app-deletion",
    "start-environment",
    "start-mate-deletion",
    "start-production-removal",
    "start-project-move",
    "start-stage-removal",
  ]);
  const kept = keptProjectPress(stage("op-1", "Secret"), "r1", 5);
  expect(kept).toMatchObject({ requestId: "op-1", orgId: ORG, sentAt: 5 });
  expect(JSON.stringify(kept)).not.toContain("Secret");
});

// witness: packages/client-runtime/src/data/operations/coordinator.ts | return readAnswer(press, recordId, record.intent); → return Effect.void;
it.effect(
  "OP-PRESS-STAGE: Add Stage whose every answer was lost ends as the one Stage HQ made under its id; breaks: the form stands unanswered, or a second Stage is made",
  () =>
    Effect.gen(function* () {
      let settled = false;
      const page = hq((path) => {
        if (path === SETTLE) {
          settled = true;
          return Response.json({ became: "done" });
        }
        return settled ? new Response(null, { status: 202 }) : LOST();
      });
      yield* afterResends(page.operations.submit(stage("op-1")));
      const sends = page.calls.filter((call) => call !== `${SETTLE} op-1`);
      expect(new Set(sends)).toEqual(new Set(["/api/apps/shop/environments op-1"]));
      expect(page.calls.filter((call) => call.startsWith(SETTLE))).toHaveLength(1);
      expect(page.progress().stage).not.toBe("uncertain");
      expect(page.events.at(-1)?.[1]).toMatchObject({ became: "done" });
    }),
);

// witness: packages/client-runtime/src/data/operations/projectPress.ts | return [intent.environmentId]; → return [intent.name];
it.effect(
  "OP-PRESS-DELETE: A removal whose Stage is gone and whose name another Stage took still ends as HQ answered that removal; breaks: the new Stage receives the old one's removal",
  () =>
    Effect.gen(function* () {
      const old = keptProjectPress(removal("op-1", "env-old"), "", 0);
      const replaced = keptProjectPress(removal("op-2", "env-new"), "", 0);
      expect(replaced.subject).not.toBe(old.subject);

      const page = hq((path) =>
        path === SETTLE
          ? Response.json({ became: "refused", code: "not_found", reason: "not_found" })
          : LOST(),
      );
      yield* afterResends(page.operations.submit(removal("op-1", "env-old")));
      expect(page.progress().stage).toBe("refused");
      expect(projectRecordOf(page.store.state().operations, old)).toBe("r1");
      expect(projectRecordOf(page.store.state().operations, replaced)).toBeUndefined();
    }),
);
