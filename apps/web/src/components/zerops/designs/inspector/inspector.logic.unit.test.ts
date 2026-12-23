import { expect, it } from "vite-plus/test";

import { cornersOf, lengthOf, type InspectedElement } from "./inspector.logic";

const element = (
  computed: Record<string, string>,
  declared: Record<string, string>,
  box = { x: 0, y: 0, width: 84, height: 44 },
): InspectedElement => ({
  node: {
    id: "n1",
    tag: "button",
    parent: null,
    children: [],
    attributes: new Map(),
    text: "Buy",
    typable: true,
    label: "Buy",
    layer: { kind: "button", absolute: false, undrawn: false, leftOut: null },
    range: [0, 0],
    startTag: [0, 0],
    endTag: null,
  },
  box,
  computed,
  declared,
  parent: null,
});

const corners = (px: string) => ({
  "border-top-left-radius": px,
  "border-top-right-radius": px,
  "border-bottom-right-radius": px,
  "border-bottom-left-radius": px,
});

// witness: apps/web/src/components/zerops/designs/inspector/inspector.logic.ts | if (inPixels === null || !Number.isFinite(measured) || Math.abs(inPixels - measured) < 0.5) { → if (true) {
it("INS-READBACK: A length reads as its file writes it only while the element has that length, so a value typed never reads back as another, a line height's bare multiple stands as written, and a corner at half its shorter side or more reads Full; breaks: a typed 4 read back as a reset's 0, a line height of 0.98 read as 94.1, a round press read as 16777200", () => {
  // A button's reset says 0 under `rounded-sm`, whose own value comes from a variable: it measures 4.
  const typed = element(corners("4px"), { ...corners("0px"), "border-radius": "var(--radius-sm)" });
  expect(cornersOf(typed)).toEqual(["4px", "4px", "4px", "4px"]);
  // The file's own words stand while they are what it measures, a rem at the page's 16 px.
  expect(
    lengthOf(element({ "padding-top": "24px" }, { "padding-top": "1.5rem" }), "padding-top"),
  ).toBe("1.5rem");
  expect(
    lengthOf(element({ "padding-top": "16px" }, { "padding-top": "1.5rem" }), "padding-top"),
  ).toBe("16px");
  expect(
    lengthOf(element({ "padding-top": "16px" }, { "padding-top": "16px" }), "padding-top"),
  ).toBe("16px");
  // A bare number is a line height's multiple of its font size: it stands as written.
  expect(
    lengthOf(element({ "line-height": "94.08px" }, { "line-height": "0.98" }), "line-height"),
  ).toBe("0.98");
  // Tailwind's rounded-full measures as a huge number; at half the shorter side it is already round.
  expect(cornersOf(element(corners("16777200px"), {}))).toEqual(["Full", "Full", "Full", "Full"]);
  expect(cornersOf(element(corners("22px"), {}))).toEqual(["Full", "Full", "Full", "Full"]);
  expect(cornersOf(element(corners("21px"), {}))).toEqual(["21px", "21px", "21px", "21px"]);
});
