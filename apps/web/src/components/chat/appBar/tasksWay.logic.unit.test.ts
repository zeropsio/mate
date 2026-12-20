import type { MateBarRow, MateTaskGroup } from "@t3tools/client-runtime/zerops/mateBar";
import { expect, it } from "vite-plus/test";

import { tasksPanelView } from "./tasksPanel.logic";
import { wayArrived, wayNameOf, wayShown, type WayPress } from "./tasksWay.logic";

type Press = NonNullable<MateBarRow["act"]>["press"];
const actOf = (press: Press) => ({ press, word: press });
const row = (number: number, press?: Press): MateBarRow => ({
  key: `c:${String(number)}`,
  title: `Task ${String(number)}`,
  stop: 1,
  waits: press !== undefined,
  act: press === undefined ? undefined : actOf(press),
  number,
  open: { kind: "change", number },
});
const groups = (
  accept: ReadonlyArray<MateBarRow>,
  merge: ReadonlyArray<MateBarRow> = [],
): ReadonlyArray<MateTaskGroup> => [
  { id: "accept", rows: accept },
  { id: "merge", rows: merge },
];
const pressed = (press: Press, pending = true): ReadonlyMap<string, WayPress> =>
  new Map([["c:14", { act: actOf(press), at: 100, pending }]]);
const NONE = new Map<string, WayPress>();
const list = groups([row(14, "accept"), row(15)], [row(9, "merge")]);

// witness: apps/web/src/components/chat/appBar/tasksWay.logic.ts | group === "merge" ? "ready" → group === "merge" ? "draft"
it("AB-WAYSTEP: The tasks' drawing lights the step the row under the pointer stands at, with its number, and none for a row no longer listed; breaks: pointing at a task ready to merge lights the Draft step", () => {
  const at = (key: string) =>
    wayShown({
      groups: list,
      point: { key, at: 1, press: false },
      presses: NONE,
      flight: undefined,
    });
  expect(at("c:14")).toMatchObject({ step: "draft", number: 14, preview: [] });
  expect(at("c:9")).toMatchObject({ step: "ready", number: 9 });
  expect(at("c:15")).toMatchObject({ step: "draft", number: 15, preview: [] });
  expect(at("c:gone")).toMatchObject({ step: undefined, number: undefined });
});

// witness: apps/web/src/components/chat/appBar/tasksWay.logic.ts | settled: sent.at < point.at → settled: sent.at > point.at
it("AB-WAYPRESS: The tasks' drawing shows a press's way while the pointer is on it, and half of it once sent before the pointer came back, until HQ answers; breaks: a sent Accept draws its way as if not yet pressed", () => {
  const point = { key: "c:14", at: 200, press: true };
  expect(wayShown({ groups: list, point, presses: NONE, flight: undefined }).preview).toEqual([
    "accept",
  ]);
  expect(
    wayShown({ groups: list, point, presses: pressed("accept"), flight: undefined }),
  ).toMatchObject({ preview: [], pending: { route: "accept", settled: true } });
  expect(
    wayShown({ groups: list, point, presses: pressed("accept", false), flight: undefined }).pending,
  ).toBeUndefined();
});

// witness: apps/web/src/components/chat/appBar/tasksWay.logic.ts | group === "merge" ? [{ key, route: "accept" }] → group !== undefined ? [{ key, route: "accept" }]
it("AB-WAYACCEPTED: An accepted task arrives on the tasks' drawing once it stands ready to merge, not while it still stands among the Drafts; breaks: the drawing flies a task to Ready to merge while its checks still run", () => {
  expect(wayArrived(list, pressed("accept"))).toEqual([]);
  expect(wayArrived(groups([row(14)]), pressed("accept"))).toEqual([]);
  expect(wayArrived(groups([], [row(14, "merge")]), pressed("accept"))).toEqual([
    { key: "c:14", route: "accept" },
  ]);
});

// witness: apps/web/src/components/chat/appBar/tasksWay.logic.ts | group === undefined ? [{ key, route: "merge" }] → group !== "accept" ? [{ key, route: "merge" }]
it("AB-WAYMERGED: A merged task arrives on the tasks' drawing once it left the list, not while it still stands ready to merge; breaks: the drawing flies a task to main before HQ merged it", () => {
  expect(wayArrived(groups([], [row(14, "merge")]), pressed("merge"))).toEqual([]);
  expect(wayArrived(groups([]), pressed("merge"))).toEqual([{ key: "c:14", route: "merge" }]);
});

// witness: apps/web/src/components/chat/appBar/tasksWay.logic.ts | centred: letters.length <= CENTRED → centred: letters.length <= LONGEST
it("AB-WAYNAME: The Mate's name under its face on the tasks' drawing stands centred while it fits there, else from the drawing's edge, and is cut past 30 characters; breaks: a long name centred under the face runs off both sides of the drawing", () => {
  expect(wayNameOf("Lark")).toEqual({ words: "Lark", centred: true });
  expect(wayNameOf("Plant shop").centred).toBe(false);
  expect(wayNameOf("x".repeat(40)).words).toHaveLength(30);
});

// witness: apps/web/src/components/chat/appBar/tasksWay.logic.ts | if (routes.length === 0) return []; → if (routes.length < 0) return [];
it("AB-WAYREBUILD: An Update Preview pressed on a task ready to merge draws no way and never arrives: the task stays where it stood while its Preview rebuilds; breaks: the drawing flies a task to main the moment its Preview is updated", () => {
  const ready = groups([], [row(14, "rebuild")]);
  const point = { key: "c:14", at: 200, press: true };
  expect(wayShown({ groups: ready, point, presses: NONE, flight: undefined }).preview).toEqual([]);
  expect(
    wayShown({ groups: ready, point, presses: pressed("rebuild"), flight: undefined }).pending,
  ).toBeUndefined();
  expect(wayArrived(groups([]), pressed("rebuild"))).toEqual([]);
});

// witness: apps/web/src/components/chat/appBar/tasksPanel.logic.ts |     merged: bar.release?.waits?.count ?? null, →     merged: null,
it("AB-WAYMERGEDCOUNT: The tasks' drawing counts Merged as HQ's release offer does, the Release button's number, and no number where the offer says none; breaks: the drawing's Merged reads nothing while the Release button says 3 changes wait", () => {
  const bar = { inProgress: [], inReview: [], queued: 0 };
  const offered = (count: number | null) =>
    tasksPanelView({
      ...bar,
      release: {
        look: "offered",
        said: "",
        opens: { kind: "card" },
        waits: { whose: "yours", count },
      },
    }).merged;
  expect([offered(3), offered(null), tasksPanelView(bar).merged]).toEqual([3, null, null]);
});
