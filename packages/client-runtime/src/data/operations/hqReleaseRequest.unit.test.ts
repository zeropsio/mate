import { expect, it } from "@effect/vitest";
import type { HqReleaseRequest } from "@t3tools/shared/hqStream";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";

import { membershipInputs } from "../__fixtures__/membership.ts";
import { makeHqApi } from "../../zerops/hq/client.ts";
import { hqAppReleasesScope } from "../families/hqNavigation.ts";
import type { OperationIntent } from "../model.ts";
import { operationProgress } from "../projections/operation.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeOperations } from "./coordinator.ts";
import { makeHqExecutor } from "./executors/hq.ts";

const orgId = "org";
const appId = "shop";
const at = "2026-12-22T09:12:00Z";

/** The account, HQ answering every write as done, and the release offer as each step leaves it. */
function asking() {
  const store = makeAccountStore(AtomRegistry.make());
  for (const input of membershipInputs("BASIC_USER")) store.dispatch(input);
  const writes: Array<{ path: string; method: string | undefined; body: unknown }> = [];
  const expiresAt = "2026-12-22T11:00:00Z";
  const api = makeHqApi({
    reloadRequired: () => {},
    orgId,
    address: "https://hq.example",
    now: () => Date.parse("2026-12-22T09:12:00Z"),
    accessToken: async () => ({ token: "person-token", expiresAt }),
    openSocket: () => {
      throw new Error("This write requires no socket");
    },
    fetch: async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/api/door") return Response.json({ session: "session", expiresAt });
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      writes.push({ path, method: init?.method, body });
      return Response.json({});
    },
  });
  let next = 0;
  const operations = makeOperations({
    store,
    makeId: () => `write-${++next}`,
    executors: { hq: makeHqExecutor({ apiOf: () => api, store }) },
  });
  let revision = 0;
  const offer = (requests: ReadonlyArray<HqReleaseRequest>, mayRequest?: true) => {
    revision += 1;
    store.dispatch({
      kind: "baseline-commit",
      scope: hqAppReleasesScope(orgId),
      generation: 0,
      via: "hq-stream",
      members: [appId],
      rows: [
        {
          family: "hqAppReleases",
          id: appId,
          revision: { kind: "hq", incarnation: "test", revision },
          value: {
            id: appId,
            problems: [],
            releaseOffer: {
              head: "a".repeat(40),
              suggestion: "v1.2.5",
              summary: { total: 2, changeCount: 2, atLeast: false },
              gate: { allow: false, reason: "You can't release" },
              releaser: { allow: false, reason: "You can't release" },
              inFlight: null,
              fromRoot: false,
              repos: [],
              requests,
              ...(mayRequest === undefined ? {} : { mayRequest }),
            },
          },
        },
      ],
    });
  };
  /** Presses `intent`; its stage before the offer shows it, and after. */
  const pressed = (intent: OperationIntent, shows: () => void) =>
    Effect.gen(function* () {
      const id = yield* operations.submit(intent);
      const stage = () => operationProgress.derive(readsOfState(store.state()), id).stage;
      const before = stage();
      shows();
      return [before, stage()];
    });
  return { offer, pressed, writes };
}

// witness: packages/client-runtime/src/data/operations/hqReleaseRequest.ts |       (open) => !requests.some(({ by, at }) => by === open.by && at === open.at), →       () => true,
it.effect(
  "OP-RELEASEASK: Asking for a release, taking the ask back and Not now each hold after HQ's answer until the release offer shows them, and Not now sends the requests its card showed; breaks: the card offers again the press just made, or a newer ask is declined unseen",
  () =>
    Effect.gen(function* () {
      const { offer, pressed, writes } = asking();
      const mine = { by: "user", at, changes: [12, 14] };
      const kims = { by: "colleague", at, changes: [12] };
      offer([], true);
      const ask = yield* pressed({ kind: "ask-release", orgId, appId, changes: [12, 14] }, () =>
        offer([mine]),
      );
      const back = yield* pressed({ kind: "take-back-release-ask", orgId, appId }, () =>
        offer([], true),
      );
      offer([kims]);
      const notNow = yield* pressed(
        { kind: "decline-release-asks", orgId, appId, requests: [{ by: "colleague", at }] },
        () => offer([{ ...kims, declined: { by: "user", at } }]),
      );
      expect({ ask, back, notNow }).toEqual({
        ask: ["accepted", "done"],
        back: ["accepted", "done"],
        notNow: ["accepted", "done"],
      });
      expect(writes).toEqual([
        { path: "/api/apps/shop/release/request", method: "POST", body: { changes: [12, 14] } },
        { path: "/api/apps/shop/release/request", method: "DELETE", body: null },
        {
          path: "/api/apps/shop/release/not-now",
          method: "POST",
          body: { requests: [{ by: "colleague", at }] },
        },
      ]);
    }),
);
