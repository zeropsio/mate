import { expect, it } from "@effect/vitest";
import { crewOwnerId, RunId, type Principal } from "@t3tools/contracts";

import { deliveryUnderUpdate, reportAfterUpdate, type DeliverCommand } from "./command.ts";
import { deliveryWaitsOnSweep, initialCrewState, type PendingEffect } from "./state.ts";

const send = (principal: Principal, steer?: string): DeliverCommand => ({
  _tag: "Send",
  text: "Take task-7.",
  card: null,
  principal,
  ...(steer === undefined ? {} : { steer: RunId.make(steer) }),
});

// witness: apps/server/src/zerops/crew/engine/command.ts |       ? "lets-go" →       ? undefined
it("CD141: A turn the crew sends on its own, as the run's starter or the engine, waits out an update that drains; a report to the Mate waits it out as one; a person's message, a steer of theirs among them, lets go of the crew's turn held before it; a steer of the crew's into a running turn and a Stop go in their lane's order; breaks: a person's message to a crewmate stands unseen behind a held turn for as long as the update waits, or a running turn never gets the answer it waits on and holds the update itself", () => {
  const crew: Principal = { kind: "crew", startedBy: "ana" };
  const person: Principal = { kind: "person", subject: "ana" };
  const rows: ReadonlyArray<
    readonly [DeliverCommand, ReturnType<typeof deliveryUnderUpdate>, null?]
  > = [
    [send(crew), "waits"],
    [send(crew), "report", null],
    [send({ kind: "engine" }), "waits"],
    [send(person), "lets-go"],
    [send(person, "crew-main-rhea-1:run:4"), "lets-go"],
    [send(crew, "crew-main-rhea-1:run:4"), undefined],
    [{ _tag: "Stop", runId: null }, undefined],
  ];
  expect(
    rows.map(([command, , mate]) => deliveryUnderUpdate(command, mate === null ? null : "rhea")),
  ).toEqual(rows.map(([, under]) => under));
});

// witness: apps/server/src/zerops/crew/engine/command.ts | report.writtenAt < report.landedAt → report.writtenAt > report.landedAt
it("CD-REPORTLANDED: A report to the Mate written before its update landed says the update landed, one an update held without landing says it has not, and any other says nothing of it; breaks: the Mate's next turn does not know whether the update the person asked for landed, and starts long work before it or asks for it again", () => {
  const said = [
    reportAfterUpdate({ writtenAt: 1, landedAt: 5, outlasted: false }),
    reportAfterUpdate({ writtenAt: 1, landedAt: undefined, outlasted: true }),
    reportAfterUpdate({ writtenAt: 9, landedAt: 5, outlasted: false }),
    reportAfterUpdate({ writtenAt: 1, landedAt: undefined, outlasted: false }),
  ];
  expect(said).toEqual([
    expect.stringContaining("landed after this was written"),
    expect.stringContaining("has not landed yet"),
    null,
    null,
  ]);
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
