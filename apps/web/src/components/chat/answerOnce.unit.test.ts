import { AsyncResult } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { answerOnce, releaseAnswered } from "./answerOnce";

// witness: apps/web/src/components/chat/answerOnce.ts | if (result._tag === "Failure") { → if (true) {
it("CS-ANSWERONCE: What the agent asks takes one answer, held from the press on past the Mate's yes until the ask leaves, and only an answer that failed, or an ask that left and was opened again, can be answered again; breaks: Allow is taken and, before the approval closes, Deny is pressed on it too", async () => {
  const held = new Set<string>();
  const drawn: ReadonlyArray<string>[] = [];
  const sent: string[] = [];
  const answer = (id: string, word: string, fails = false) =>
    answerOnce(
      held,
      id,
      (ids) => drawn.push(ids),
      async () => {
        sent.push(word);
        return fails ? AsyncResult.fail("away") : AsyncResult.success(word);
      },
    );
  await answer("approval", "allow");
  expect(await answer("approval", "deny")).toBeUndefined();
  await answer("question", "yes", true);
  await answer("question", "yes again");
  const draw = (ids: ReadonlyArray<string>) => drawn.push(ids);
  releaseAnswered(held, new Set(["approval", "question"]), draw);
  releaseAnswered(held, new Set(["question"]), draw);
  await answer("approval", "deny, asked again");
  expect(sent).toEqual(["allow", "yes", "yes again", "deny, asked again"]);
  expect(drawn).toEqual([
    ["approval"],
    ["approval", "question"],
    ["approval"],
    ["approval", "question"],
    ["question"],
    ["question", "approval"],
  ]);
});
