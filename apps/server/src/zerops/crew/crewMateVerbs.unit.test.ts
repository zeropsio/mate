import { SessionSubject, ZeropsUserId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TurnPrincipal } from "../ZeropsTurnAdmission.ts";
import { crewMatePress } from "./crewMateVerbs.ts";

const person: TurnPrincipal = { kind: "session", subject: SessionSubject.make("zerops:u-ada") };
const ada = ZeropsUserId.make("u-ada");

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | if (asker === null || asker.kind !== "session") return { kind: "refused", text: NOBODY_ASKED }; → if (asker === null || asker.kind === "task") return { kind: "refused", text: NOBODY_ASKED };
it("CM+2: A Mate's verb on its crew acts only for the person whose own message runs the calling turn: a turn of the crew's report, another Mate's message, a task or a stand-up, or no turn at all, presses nothing", () => {
  const others: ReadonlyArray<TurnPrincipal | null> = [
    { kind: "crew", startedBy: ada },
    { kind: "mate", messageId: "m-1", ownerUserId: ada },
    { kind: "task", taskId: "t-1" },
    { kind: "standup", startedBy: ada },
    null,
  ];
  for (const asker of others) {
    for (const verb of [
      { verb: "tell", words: "Drop the storybook." } as const,
      { verb: "stop" } as const,
      { verb: "finish" } as const,
    ]) {
      expect(crewMatePress(verb, asker, "run-1").kind, `${asker?.kind} ${verb.verb}`).toBe(
        "refused",
      );
    }
  }
  expect(crewMatePress({ verb: "stop" }, person, "run-1")).toMatchObject({
    kind: "press",
    as: person,
  });
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | press: { _tag: verb.verb, runId: crewRun }, → press: { _tag: "stop", runId: crewRun },
it("CM+3: A Mate's verb is the asking person's own press: telling the lead is Tell the crew with no mentions carrying the person's words, and stop and finish name the run the crew is on and are refused while it has none", () => {
  const tell = crewMatePress({ verb: "tell", words: "Keep going with the plan." }, person, null);
  expect(tell).toMatchObject({ kind: "press", as: person, press: { _tag: "tell", mentions: [] } });
  expect(tell.kind === "press" && tell.press._tag === "tell" ? tell.press.text : "").toContain(
    "Keep going with the plan.",
  );
  expect(crewMatePress({ verb: "stop" }, person, "run-7")).toMatchObject({
    press: { _tag: "stop", runId: "run-7" },
  });
  expect(crewMatePress({ verb: "finish" }, person, "run-7")).toMatchObject({
    press: { _tag: "finish", runId: "run-7" },
  });
  expect(crewMatePress({ verb: "stop" }, person, null).kind).toBe("refused");
  expect(crewMatePress({ verb: "finish" }, person, null).kind).toBe("refused");
});
