import { expect, it } from "@effect/vitest";
import { crewOwnerId, RunId, type Principal } from "@t3tools/contracts";

import { waitsOutUpdate, type DeliverCommand } from "./command.ts";
import { deliveryWaitsOnSweep, initialCrewState, type PendingEffect } from "./state.ts";

const send = (principal: Principal, steer?: string): DeliverCommand => ({
  _tag: "Send",
  text: "Take task-7.",
  card: null,
  principal,
  ...(steer === undefined ? {} : { steer: RunId.make(steer) }),
});

// witness: apps/server/src/zerops/crew/engine/command.ts | command._tag === "Send" && command.steer === undefined && command.principal.kind !== "person"; → command._tag === "Send" && command.steer === undefined;
it("CD141: A turn the crew sends on its own, as the run's starter or the engine, waits out an update that drains, while a person's message, a steer into a running turn and a Stop go at once; breaks: a person writing to a crewmate waits for an update that may not come, or a running turn never gets the answer it waits on and holds the update itself", () => {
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

// witness: apps/server/src/zerops/crew/engine/state.ts | (effect) => effect.handle === handle && effect.kind === "crew.sweep", → (effect) => effect.kind === "crew.sweep",
it("CD142: A turn into a crewmate's conversation waits while the boot's sweep of that crewmate's copy has not settled, while a turn to another crewmate, a Stop and the crew's report to the Mate go at once; breaks: after an update a held turn starts on a copy the sweep is still committing, and the sweep files the agent's first edits as left-over work", () => {
  const sweep = (handle: string): PendingEffect => ({
    kind: "crew.sweep",
    handle,
    host: "appdev",
    taskId: null,
    attempt: null,
    payload: { kind: "crew.sweep", handle, host: "appdev", checked: false },
  });
  const crew = {
    ...initialCrewState(crewOwnerId("main")),
    effects: { "crew/main/e/crew.sweep/9": sweep("rhea") },
  };
  const turn = send({ kind: "crew", startedBy: "ana" });
  const rows: ReadonlyArray<readonly [string | null, DeliverCommand, boolean]> = [
    ["rhea", turn, true],
    ["rhea", send({ kind: "person", subject: "ana" }), true],
    ["tomas", turn, false],
    ["rhea", { _tag: "Stop", runId: null }, false],
    [null, turn, false],
  ];
  expect(rows.map(([handle, command]) => deliveryWaitsOnSweep(crew, handle, command))).toEqual(
    rows.map(([, , waits]) => waits),
  );
  expect(deliveryWaitsOnSweep(initialCrewState(crewOwnerId("main")), "rhea", turn)).toBe(false);
});
