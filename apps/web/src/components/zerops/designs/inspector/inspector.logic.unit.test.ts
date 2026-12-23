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
    layer: { kind: "button", absolute: false, undrawn: false, folded: null },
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

// witness: apps/web/src/components/zerops/designs/inspector/inspector.logic.ts | if (/^-?(?:\d+\.?\d*|\.\d+)$/u.test(declared)) return declared; → if (false) return declared;
it("INS-READBACK: A length reads in pixels as the element measures it, whatever the file writes, so a value typed never reads back as another, a line height's bare multiple stands as written, and a corner at half its shorter side or more reads Full; breaks: a typed 4 read back as a reset's 0, a line height of 0.98 read as 94.1, a round press read as 16777200", () => {
  // A button's reset says 0 under `rounded-sm`, whose own value comes from a variable: it measures 4.
  const typed = element(corners("4px"), { ...corners("0px"), "border-radius": "var(--radius-sm)" });
  expect(cornersOf(typed)).toEqual(["4px", "4px", "4px", "4px"]);
  // A rem the file writes reads as the pixels it measures.
  expect(
    lengthOf(element({ "padding-top": "24px" }, { "padding-top": "1.5rem" }), "padding-top"),
  ).toBe("24px");
  expect(
    lengthOf(element({ "padding-top": "6.08px" }, { "padding-top": "0.38rem" }), "padding-top"),
  ).toBe("6.08px");
  // A bare number is a line height's multiple of its font size: it stands as written.
  expect(
    lengthOf(element({ "line-height": "94.08px" }, { "line-height": "0.98" }), "line-height"),
  ).toBe("0.98");
  // Tailwind's rounded-full measures as a huge number; at half the shorter side it is already round.
  expect(cornersOf(element(corners("16777200px"), {}))).toEqual(["Full", "Full", "Full", "Full"]);
  expect(cornersOf(element(corners("22px"), {}))).toEqual(["Full", "Full", "Full", "Full"]);
  expect(cornersOf(element(corners("21px"), {}))).toEqual(["21px", "21px", "21px", "21px"]);
});
