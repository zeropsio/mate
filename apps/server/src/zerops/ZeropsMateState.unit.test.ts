import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { askState } from "./ZeropsMateState.ts";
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
