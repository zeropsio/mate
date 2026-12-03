import { expect, it } from "@effect/vitest";
import { RunId, type Principal } from "@t3tools/contracts";

import { waitsOutUpdate, type DeliverCommand } from "./command.ts";

const send = (principal: Principal, steer?: string): DeliverCommand => ({
  _tag: "Send",
  text: "Take task-7.",
  card: null,
  principal,
  ...(steer === undefined ? {} : { steer: RunId.make(steer) }),
});

// witness: apps/server/src/zerops/crew/engine/command.ts | command._tag === "Send" && command.steer === undefined && command.principal.kind !== "person"; → command._tag === "Send" && command.steer === undefined;
it("CD+1: A turn the crew sends on its own, as the run's starter or the engine, waits out an update that drains, while a person's message, a steer into a running turn and a Stop go at once; breaks: a person writing to a crewmate waits for an update that may not come, or a running turn never gets the answer it waits on and holds the update itself", () => {
  const crew: Principal = { kind: "crew", startedBy: "ana" };
  const rows: ReadonlyArray<readonly [DeliverCommand, boolean]> = [
    [send(crew), true],
    [send({ kind: "engine" }), true],
    [send({ kind: "person", subject: "ana" }), false],
    [send(crew, "crew-main-rhea-1:run:4"), false],
    [{ _tag: "Stop", runId: null }, false],
  ];
  expect(rows.map(([command]) => waitsOutUpdate(command))).toEqual(rows.map(([, waits]) => waits));
});
