import { expect, it } from "vite-plus/test";
import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";
import {
  loaderReceiptVerdict,
  updateOutcome,
  watchLoader,
  type LoaderWatch,
} from "./mateUpdate.ts";

const pressed = { from: "1", bootId: "old" };

// witness: packages/client-runtime/src/data/operations/mateUpdate.ts | server.serverVersion !== pressed.from → server.serverVersion === pressed.from
it("OP13: A dropped socket or the same boot proves no outcome of a Mate's update", () => {
  expect(updateOutcome(pressed, null)).toBeNull();
  expect(updateOutcome(pressed, { serverVersion: "1", bootId: "old" })).toBeNull();
  expect(updateOutcome(pressed, { serverVersion: "1" })).toBeNull();
});

// witness: packages/client-runtime/src/data/operations/mateUpdate.ts | return loaderReceiptVerdict(pressed.requestId, loader, watch); → return null;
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

// witness: packages/client-runtime/src/data/operations/mateUpdate.ts | if (watch !== undefined && watch.asks >= 2) → if (false)
it("OP-UNTAKEN: Under the release loader a press whose receipt never appears ends failed once the loader asked twice since the press (the second ask is a run that started after it, and a run takes the inbox before it asks), and a receipt listed once and gone later ends failed too; one ask alone still waits, since a run already past its intake may ask after the press; breaks: a press under a broken loader, or one whose receipt fell out of the list, shows updating forever", () => {
  const at = (ask: string) => `2026-12-14T08:0${ask.slice(1)}:00Z`;
  const loader = (ask: string, ids: ReadonlyArray<string> = []) => ({
    phase: "idle" as const,
    policy: "auto" as const,
    enabled: true,
    waiting: {},
    lastAsk: at(ask),
    requests: ids.map((id) => ({
      id,
      kind: "update",
      targets: ["mate"],
      done: false,
      outcome: {},
      resolved: {},
      result: "pending" as const,
    })),
  });
  const seen = (...loaders: ReadonlyArray<ReturnType<typeof loader>>) =>
    loaders.reduce<LoaderWatch | undefined>(
      (watch, each) => watchLoader(watch, "r-1", each),
      undefined,
    );
  const untaken = [loader("t0"), loader("t0"), loader("t1")];
  expect(loaderReceiptVerdict("r-1", loader("t1"), seen(...untaken))).toBeNull();
  expect(loaderReceiptVerdict("r-1", loader("t2"), seen(...untaken, loader("t2")))).toEqual({
    kind: "failed",
    reason: "This Mate's loader ran without taking the update.",
  });
  const lost = seen(loader("t0", ["r-1"]), loader("t1"));
  expect(loaderReceiptVerdict("r-1", loader("t1"), lost)).toEqual({
    kind: "failed",
    reason: "The update's receipt is gone from this Mate's loader.",
  });
  expect(
    loaderReceiptVerdict(
      "r-1",
      loader("t3", ["r-1"]),
      seen(...untaken, loader("t2"), loader("t3", ["r-1"])),
    ),
  ).toBeNull();
  // A stale reading replayed after the receipt was listed (an unrelated store publication carrying
  // the container's pre-press reading) proves nothing gone, and a later success still settles.
  const listed = seen(loader("t0"), loader("t1", ["r-1"]));
  const replayed = watchLoader(listed, "r-1", loader("t0"));
  expect(loaderReceiptVerdict("r-1", loader("t0"), replayed)).toBeNull();
  expect(
    loaderReceiptVerdict("r-1", loader("t1"), watchLoader(listed, "r-1", loader("t1"))),
  ).toBeNull();
  const done = {
    ...loader("t2"),
    requests: [
      {
        ...loader("t2", ["r-1"]).requests[0]!,
        done: true,
        result: "done" as const,
        outcome: { mate: { state: "committed" as const, version: "0.99.37" } },
      },
    ],
  };
  expect(loaderReceiptVerdict("r-1", done, watchLoader(replayed, "r-1", done))).toEqual({
    kind: "succeeded",
  });
});
