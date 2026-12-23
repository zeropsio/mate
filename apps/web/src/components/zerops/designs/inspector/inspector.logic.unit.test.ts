import { expect, it } from "vite-plus/test";

import { readScreen } from "@t3tools/shared/design/tree";

import {
  cornersOf,
  inspectorSections,
  layoutEdit,
  layoutEdits,
  lengthOf,
  type InspectedElement,
} from "./inspector.logic";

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

// witness: apps/web/src/components/zerops/designs/inspector/inspector.logic.ts |           "justify-content": FLEX_ALIGN[mode === "column" ? pad.y : pad.x], →           "justify-content": FLEX_ALIGN[mode === "column" ? pad.x : pad.y],
it("INS-LAYOUT-TURN: A row turned into a column keeps its children as they stood: one that filled the width still fills it, one that filled the height still fills it, and what sat middle left still sits middle left; turned on, what lay pinned in it joins the flow; breaks: cards that filled a row come out 167 wide and centred", () => {
  const tree = readScreen(
    `<body><div class="flex items-center"><article class="flex-1">A</article><aside class="self-stretch">B</aside><p class="absolute left-4 top-2">C</p></div></body>`,
  );
  const row = tree.nodes.get("n1")!;
  const inspected = (display: string, direction: string): InspectedElement => ({
    ...element(
      {
        display,
        "flex-direction": direction,
        "justify-content": "normal",
        "align-items": "center",
      },
      {},
    ),
    node: row,
  });
  expect(layoutEdits([inspected("flex", "row")], "column", tree.nodes)).toEqual([
    layoutEdit([inspected("flex", "row")], "column"),
    {
      kind: "style",
      nodes: ["n1"],
      set: { "justify-content": "center", "align-items": "flex-start" },
    },
    {
      kind: "style",
      nodes: ["n2"],
      set: { flex: null, "flex-grow": null, "align-self": "stretch" },
    },
    { kind: "style", nodes: ["n3"], set: { "align-self": null, flex: "1 1 0%" } },
  ]);
  expect(layoutEdits([inspected("block", "row")], "row", tree.nodes).at(-1)).toEqual({
    kind: "style",
    nodes: ["n4"],
    set: { position: null, left: null, top: null, right: null, bottom: null },
  });
});

// witness: apps/web/src/components/zerops/designs/inspector/inspector.logic.ts | const lead: InspectorSectionId = sections.includes("type") → const lead: InspectorSectionId = sections.includes("stroke")
it("INS-SECTIONS-LEAD: One thing in hand opens its column with what it is made of, the group its bar shows: a text its type, a thing that lays out its own its layout, a picture or a plain box its fill; where it stands comes second, and several things open with where they stand.", () => {
  const of = (tag: string, text: string | null, display: string): InspectedElement => {
    const base = element({ display }, {});
    return { ...base, node: { ...base.node, tag, text } };
  };
  const sections = (...elements: ReadonlyArray<InspectedElement>) =>
    inspectorSections({ kind: "elements", elements, nodes: new Map(), card: null }, []);
  expect(sections(of("h1", "Plants", "block")).slice(0, 2)).toEqual(["type", "position"]);
  expect(sections(of("div", null, "flex")).slice(0, 3)).toEqual(["layout", "position", "fill"]);
  expect(sections(of("div", null, "block")).slice(0, 3)).toEqual(["fill", "position", "layout"]);
  expect(sections(of("img", null, "block")).slice(0, 2)).toEqual(["fill", "position"]);
  expect(sections(of("h1", "A", "block"), of("h1", "B", "block"))[0]).toBe("position");
});
