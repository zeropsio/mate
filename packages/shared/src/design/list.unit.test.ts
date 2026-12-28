import type { DesignList, DesignListEvent, DesignSummary } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { listChanges, withListEvent } from "./list.ts";

const design = (name: string, screens = 1): DesignSummary => ({
  path: `app-designs/design/${name}` as DesignSummary["path"],
  name,
  screens,
  changedAt: null,
  saved: { _tag: "saving" },
});
const list = (...designs: ReadonlyArray<DesignSummary>): DesignList => ({
  designs,
  home: "app-designs",
  guide: "/guide",
  whole: false,
});
const paths = (one: DesignList | null) =>
  one?.designs.map(({ name, screens }) => `${name}:${screens}`);

// witness: packages/shared/src/design/list.ts |       gone.has(design.path) || changed.has(design.path) ? [] : [design], →       changed.has(design.path) ? [] : [design],
it("DSG-LISTEVENTS: The design list is the whole list told at a subscription's start, then each change applied by path: a summary changed or new, a design gone, a list field changed or gone; a change before any whole list is no list, and a whole list told again (a reconnect) stands as told; breaks: after a Mate's start every open screen gets all 200 designs again at each design settled, or a design taken away stays in the list", () => {
  const start = list(design("juno"), design("mira"));
  const steps: ReadonlyArray<
    readonly [string, DesignListEvent, ReadonlyArray<string> | undefined]
  > = [
    [
      "a change before the list",
      { _tag: "changed", designs: [design("meadow")], gone: [] },
      undefined,
    ],
    ["the whole list", { _tag: "list", list: start }, ["juno:1", "mira:1"]],
    [
      "one changed",
      { _tag: "changed", designs: [design("mira", 3)], gone: [] },
      ["juno:1", "mira:3"],
    ],
    [
      "one new",
      { _tag: "changed", designs: [design("jade")], gone: [] },
      ["jade:1", "juno:1", "mira:3"],
    ],
    [
      "one gone",
      { _tag: "changed", designs: [], gone: [design("juno").path] },
      ["jade:1", "mira:3"],
    ],
    ["a reconnect", { _tag: "list", list: list(design("meadow")) }, ["meadow:1"]],
  ];
  let held: DesignList | null = null;
  const seen = steps.map(([label, event]) => {
    held = withListEvent(held, event);
    return [label, paths(held)];
  });
  expect(seen).toEqual(steps.map(([label, , want]) => [label, want]));

  // A list field: changed, and gone (null).
  const fields = withListEvent(start, {
    _tag: "changed",
    designs: [],
    gone: [],
    whole: true,
    home: null,
  });
  expect([fields?.whole, fields?.home, fields?.guide]).toEqual([true, undefined, "/guide"]);
});

// witness: packages/shared/src/design/list.ts |   const designs = after.designs.filter((design) => !sameValue(was.get(design.path), design)); →   const designs = after.designs;
it("DSG-LISTCHANGES: What the server tells of a new list is only what differs from the one it told, by value: a settle that changes nothing tells nothing, one design saved tells that summary alone, and applied to the old list it gives the new; breaks: each settle after a start sends the whole list to every open screen", () => {
  const before = list(design("juno"), design("mira"));
  const same = list(design("juno"), design("mira"));
  const saved = list(design("juno"), {
    ...design("mira"),
    saved: { _tag: "saved", at: null, by: [] },
  });
  const gone = { ...list(design("mira")), whole: true };
  expect(listChanges(before, same)).toBeNull();
  expect(listChanges(before, saved)?.designs.map(({ name }) => name)).toEqual(["mira"]);
  expect(listChanges(before, gone)).toEqual({
    _tag: "changed",
    designs: [],
    gone: [design("juno").path],
    whole: true,
  });
  for (const after of [saved, gone])
    expect(withListEvent(before, listChanges(before, after)!)).toEqual(after);
});
