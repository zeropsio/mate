import { expect, it } from "vite-plus/test";
import { play, r, running, send, settled, stop, turnEnded, withdraw } from "../testing/scene.ts";

// witness: apps/server/src/engine/domain/decide.send.ts | return closeSession(b, "stop"); → return closeSession(b, "idle");
it("ED43: A second Stop on a turn whose first was not confirmed closes its session, and the closed session ends the run and admits the next", () => {
  const closing = play([...running, stop(), stop()]);
  expect(closing.effects).toMatchObject([
    { kind: "session.close", payload: { sessionId: "s1", reason: "stop" } },
  ]);
  const closed = play([
    ...running,
    send("next"),
    stop(1),
    stop(1),
    settled("s1", "session.close", { kind: "ok" }),
  ]);
  expect(closed.state.runs[r(1)]).toMatchObject({
    end: { kind: "stopped" },
    endSource: "inferred-from-close",
  });
  expect(closed.state.runs[r(2)]?.state).toBe("admitted");
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (b.state.closing !== null) throw new Rejected("stop-already-asked"); → if (b.state.closing !== null) throw new Rejected("run-not-running");
it("ED44: Stop is refused with nothing running, for a run that does not exist or has ended, and a third time while the session closes", () => {
  expect(play([stop()]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-not-running" },
  });
  expect(play([...running, stop(9)]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "unknown-run" },
  });
  expect(play([...running, turnEnded, stop(1)]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-ended" },
  });
  expect(play([...running, stop(), stop(), stop()]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "stop-already-asked" },
  });
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (!waitingWords(run)) throw new Rejected("run-not-running", "Its agent has the message."); → if (run.state === "ended") throw new Rejected("run-not-running", "Its agent has the message.");
it("ED-WITHDRAW: A message taken back while it waits ends unsent and leaves the turn at work; once its run is admitted, taking it back is refused and stops nothing", () => {
  const taken = play([...running, send("also this"), withdraw(2)]);
  expect(taken.state.runs[r(2)]).toMatchObject({ state: "ended", end: { kind: "stopped" } });
  expect(taken.state.runs[r(2)]?.admittedAt ?? null).toBeNull();
  expect(taken.state.runs[r(1)]).toMatchObject({ state: "running", stopAsked: null });
  expect(taken.effects).toEqual([]);
  const admitted = play([send("go"), withdraw(1)]);
  expect(admitted.decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-not-running" },
  });
  expect(play([...running, withdraw(1)]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-not-running" },
  });
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (target === undefined) { → if (target !== undefined) {
it("ED-STOP-WAITING: The person's Stop of the conversation takes back their words waiting behind the turn, so no run of them starts after the Stop", () => {
  const stopped = play([...running, send("also this"), stop(), turnEnded]);
  expect(stopped.state.runs[r(2)]).toMatchObject({ state: "ended", end: { kind: "stopped" } });
  expect(stopped.state.runs[r(2)]?.admittedAt ?? null).toBeNull();
  expect(stopped.state.queue).toEqual([]);
  expect(stopped.state.activeRunId).toBeNull();
});
