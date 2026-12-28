import { expect, it } from "vite-plus/test";

import { makeHqApi } from "./hq/client.ts";

// witness: packages/client-runtime/src/zerops/hq/client.ts | decoded(HqStageFollow, "a Stage's rule") → decoded(HqStage, "a Stage's rule")
it("ZV-STAGE-RULE-ANSWER: HQ's answer to When it builds, the rule in force and what the reader may do, is read as taken; breaks: a change HQ took says it got no answer", async () => {
  const answer = { afterMerge: "manual", may: ["set"] };
  const asked: Array<unknown> = [];
  const api = makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: "org",
    fetch: (input, init) => {
      asked.push([init?.method, String(input), JSON.parse(String(init?.body))]);
      return Promise.resolve(Response.json(answer));
    },
    accessToken: () => Promise.reject(new Error("no door")),
    openSocket: () => {
      throw new Error("no socket");
    },
    now: () => 0,
    kept: {
      read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
  });
  const said = await api.setStageRule("shop", "stage", "manual").catch((cause: unknown) => cause);
  expect(said).toEqual(answer);
  expect(asked).toEqual([
    [
      "PUT",
      "https://hq.invalid/api/apps/shop/environments/stage/follow",
      { setting: "afterMerge", value: "manual" },
    ],
  ]);
});
