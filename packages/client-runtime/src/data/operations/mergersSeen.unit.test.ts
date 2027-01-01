import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { makeHqApi } from "../../zerops/hq/client.ts";
import { mergersRefusalWords } from "../../zerops/hq/refusals.ts";
import { makeHqExecutor } from "./executors/hq.ts";
import type { MergersPeople } from "./hqMergers.ts";

const target = { orgId: "o1", appId: "a1" };

/** One Save against an HQ that answers so: what it was sent, and what the Save ended on. */
const save = Effect.fn(function* (
  seen: MergersPeople,
  people: MergersPeople,
  answer: () => Response,
) {
  const puts: unknown[] = [];
  const api = makeHqApi({
    address: "https://hq.invalid",
    orgId: target.orgId,
    reloadRequired: () => {},
    now: () => 0,
    kept: {
      read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
    accessToken: async () => {
      throw new Error("No sign-in");
    },
    openSocket: () => {
      throw new Error("No stream");
    },
    fetch: async (url, init) => {
      puts.push([init?.method, new URL(url).pathname, JSON.parse(String(init?.body))]);
      return answer();
    },
  });
  const executor = makeHqExecutor({ apiOf: () => api });
  const intent = { kind: "set-mergers", ...target, seen, people } as const;
  const fault = yield* Effect.flip(executor.submit("r1", intent));
  return { puts, fault };
});

const cut = () => {
  throw new Error("Answer cut");
};

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | { seen: intent.seen, people: intent.people } → { seen: intent.people, people: intent.people }
it.effect(
  "OP-MERGERS-SEEN: A Save names the list its edit began from, and no limit is never the same as a limit that names nobody; a Save whose answer is lost is sent once; breaks: HQ compares against the wrong list and another Admin's choice is overwritten",
  () =>
    Effect.gen(function* () {
      const sent = [
        yield* save(["u1"], ["u2"], cut),
        yield* save(null, [], cut),
        yield* save([], null, cut),
      ];
      expect(sent.flatMap(({ puts }) => puts)).toEqual([
        ["PUT", "/api/apps/a1/mergers", { seen: ["u1"], people: ["u2"] }],
        ["PUT", "/api/apps/a1/mergers", { seen: null, people: [] }],
        ["PUT", "/api/apps/a1/mergers", { seen: [], people: null }],
      ]);
    }),
);

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | if (reason === "changed_since_seen") return MERGERS_CHANGED; →
it.effect(
  "OP-MERGERS-CHANGED: A Save over a list somebody changed meanwhile is a refusal that says so, by HQ's own code; breaks: the person is told the write may have landed, or reads only that it failed",
  () =>
    Effect.gen(function* () {
      const { fault } = yield* save(["u1"], ["u2"], () =>
        Response.json({ code: "conflict", reason: "changed_since_seen" }, { status: 409 }),
      );
      expect(fault).toMatchObject({
        outcome: "definitive-refusal",
        code: "changed_since_seen",
        message: expect.stringMatching(/^Who can merge changed while you were choosing/),
      });
      expect(mergersRefusalWords({ code: "conflict", reason: "not_active_member" })).toMatch(
        /no longer an active member/,
      );
    }),
);
