import { expect, it } from "vite-plus/test";
import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";
import { updateOutcome } from "./mateUpdate.ts";

const pressed = { from: "1", bootId: "old" };

// witness: packages/client-runtime/src/data/operations/mateUpdate.ts | server.serverVersion !== pressed.from → server.serverVersion === pressed.from
it("OP13: A dropped socket or the same boot proves no outcome of a Mate's update", () => {
  expect(updateOutcome(pressed, null)).toBeNull();
  expect(updateOutcome(pressed, { serverVersion: "1", bootId: "old" })).toBeNull();
  expect(updateOutcome(pressed, { serverVersion: "1" })).toBeNull();
});

// witness: packages/client-runtime/src/data/operations/mateUpdate.ts | restartVerdict(pressed.restart, pressed, server, answer) → restartVerdict(pressed.restart, pressed, server, pressed)
it("OP14: A press answered during a reboot waits for the boot after the one that answered", () => {
  const line = (
    zcp: NonNullable<ExecutionEnvironmentUpdate["zcp"]>,
  ): ExecutionEnvironmentUpdate => ({
    installed: "1",
    latest: "1",
    available: false,
    checkedAt: "now",
    zcp,
    restart: { needed: zcp.behind },
  });
  const behind = { installed: "9.225.0", latest: "9.226.0", behind: true };
  const current = { installed: "9.226.0", latest: "9.226.0", behind: false };
  const restart = { ...pressed, restart: { zcp: "9.226.0" } };
  const during = { bootId: "mid" };
  expect(
    updateOutcome(restart, { serverVersion: "1", bootId: "mid", update: line(behind) }, during),
  ).toBeNull();
  expect(
    updateOutcome(restart, { serverVersion: "1", bootId: "new", update: line(current) }, during),
  ).toEqual({ kind: "succeeded" });
});

// witness: packages/client-runtime/src/data/operations/mateUpdate.ts | Date.parse(held.since) >= pressed.pressedAt → Date.parse(held.since) > 0
it("OP-HELD: A press the Mate answered not now ends with the Mate's words for the work it waited on, its conversation's id left off; a not now from before the press ends nothing; breaks: the row says Updating for minutes, then quietly offers the update again with no word why", () => {
  const postponed = (since: string): ExecutionEnvironmentUpdate => ({
    installed: "1",
    latest: "2",
    available: true,
    checkedAt: since,
    automatic: {
      protocol: 2,
      phase: "postponed",
      runningVersion: "1",
      postponedSince: since,
      postponedFor: "mate 2",
      postponedWhy: "crew-crew2-theo-1: Theo's turn hasn't finished",
    },
  });
  const press = { ...pressed, pressedAt: Date.parse("2026-12-12T09:29:00Z") };
  const server = (since: string) => ({
    serverVersion: "1",
    bootId: "old",
    update: postponed(since),
  });
  expect([
    updateOutcome(press, server("2026-12-12T09:41:37Z")),
    updateOutcome(press, server("2026-12-12T09:21:19Z")),
  ]).toEqual([{ kind: "failed", reason: "Theo's turn hasn't finished" }, null]);
});

// witness: packages/client-runtime/src/data/operations/mateUpdate.ts | return loaderReceiptVerdict(pressed.requestId, loader); → return null;
it("OP-RECEIPT: Under the release loader a press settles on its own request's receipt by id once done, never on a version change: all parts committed succeed, a failed part names itself and why, a part still waiting says why; breaks: a zcp-only update spins forever, or a two-part update whose zcp part failed reads as success because the Mate's version moved", () => {
  const press = { ...pressed, requestId: "r-1" };
  const line = (
    requests: NonNullable<ExecutionEnvironmentUpdate["loader"]>["requests"],
  ): ExecutionEnvironmentUpdate => ({
    installed: "2",
    latest: "2",
    available: false,
    checkedAt: "now",
    loader: { phase: "idle", policy: "auto", enabled: true, waiting: {}, requests },
  });
  const request = (
    done: boolean,
    outcome: NonNullable<ExecutionEnvironmentUpdate["loader"]>["requests"][number]["outcome"],
    id = "r-1",
  ) => ({
    id,
    kind: "update",
    targets: ["mate", "zcp"],
    done,
    outcome,
    resolved: {},
    result: done ? ("done" as const) : ("pending" as const),
  });
  const on = (update: ExecutionEnvironmentUpdate) =>
    updateOutcome(press, { serverVersion: "2", bootId: "new", update });
  expect(on(line([]))).toBeNull();
  expect(on(line([request(true, { mate: { state: "committed" } }, "r-0")]))).toBeNull();
  expect(on(line([request(false, { mate: { state: "committed", version: "2" } })]))).toBeNull();
  expect(
    on(
      line([
        request(true, {
          mate: { state: "committed", version: "2" },
          zcp: { state: "committed", version: "9.427.0" },
        }),
      ]),
    ),
  ).toEqual({ kind: "succeeded" });
  expect(
    on(
      line([
        request(true, {
          mate: { state: "committed", version: "2" },
          zcp: { state: "failed", version: "9.427.0", why: "selfcheck failed" },
        }),
      ]),
    ),
  ).toEqual({
    kind: "failed",
    reason: "The update of Zerops Control Plane 9.427.0 failed: selfcheck failed",
  });
  expect(
    on(line([request(true, { mate: { state: "waiting", why: "a turn is running" } })])),
  ).toEqual({ kind: "failed", reason: "Not installed yet: mate waits (a turn is running)." });
});
