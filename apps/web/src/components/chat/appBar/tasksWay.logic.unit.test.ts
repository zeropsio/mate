import type { MateBarRow, MateTaskGroup } from "@t3tools/client-runtime/zerops/mateBar";
import { describe, expect, it } from "vite-plus/test";

import { wayArrived, wayNameOf, wayShown, type WayPress } from "./tasksWay.logic";

const row = (number: number, act?: MateBarRow["act"]): MateBarRow => ({
  key: `c:${String(number)}`,
  title: `Task ${String(number)}`,
  stop: 1,
  waits: act !== undefined,
  act,
  number,
  open: { kind: "change", number },
});
const groups = (
  accept: ReadonlyArray<MateBarRow>,
  merge: ReadonlyArray<MateBarRow> = [],
  working: ReadonlyArray<MateBarRow> = [],
): ReadonlyArray<MateTaskGroup> => [
  { id: "accept", rows: accept },
  { id: "merge", rows: merge },
  { id: "working", rows: working },
];
const pressed = (act: WayPress["act"], pending = true): ReadonlyMap<string, WayPress> =>
  new Map([["c:14", { act, at: 100, pending }]]);
const NONE = new Map<string, WayPress>();
const list = groups([row(14, "accept")], [row(9, "merge")], [row(15)]);

describe("wayShown", () => {
  it("lights the step the row under the pointer stands at, with its number", () => {
    const at = (key: string) =>
      wayShown({
        groups: list,
        point: { key, at: 1, press: false },
        presses: NONE,
        flight: undefined,
      });
    expect(at("c:14")).toMatchObject({ step: "draft", number: 14, preview: [] });
    expect(at("c:9")).toMatchObject({ step: "ready", number: 9 });
    expect(at("c:15")).toMatchObject({ step: undefined, number: 15 });
    expect(at("c:gone")).toMatchObject({ step: undefined, number: undefined });
  });

  it("draws a press's way while pointed at, and half of it once sent", () => {
    const point = { key: "c:14", at: 200, press: true };
    expect(wayShown({ groups: list, point, presses: NONE, flight: undefined }).preview).toEqual([
      "accept",
    ]);
    expect(
      wayShown({ groups: list, point, presses: pressed("accept"), flight: undefined }),
    ).toMatchObject({ preview: [], pending: { route: "accept", settled: true } });
    expect(
      wayShown({ groups: list, point, presses: pressed("accept", false), flight: undefined })
        .pending,
    ).toBeUndefined();
  });
});

describe("wayArrived", () => {
  it("has an accepted task arrive once it is ready to merge, not while its checks run", () => {
    expect(wayArrived(list, pressed("accept"))).toEqual([]);
    expect(wayArrived(groups([], [], [row(14)]), pressed("accept"))).toEqual([]);
    expect(wayArrived(groups([], [row(14, "merge")]), pressed("accept"))).toEqual([
      { key: "c:14", route: "accept" },
    ]);
  });

  it("has a merged task arrive once it left the list", () => {
    expect(wayArrived(groups([], [row(14, "merge")]), pressed("merge"))).toEqual([]);
    expect(wayArrived(groups([]), pressed("merge"))).toEqual([{ key: "c:14", route: "merge" }]);
  });
});

describe("wayNameOf", () => {
  it("centres a short name and cuts one longer than the drawing holds", () => {
    expect(wayNameOf("Lark")).toEqual({ words: "Lark", centred: true });
    expect(wayNameOf("Plant shop").centred).toBe(false);
    expect(wayNameOf("x".repeat(40)).words).toHaveLength(30);
  });
});
