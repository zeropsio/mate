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
import { holdStandingDemands } from "./standing.ts";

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
      const { pathname, search } = new URL(url);
      const path = `${pathname}${search}`;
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
  /** Presses `intent` with the account following its operations; its stage after each step. */
  const followed = (intent: OperationIntent, steps: ReadonlyArray<() => void>) =>
    Effect.gen(function* () {
      const stop = holdStandingDemands({
        store,
        demandDetail: () => () => {},
        revalidate: () => {},
      });
      const id = yield* operations.submit(intent);
      const stages = steps.map((step) => {
        step();
        return operationProgress.derive(readsOfState(store.state()), id).stage;
      });
      stop();
      return stages;
    });
  return { followed, offer, pressed, writes };
}

// witness: packages/client-runtime/src/data/operations/hqReleaseRequest.ts |     return people.every((person) => →     return people.some((person) =>
it.effect(
  "OP-RELEASEASK: Asking the people picked for a release, taking the ask back and Not now each hold after HQ's answer until the release offer shows them, an ask only once it shows everyone it asked, and Not now sends the requests its card showed; breaks: the card offers again the press just made, or says somebody was asked who was not",
  () =>
    Effect.gen(function* () {
      const { offer, pressed, writes } = asking();
      const asked = (...people: ReadonlyArray<string>) => people.map((id) => ({ id, at }));
      const mine = { by: "user", at, changes: [12, 14], asked: asked("ana", "bo") };
      const kims = { by: "colleague", at, changes: [12], asked: asked("user", "ana") };
      const people = ["ana", "bo"];
      offer([], true);
      const intent = {
        kind: "ask-release",
        orgId,
        appId,
        changes: [12, 14],
        people,
        after: [],
      } as const;
      const half = yield* pressed(intent, () => offer([{ ...mine, asked: asked("ana") }]));
      offer([], true);
      const ask = yield* pressed(intent, () => offer([mine]));
      const back = yield* pressed({ kind: "take-back-release-ask", orgId, appId, at }, () =>
        offer([], true),
      );
      offer([kims]);
      const notNow = yield* pressed(
        { kind: "decline-release-asks", orgId, appId, requests: [{ by: "colleague", at }] },
        () => offer([{ ...kims, asked: [{ id: "user", at, declinedAt: at }, ...asked("ana")] }]),
      );
      expect({ half, ask, back, notNow }).toEqual({
        half: ["accepted", "accepted"],
        ask: ["accepted", "done"],
        back: ["accepted", "done"],
        notNow: ["accepted", "done"],
      });
      const posted = {
        path: "/api/apps/shop/release/request",
        method: "POST",
        body: { changes: [12, 14], people },
      };
      expect(writes).toEqual([
        posted,
        posted,
        {
          path: "/api/apps/shop/release/request?at=2026-12-22T09%3A12%3A00Z",
          method: "DELETE",
          body: null,
        },
        {
          path: "/api/apps/shop/release/not-now",
          method: "POST",
          body: { requests: [{ by: "colleague", at }] },
        },
      ]);
    }),
);

// witness: packages/client-runtime/src/data/operations/standing.ts |         shown.push(requestId); →         void requestId;
it.effect(
  "OP-RELEASEASKENDS: An ask the release offer showed has ended, and stays ended once whoever was asked says not now or the asker takes it back; breaks: the asker's open card goes back to Asking… and they can't ask again until they reload",
  () =>
    Effect.gen(function* () {
      const { followed, offer } = asking();
      const ana = { id: "ana", at };
      const mine = { by: "user", at, changes: [12] };
      offer([], true);
      const stages = yield* followed(
        { kind: "ask-release", orgId, appId, changes: [12], people: ["ana"], after: [] },
        [
          () => {},
          () => offer([{ ...mine, asked: [ana] }], true),
          () => offer([{ ...mine, asked: [{ ...ana, declinedAt: at }] }], true),
          () => offer([], true),
        ],
      );
      expect(stages).toEqual(["accepted", "done", "done", "done"]);
    }),
);

// witness: packages/client-runtime/src/data/operations/hqReleaseRequest.ts | !after.includes(declinedAt) → false
it.effect(
  "OP-RELEASEASKANSWERED: An ask answered not now while the asker's page was out of reach has ended, and one that follows an earlier not now waits until HQ shows it; breaks: the asker's open card says Asking… until they reload, or offers the ask just sent",
  () =>
    Effect.gen(function* () {
      const later = "2026-12-22T09:20:00Z";
      const declined = (declinedAt: string) => [
        { by: "user", at, changes: [12], asked: [{ id: "ana", at, declinedAt }] },
      ];
      const { followed, offer } = asking();
      const ask = { kind: "ask-release", orgId, appId, changes: [12], people: ["ana"] } as const;
      offer([], true);
      const first = yield* followed({ ...ask, after: [] }, [() => {}, () => offer(declined(at))]);
      const again = yield* followed({ ...ask, after: [at] }, [
        () => {},
        () => offer(declined(later)),
      ]);
      expect({ first, again }).toEqual({
        first: ["accepted", "done"],
        again: ["accepted", "done"],
      });
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | release/request?at=${encodeURIComponent(at)} → release/request
it.effect(
  "OP-RELEASEASKBACK: Taking an ask back names the ask the card showed, and is over once that one is gone though a newer one stands; breaks: a late Take back withdraws the ask the person has made again since, or its press never ends",
  () =>
    Effect.gen(function* () {
      const { offer, pressed, writes } = asking();
      const mine = { by: "user", at, changes: [12], asked: [{ id: "ana", at }] };
      const later = "2026-12-22T09:20:00.000Z";
      offer([mine]);
      const stages = yield* pressed({ kind: "take-back-release-ask", orgId, appId, at }, () =>
        offer([{ ...mine, at: later, asked: [{ id: "ana", at: later }] }]),
      );
      expect({ stages, writes }).toEqual({
        stages: ["accepted", "done"],
        writes: [
          {
            path: "/api/apps/shop/release/request?at=2026-12-22T09%3A12%3A00Z",
            method: "DELETE",
            body: null,
          },
        ],
      });
    }),
);
