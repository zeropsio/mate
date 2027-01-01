import { expect, it } from "@effect/vitest";
import type { CrewCommand } from "@t3tools/contracts";

import { makeRefusedStarts, startGivenIn } from "./crewRefusedStart.ts";

// witness: apps/server/src/zerops/crew/crewRefusedStart.ts | if (refused === null) here.delete(crew); → if (refused === null) void 0;
it("CM-REFUSEDSTART: A crew's start refused on the screen of the person who pressed it is heard with its reason by the next turn of the conversation it came from, once, unless a start of that crew took meanwhile; breaks: asked why the crew does not work, the Mate says nothing holds it, or says so of a crew that runs", () => {
  const from = { conversationId: "mate-thread" };
  const options = { stopAtUsagePercent: null, landing: "lead", devGrant: false } as const;
  const start = { _tag: "start", ...options, from } as unknown as CrewCommand;
  const starts = makeRefusedStarts();
  const refused = (detail: string) => ({ reason: "wrong-state", detail }) as const;
  // A person's start of a run already given carries its task too; only a Take's task is the Mate's.
  const onTask = { ...from, task: { id: "t1", title: "Footer" } } as unknown as typeof from;
  const told = [false, true].map((taken) => {
    starts.ended(onTask, "Color", refused("another run holds it"), taken);
    return starts.take(from.conversationId).join();
  });
  starts.ended(startGivenIn([{ _tag: "briefSave", apply: "nextTurn" }, start])!, "Sky", {
    ...refused("Draft #8 is not open any more"),
  });
  starts.ended(from, "Maps", refused("a builder's copy holds work"));
  starts.ended(from, "Maps", null);
  const elsewhere = starts.take("another-thread");
  const heard = starts.take("mate-thread");
  expect([
    elsewhere,
    heard.length,
    ["Sky", "Draft #8 is not open any more"].filter((fact) => !heard.join().includes(fact)),
    starts.take("mate-thread"),
    told.map((line) => [line.includes("Tell them so"), line.includes("Do the task yourself")]),
  ]).toEqual([
    [],
    1,
    [],
    [],
    [
      [true, false],
      [false, true],
    ],
  ]);
});
