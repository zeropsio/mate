import { expect, it } from "vite-plus/test";

import { pressTaken } from "./conditions.ts";
import { pressEdits } from "./play.ts";
import {
  clickPresses,
  hoverOver,
  keyMatches,
  keyName,
  startEdits,
  startOf,
  writtenStart,
} from "./starts.ts";

const attributes = (record: Record<string, string>) => new Map(Object.entries(record));

// witness: packages/shared/src/design/io/starts.ts | : Number(time[1]) * (time[2]?.toLowerCase() === "ms" || time[2] === undefined ? 1 : 1000); → : Number(time[1]);
it("DIO-STARTREAD: A press starts on hover, after a delay written in seconds or milliseconds and held to a minute, or by a key; anything else, a key unnamed included, is a press", () => {
  expect(startOf(attributes({ "data-on": "hover" }))).toEqual({ kind: "hover" });
  expect(startOf(attributes({ "data-on": "after 2s" }))).toEqual({ kind: "delay", ms: 2000 });
  expect(startOf(attributes({ "data-on": "after 1.5s" }))).toEqual({ kind: "delay", ms: 1500 });
  expect(startOf(attributes({ "data-on": "After 800ms" }))).toEqual({ kind: "delay", ms: 800 });
  expect(startOf(attributes({ "data-on": "after 600" }))).toEqual({ kind: "delay", ms: 600 });
  expect(startOf(attributes({ "data-on": "after 5m" }))).toEqual({ kind: "delay", ms: 2000 });
  expect(startOf(attributes({ "data-on": "after 300s" }))).toEqual({ kind: "delay", ms: 60_000 });
  expect(startOf(attributes({ "data-on": "key ArrowRight" }))).toEqual({
    kind: "key",
    key: "ArrowRight",
  });
  expect(startOf(attributes({ "data-on": "key" }))).toEqual({ kind: "press" });
  expect(startOf(attributes({ "data-on": "swipe" }))).toEqual({ kind: "press" });
  expect(startOf(attributes({}))).toEqual({ kind: "press" });
});

// witness: packages/shared/src/design/io/starts.ts | return `after ${ms % 1000 === 0 ? `${String(ms / 1000)}s` : `${String(ms)}ms`}`; → return `after ${String(ms)}s`;
it("DIO-STARTWRITE: A start is written as it reads back, whole seconds as seconds and the rest in milliseconds, and a press writes none, taking a written start away", () => {
  for (const start of [
    { kind: "hover" },
    { kind: "delay", ms: 2000 },
    { kind: "delay", ms: 750 },
    { kind: "key", key: "Space" },
  ] as const) {
    expect(startOf(attributes({ "data-on": writtenStart(start)! }))).toEqual(start);
  }
  expect(writtenStart({ kind: "delay", ms: 3000 })).toBe("after 3s");
  const hovering = { id: "n1", attributes: attributes({ "data-go": "cart", "data-on": "hover" }) };
  expect(startEdits(hovering, { kind: "press" })).toEqual([
    { kind: "attribute", nodes: ["n1"], name: "data-on", value: null },
  ]);
  expect(startEdits(hovering, { kind: "hover" })).toEqual([]);
});

// witness: packages/shared/src/design/io/play.ts | for (const name of [...CONDITION_ATTRIBUTES, START_ATTRIBUTE]) wanted.set(name, null); → for (const name of CONDITION_ATTRIBUTES) wanted.set(name, null);
it("DIO-STARTGOES: A press taken away takes what starts it along, and one changed keeps it", () => {
  const node = {
    id: "n1",
    tag: "div",
    attributes: attributes({ "data-go": "cart.html", "data-on": "after 2s" }),
  };
  expect(pressEdits(node, null)).toContainEqual({
    kind: "attribute",
    nodes: ["n1"],
    name: "data-on",
    value: null,
  });
  expect(
    pressEdits(node, { kind: "go", screen: "home.html", motion: "none" }).map((each) =>
      each.kind === "attribute" ? each.name : each.kind,
    ),
  ).toEqual(["data-go"]);
});

// witness: packages/shared/src/design/io/starts.ts | return start.kind === "press" || (start.kind === "hover" && pointer !== "mouse"); → return start.kind === "press" || start.kind === "hover";
it("DIO-STARTCLICK: A click by a mouse does not press again what started on hover, and a finger's tap or the keys' Enter presses it, as nothing hovered", () => {
  expect(clickPresses({ kind: "hover" }, "mouse")).toBe(false);
  expect(clickPresses({ kind: "hover" }, "touch")).toBe(true);
  expect(clickPresses({ kind: "hover" }, "pen")).toBe(true);
  expect(clickPresses({ kind: "hover" }, "")).toBe(true);
  expect(clickPresses({ kind: "press" }, "mouse")).toBe(true);
  expect(clickPresses({ kind: "delay", ms: 1000 }, "mouse")).toBe(false);
});

// witness: packages/shared/src/design/io/starts.ts | /^(?:Escape|Tab|Shift → /^(?:Tab|Shift
it("DIO-STARTKEY: A key pressed into the field names the start's key, the space bar as Space and a letter small, never Escape, Tab or a modifier alone; the key matches in either case", () => {
  expect(keyName(" ")).toBe("Space");
  expect(keyName("K")).toBe("k");
  expect(keyName("ArrowRight")).toBe("ArrowRight");
  expect([keyName("Escape"), keyName("Tab"), keyName("Shift"), keyName("Meta")]).toEqual([
    null,
    null,
    null,
    null,
  ]);
  expect(keyMatches("k", "K")).toBe(true);
  expect(keyMatches("Space", " ")).toBe(true);
  expect(keyMatches("ArrowRight", "ArrowLeft")).toBe(false);
});

// witness: packages/shared/src/design/io/conditions.ts | ? ["data-motion", "data-place", "data-keep", "data-on"] → ? ["data-motion", "data-place", "data-keep"]
it("DIO-STARTOVER: A screen opened on hover stands while the pointer stays and lets it through, or stays after where it is kept, the same when its condition opens its otherwise", () => {
  expect(hoverOver({ kind: "hover" }, false)).toBe("passes");
  expect(hoverOver({ kind: "hover" }, true)).toBe("stays");
  expect(hoverOver({ kind: "press" }, false)).toBeNull();
  const elsewhere = pressTaken(
    {
      "data-open": "cart.html",
      "data-on": "hover",
      "data-if": "cart",
      "data-else-open": "empty.html",
    },
    false,
  )!;
  expect(hoverOver(startOf(attributes(elsewhere)), "data-keep" in elsewhere)).toBe("passes");
});
