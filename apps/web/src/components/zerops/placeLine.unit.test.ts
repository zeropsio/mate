import { chipWords } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { placeLineStatus, type PlaceLine } from "./projects/projectCard.logic";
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
      label: undefined,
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

// witness: apps/web/src/components/zerops/system/PlaceLine.logic.ts | first.slice(first.indexOf(" ")) → undefined
it("MN-LACKSFOLD: A Stage that misses a value says Missing alone on a narrow line, with the value beside it; breaks: a phone reads Missing a v…", () => {
  expect(
    placeLineView({
      projectId: "stage",
      kind: "stage",
      name: "stage",
      dot: "lacking",
      words: ["Missing a value", "SMTP_KEY, read by web"],
      trouble: false,
      addresses: [],
      addressVersion: undefined,
    }),
  ).toMatchObject({
    tone: "warning",
    pill: { word: "Missing a value", folds: " a value", tone: "warning" },
    facts: ["SMTP_KEY, read by web"],
  });
});

// witness: apps/web/src/components/zerops/system/PlaceLine.logic.ts | line.run !== undefined && first.endsWith(GOES_LIVE) ? GOES_LIVE : undefined → undefined
it("MN-RELEASEFOLD: A release on its way with its meter folds what follows its version on a narrow line; breaks: the pill is cut inside the version", () => {
  const releasing: PlaceLine = {
    projectId: "prod",
    kind: "production",
    name: "prod",
    dot: "releasing",
    words: ["v0.1.1 goes live", "You started it"],
    trouble: false,
    addresses: [],
    addressVersion: undefined,
    run: { done: 1, total: 4 },
  };
  expect(placeLineView(releasing).pill).toEqual({
    word: "v0.1.1 goes live",
    folds: " goes live",
    tone: "info",
  });
  // With no meter beside it, or words of another kind, the pill stays whole.
  expect(placeLineView({ ...releasing, run: undefined }).pill?.folds).toBeUndefined();
  expect(
    placeLineView({ ...releasing, words: ["Rolling back to v0.1.0"] }).pill?.folds,
  ).toBeUndefined();
  // The pill's version is the only one: what runs meanwhile, or the same one named early, is not said.
  expect(
    placeLineView({
      ...releasing,
      addressVersion: {
        kind: "production",
        environmentId: undefined,
        projectId: "prod",
        label: undefined,
        line: ["Production", "v0.1.0"],
      },
    }).addressLine,
  ).toEqual(["Production"]);
});

// witness: apps/web/src/components/zerops/system/PlaceLine.logic.ts | if (line.byHand !== undefined) → if (line.byHand === "")
it("MN-BYHANDLINE: A Stage that runs a version put there by hand says that alone on its line; breaks: a card cuts the sentence to web runs… beside the version's name", () => {
  const byHand = "web runs v41, not v42, the last version recorded as live";
  const view = placeLineView({
    projectId: "stage",
    kind: "stage",
    name: "stage",
    dot: "running",
    words: [byHand, "No public address yet"],
    byHand,
    trouble: false,
    addresses: [],
    addressVersion: {
      kind: "stage",
      environmentId: undefined,
      projectId: "stage",
      label: undefined,
      line: ["Stage", "main", "hand-fix"],
    },
  });
  expect([view.addressLine, view.facts]).toEqual([["Stage"], [byHand]]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | chip.label === "prod" ? "Live" : "Running" → "Running"
it("MN-PLACE-LIVE: The menu calls a healthy Production Live and a healthy Stage Running", () => {
  const prod = { label: "prod", state: "ok" } as const;
  expect(chipWords(prod)).toContain("Live");
  expect(placeLineStatus(prod, "Production").words).toEqual(["Live"]);
  expect(chipWords({ label: "stage", state: "ok" })).toContain("Running");
});
