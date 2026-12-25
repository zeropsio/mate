import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { askState, openDraftOf, readMainBranches } from "./ZeropsMateState.ts";
import { snapshotOnlyReader } from "./ZeropsMateKey.ts";

// witness: apps/server/src/zerops/ZeropsMateState.ts | /api/mate/state?parts=${STATE_PARTS} → /api/mate/state
it.effect(
  "RH-STATEPARTS: The server asks HQ for the Mate's state with its application, changes and repositories alone, beside the Mate's own record, and reads who asked for its stand-up from the answer; breaks: each crew start, stand-up, task or message makes HQ read every part of the Mate's state, its previews, inventory, problems, Chief and starting candidates included",
  () =>
    Effect.gen(function* () {
      const asked: Array<string> = [];
      const http = HttpClient.make((request) =>
        Effect.sync(() => {
          asked.push(request.url);
          return HttpClientResponse.fromWeb(
            request,
            new Response(
              JSON.stringify({
                mate: {
                  appId: "app-1",
                  changes: [],
                  repos: [{ name: "shop", mainHead: null }],
                  standupRequestedBy: "person-1",
                },
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            ),
          );
        }),
      );
      const state = yield* askState(http, snapshotOnlyReader("mate-key"), "https://hq.test");
      assert.deepStrictEqual(asked, ["https://hq.test/api/mate/state?parts=app,changes,repos"]);
      assert.strictEqual(state?.standupRequestedBy, "person-1");
    }),
);

// witness: apps/server/src/zerops/ZeropsMateState.ts | [name, main.branch] as const → [name, "main"] as const
it("RH-MAINBRANCHES: Each repository HQ lists is read with the branch it has for main, one listed without it is left out alone, and an answer of another shape names none; breaks: a merged change is told to be on main where GitHub calls the branch develop", () => {
  assert.deepStrictEqual(
    [
      ...readMainBranches({
        repos: [
          { name: "shop", main: { branch: "develop", head: null } },
          { name: "old" },
          { name: "api", main: { branch: "main", head: null } },
        ],
      }),
    ],
    [
      ["shop", "develop"],
      ["api", "main"],
    ],
  );
  assert.strictEqual(readMainBranches({ error: "forbidden" }).size, 0);
});

// witness: apps/server/src/zerops/ZeropsMateState.ts |   !state.changes.some((change) => change.number === number && change.state === "open") →   !state.changes.some((change) => change.number === number)
it("RH-OPENDRAFT: A Draft the crew names by its number is the Mate's open change of that number in the application HQ holds the Mate in; a merged or closed one, one HQ lists nowhere, a Mate in no application and HQ's silence name none; breaks: a crew's report holds the Accept of another application's Draft of the same number, or a merged one's", () => {
  const change = (number: number, state: "open" | "merged" | "closed") => ({
    number,
    repos: [],
    title: `Draft ${String(number)}`,
    state,
  });
  const state = { appId: "app-1", changes: [change(3, "open"), change(4, "merged")] };
  assert.deepStrictEqual(
    [
      openDraftOf(state, 3),
      openDraftOf(state, 4),
      openDraftOf(state, 5),
      openDraftOf({ ...state, appId: null }, 3),
      openDraftOf(null, 3),
    ],
    [{ appId: "app-1", number: 3 }, undefined, undefined, undefined, undefined],
  );
});
