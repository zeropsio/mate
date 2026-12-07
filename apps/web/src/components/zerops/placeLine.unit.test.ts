import { expect, it } from "vite-plus/test";

import type { PlaceLine } from "./projects/projectCard.logic";
import { placeLineView } from "./system/PlaceLine.logic";

// witness: apps/web/src/components/zerops/system/PlaceLine.logic.ts |   const [first, ...rest] = line.words.filter((word) => !said.has(word.toLowerCase())); →   const [first, ...rest] = line.words;
it("MN479: A place's line says a fact once: a word its address's line already says is not said again as the place's status; breaks: a production something else deploys reads Production · outside Mate · Outside Mate", () => {
  const outside: PlaceLine = {
    projectId: undefined,
    kind: "production",
    name: "prod",
    dot: "none",
    words: ["Outside Mate"],
    trouble: false,
    addresses: [],
    addressVersion: {
      kind: "production",
      environmentId: undefined,
      projectId: undefined,
      release: undefined,
      line: ["Production", "outside Mate"],
    },
  };
  const view = placeLineView(outside);
  expect([view.addressLine.slice(1), view.facts]).toEqual([["outside Mate"], []]);
  // That it runs the version its line already shows is the same fact.
  const live: PlaceLine = {
    ...outside,
    dot: "running",
    words: ["runs v1.4.0"],
    addressVersion: { ...outside.addressVersion!, line: ["Production", "v1.4.0", "2:31 PM"] },
  };
  expect(placeLineView(live).facts).toEqual([]);
  expect(placeLineView({ ...live, words: ["runs v1.3.0"] }).facts).toEqual(["runs v1.3.0"]);
  // A status the address does not say stays.
  expect(placeLineView({ ...outside, words: ["Not released yet"] }).facts).toEqual([
    "Not released yet",
  ]);
});
