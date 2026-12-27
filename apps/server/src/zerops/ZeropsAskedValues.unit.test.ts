import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { ConversationId, RequestId } from "@t3tools/contracts";
import type { HqRun } from "@t3tools/shared/hqChanges";

import { mainRunsKey, makeAskedValues, type AskedValuesDeps } from "./ZeropsAskedValues.ts";

const a = ConversationId.make("a");
const b = ConversationId.make("b");
const open = [
  { conversationId: a, requestId: RequestId.make("a/1"), key: "THERE", environment: "p-stage" },
  { conversationId: a, requestId: RequestId.make("a/2"), key: "MISSING" },
  { conversationId: b, requestId: RequestId.make("b/1"), key: "UNSAID" },
  { conversationId: b, requestId: RequestId.make("b/2"), key: "THERE", service: "api" },
  { conversationId: b, requestId: RequestId.make("b/3"), key: "EMPTY" },
  { conversationId: b, requestId: RequestId.make("b/5"), key: "BROUGHT", environment: "p-prod" },
];
const answers: Readonly<Record<string, boolean | "leftEmpty" | "recipe" | null>> = {
  EMPTY: "leftEmpty",
  THERE: true,
  MISSING: false,
  BROUGHT: "recipe",
  UNSAID: null,
};

// witness: apps/server/src/zerops/ZeropsAskedValues.ts | if (held === null || held === false) continue; → if (held === false) continue;
it.effect(
  "RH-ASKEDVALUES: every open ask whose value zcp says is there, left empty by a person or given by main's recipe, is told so, once per ask, under one id of the ask; one that is missing, and one zcp did not answer for, is left as it is; one conversation it could not tell holds up none; a conversation a person opened checks its own asks alone; breaks: a card waits on a value that is there, or an older zcp's silence closes one that is missing",
  () =>
    Effect.gen(function* () {
      const told: Array<string> = [];
      const asked: Array<unknown> = [];
      const deps: AskedValuesDeps = {
        asks: (only) =>
          Effect.succeed(open.filter((ask) => only === undefined || ask.conversationId === only)),
        held: (value) =>
          Effect.sync(() => {
            asked.push(value);
            return answers[value.key] ?? null;
          }),
        deliver: (conversationId, command, commandId) =>
          conversationId === a
            ? Effect.fail({ message: "unrecorded" })
            : Effect.sync(
                () =>
                  void told.push(
                    `${commandId} ${command._tag}${command.empty === true ? " empty" : ""}${command.recipe === true ? " recipe" : ""}`,
                  ),
              ),
      };
      const check = makeAskedValues(deps);
      yield* check();
      assert.deepStrictEqual(told, [
        "value-held:b/2 ValueHeldTold",
        "value-held:b/3 ValueHeldTold empty",
        "value-held:b/5 ValueHeldTold recipe",
      ]);
      assert.deepStrictEqual(asked[0], { key: "THERE", environment: "p-stage" });
      asked.length = 0;
      yield* check(b);
      assert.deepStrictEqual(asked, [
        { key: "UNSAID" },
        { key: "THERE", service: "api" },
        { key: "EMPTY" },
        { key: "BROUGHT", environment: "p-prod" },
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsAskedValues.ts | .filter((run) => run.slot === "main") → .filter((run) => run.slot !== "dev")
it("RH-MAINRUNS: main's services read as moved when one runs another commit or its build starts or ends, in whatever order they come, and never for a preview, a copy or a restart; breaks: values are asked for at every preview's build, a merge that landed is not seen, or a card's own Save, restarting its reader, closes as set by somebody else", () => {
  const run = (over: Partial<HqRun>): HqRun =>
    ({
      slot: "main",
      repo: "app",
      part: "web",
      host: "web",
      commit: "c1",
      state: "running",
      ...over,
    }) as HqRun;
  const web = run({});
  const api = run({ part: "api", host: "api" });
  const key = mainRunsKey([web, api]);
  assert.strictEqual(mainRunsKey([api, web, run({ slot: "preview" })]), key);
  assert.strictEqual(mainRunsKey([run({ state: "waking" }), api]), key);
  assert.notStrictEqual(mainRunsKey([run({ commit: "c2" as HqRun["commit"] }), api]), key);
  assert.notStrictEqual(mainRunsKey([run({ state: "building" as HqRun["state"] }), api]), key);
});
