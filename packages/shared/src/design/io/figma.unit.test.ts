import { expect, it } from "vite-plus/test";

import { figmaToDesign, screenTitles, sectionIsBoard, type FigmaDocument } from "./figma.ts";
import { readKiwiMessage, readKiwiSchema } from "./kiwi.ts";

const guid = (localID: number) => ({ sessionID: 1, localID });
const under = (parent: number, position: string) => ({ guid: guid(parent), position });
const white = { r: 1, g: 1, b: 1, a: 1 };
const solid = (color: { r: number; g: number; b: number; a: number }, extra = {}) => [
  { type: "SOLID", color, opacity: 1, visible: true, ...extra },
];

/** A page holding a frame with auto layout, a component and its instance, and two colour modes. */
const DOCUMENT: FigmaDocument = {
  blobs: [],
  pictures: new Map([["ab".repeat(20), new Uint8Array([1, 2, 3])]]),
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    {
      guid: guid(2),
      parentIndex: under(1, "!"),
      type: "VARIABLE_SET",
      name: "Theme",
      variableSetModes: [
        { id: guid(3), name: "Light" },
        { id: guid(4), name: "Dark" },
      ],
    },
    {
      guid: guid(5),
      parentIndex: under(1, '"'),
      type: "VARIABLE",
      name: "Brand/Ink",
      variableSetID: { guid: guid(2) },
      variableResolvedType: "COLOR",
      variableDataValues: {
        entries: [
          { modeID: guid(3), variableData: { value: { colorValue: { r: 0, g: 0, b: 0, a: 1 } } } },
          { modeID: guid(4), variableData: { value: { colorValue: white } } },
        ],
      },
    },
    {
      guid: guid(10),
      parentIndex: under(1, "#"),
      type: "FRAME",
      name: "Home",
      size: { x: 1440, y: 900 },
      transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
      stackMode: "VERTICAL",
      stackSpacing: 24,
      stackHorizontalPadding: 32,
      stackVerticalPadding: 16,
      stackPaddingRight: 32,
      stackPaddingBottom: 16,
      stackPrimarySizing: "FIXED",
      stackCounterAlignItems: "CENTER",
      fillPaints: solid(white),
    },
    {
      guid: guid(11),
      parentIndex: under(10, "!"),
      type: "TEXT",
      name: "Title",
      size: { x: 400, y: 48 },
      fontSize: 40,
      fontName: { family: "Inter", style: "Bold" },
      textAutoResize: "WIDTH_AND_HEIGHT",
      textData: { characters: "Hello & welcome" },
      fillPaints: solid(
        { r: 0, g: 0, b: 0, a: 1 },
        { colorVar: { value: { alias: { guid: guid(5) } } } },
      ),
    },
    {
      guid: guid(12),
      parentIndex: under(10, '"'),
      type: "RECTANGLE",
      name: "Cover",
      size: { x: 320, y: 200 },
      stackChildAlignSelf: "STRETCH",
      cornerRadius: 12,
      fillPaints: [
        { type: "IMAGE", visible: true, image: { hash: "ab".repeat(20) }, imageScaleMode: "FILL" },
      ],
    },
    {
      guid: guid(13),
      parentIndex: under(10, "#"),
      type: "INSTANCE",
      name: "Button",
      size: { x: 120, y: 40 },
      symbolData: { symbolID: guid(20) },
      componentPropAssignments: [
        { defID: guid(30), value: { textValue: { characters: "Buy now" } } },
      ],
    },
    {
      guid: guid(20),
      parentIndex: under(1, "$"),
      type: "SYMBOL",
      name: "Button",
      size: { x: 120, y: 40 },
      componentPropDefs: [
        {
          id: guid(30),
          name: "Label",
          type: "TEXT",
          initialValue: { textValue: { characters: "Go" } },
        },
      ],
      stackMode: "HORIZONTAL",
      stackHorizontalPadding: 16,
      stackPaddingRight: 16,
      cornerRadius: 9999,
      fillPaints: solid({ r: 0, g: 0, b: 0, a: 1 }),
    },
    {
      guid: guid(21),
      parentIndex: under(20, "!"),
      type: "TEXT",
      name: "Label",
      size: { x: 40, y: 20 },
      textAutoResize: "WIDTH_AND_HEIGHT",
      fontSize: 14,
      textData: { characters: "Go" },
      componentPropRefs: [{ defID: guid(30), componentPropNodeField: "TEXT_DATA" }],
      fillPaints: solid(white),
    },
    {
      guid: guid(40),
      parentIndex: under(1, "%"),
      type: "WIDGET",
      name: "Poll",
      size: { x: 10, y: 10 },
    },
  ],
};

// witness: packages/shared/src/design/io/figma.ts |       if (num(node.stackSpacing) > 0) →       if (num(node.stackSpacing) < 0)
it("DIO-FIGFRAME: A frame on a Figma page becomes a screen of its size that clips as the frame does, whose auto layout is flex with its gap, padding and alignment, a text its words in its font, and a child that fills the cross axis stretches", () => {
  const home = figmaToDesign(DOCUMENT, () => false).files.find(
    (file) => file.file === "home.html",
  )!;
  expect(home.text).toContain("<title>Home</title>");
  expect(home.text).toContain('content="width=1440, height=900"');
  expect(home.text).toContain(
    '<body class="bg-[#ffffff] overflow-hidden flex flex-col gap-[24px] py-[16px] px-[32px] items-center" data-brought>',
  );
  expect(home.text).toContain(
    '<p class="shrink-0 font-[family-name:Inter] text-[40px] font-[700] leading-[normal] text-brand-ink" data-name="Title">Hello &amp; welcome</p>',
  );
  expect(home.text).toContain('class="self-stretch h-[200px] rounded-[12px] object-cover"');
});

// witness: packages/shared/src/design/io/figma.ts | return typeof words === "string" ? ` ${prop}="${escapeAttribute(words)}"` : ""; → return "";
it("DIO-FIGPARTS: A Figma component becomes a part whose text props are its props, an instance names it with its own values, colour variables are the theme with each further mode a theme of its own, and a picture is kept by its hash", () => {
  const design = figmaToDesign(DOCUMENT, () => false);
  const files = Object.fromEntries(design.files.map((file) => [file.file, file.text]));
  expect(files["parts/button.html"]).toMatch(/^<template label="Go">\n/u);
  expect(files["parts/button.html"]).toContain(">{label}</p>");
  expect(files["home.html"]).toContain(
    '<x-button class="w-[120px] h-[40px] shrink-0" label="Buy now"></x-button>',
  );
  expect(files["home.html"]).toContain('<img src="figma-picture:' + "ab".repeat(20) + '"');
  expect(files["theme.css"]).toContain("@theme {\n  --color-brand-ink: #000000;\n}");
  expect(files["theme.css"]).toContain('[data-theme="dark"] {\n  --color-brand-ink: #ffffff;\n}');
  expect([...design.pictures.keys()]).toEqual(["ab".repeat(20)]);
  // A widget is no layer it can carry: it stands as an empty box on its page's screen, counted.
  expect(design.missing).toBe(1);
  expect(design.files.some((file) => file.text.includes('data-missing="figma"'))).toBe(true);
});

// witness: packages/shared/src/design/io/kiwi.ts | bits = (bits << 23) | (bits >>> 9); → bits = (bits << 9) | (bits >>> 23);
it("DIO-KIWI: Kiwi data is read by the schema it carries: a message's fields by their tags in any order, strings, variable-length numbers, kiwi's floats, arrays and enums", () => {
  const schema = readKiwiSchema(
    new Uint8Array([
      2,
      ...[...new TextEncoder().encode("Kind"), 0],
      0,
      2,
      ...[...new TextEncoder().encode("A"), 0],
      0,
      0,
      1,
      ...[...new TextEncoder().encode("B"), 0],
      0,
      0,
      2,
      ...[...new TextEncoder().encode("Message"), 0],
      2,
      3,
      ...[...new TextEncoder().encode("name"), 0],
      11,
      0,
      1,
      ...[...new TextEncoder().encode("size"), 0],
      9,
      0,
      2,
      ...[...new TextEncoder().encode("kinds"), 0],
      0,
      1,
      3,
    ]),
  );
  const message = readKiwiMessage(
    schema,
    "Message",
    new Uint8Array([2, 0x7f, 0, 0, 0x80, 3, 2, 2, 1, 1, ...new TextEncoder().encode("Hi"), 0, 0]),
  );
  expect(message).toEqual({ size: 1.5, kinds: ["B", "A"], name: "Hi" });
});

/** A page with a button whose variants differ only in their ground, an instance of one, and a text with a bold word. */
const VARIANTS: FigmaDocument = {
  blobs: [],
  pictures: new Map(),
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    {
      guid: guid(2),
      parentIndex: under(1, "!"),
      type: "FRAME",
      isStateGroup: true,
      name: "Button",
      size: { x: 200, y: 40 },
    },
    {
      guid: guid(3),
      parentIndex: under(2, "!"),
      type: "SYMBOL",
      name: "State=Default",
      size: { x: 96, y: 40 },
      cornerRadius: 8,
      fillPaints: solid({ r: 0, g: 0, b: 0, a: 1 }),
    },
    {
      guid: guid(4),
      parentIndex: under(2, '"'),
      type: "SYMBOL",
      name: "State=Hover",
      size: { x: 96, y: 40 },
      cornerRadius: 8,
      fillPaints: solid({ r: 1, g: 0, b: 0, a: 1 }),
    },
    {
      guid: guid(10),
      parentIndex: under(1, "#"),
      type: "FRAME",
      name: "Home",
      size: { x: 800, y: 600 },
      stackMode: "VERTICAL",
      stackPrimarySizing: "FIXED",
    },
    {
      guid: guid(11),
      parentIndex: under(10, "!"),
      type: "INSTANCE",
      name: "Button",
      size: { x: 96, y: 40 },
      symbolData: { symbolID: guid(4) },
    },
    {
      guid: guid(12),
      parentIndex: under(10, '"'),
      type: "TEXT",
      name: "Lead",
      size: { x: 300, y: 20 },
      fontSize: 16,
      fontName: { family: "Inter", style: "Regular" },
      textAutoResize: "WIDTH_AND_HEIGHT",
      textData: {
        characters: "Grown slowly here",
        characterStyleIDs: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1],
        styleOverrideTable: [{ styleID: 1, fontName: { family: "Inter", style: "Bold" } }],
      },
    },
  ],
};

// witness: packages/shared/src/design/io/figma.ts | root ? `${onRoot(pairsOf[index]!)}${name}` : `${inRoot(pairsOf[index]!)}${name}`, → name,
it("DIO-FIGVARIANTS: A Figma component's variants that differ only in their looks are one part with a choice per property, each look written for its own choice, and an instance of a variant names the part with that choice; a set is no screen", () => {
  const files = Object.fromEntries(
    figmaToDesign(VARIANTS, () => false).files.map((file) => [file.file, file.text]),
  );
  expect(Object.keys(files).toSorted()).toEqual(["home.html", "parts/button.html", "theme.css"]);
  expect(files["parts/button.html"]).toBe(
    '<template state="default | hover">\n  <div class="w-[96px] h-[40px] rounded-[8px] overflow-hidden data-[state=default]:bg-[#000000] data-[state=hover]:bg-[#ff0000]" data-brought="" data-state="{state}"></div>\n</template>\n',
  );
  expect(files["home.html"]).toContain(
    '<x-button class="w-[96px] h-[40px] shrink-0" state="hover"></x-button>',
  );
});

// witness: packages/shared/src/design/io/figma.ts | if (at === characters.length || (ids[at] ?? 0) !== (ids[start] ?? 0)) { → if (at === characters.length) {
it("DIO-FIGRUNS: A Figma text whose words carry styles of their own keeps them, each run a span with what it changes, the rest in the text's own style", () => {
  const home = figmaToDesign(VARIANTS, () => false).files.find(
    (file) => file.file === "home.html",
  )!;
  expect(home.text).toContain('>Grown <span class="font-[700]">slowly</span> here</p>');
});

// witness: packages/shared/src/design/io/figma.ts | ? child.width < SCREEN_LEAST.width || child.height < SCREEN_LEAST.height → ? false
it("DIO-FIGSECTION: A section of Figma's canvas is one page where it is a board (something loose stands in it, or a frame in it is too small to be a screen), and a group of pages only where every frame in it is a screen; breaks: a board of a heading, its frame and a tip comes as three pages and a page of tips", () => {
  const screen = { type: "FRAME", width: 1440, height: 900 };
  const phone = { type: "FRAME", width: 390, height: 844 };
  const cases: ReadonlyArray<readonly [string, ReadonlyArray<typeof screen>, boolean]> = [
    // what, what stands in it, a board
    ["screens alone", [screen, phone], false],
    ["a heading frame beside a screen", [{ type: "FRAME", width: 900, height: 120 }, screen], true],
    ["a narrow frame", [{ type: "FRAME", width: 280, height: 600 }], true],
    ["an instance beside a screen", [screen, { type: "INSTANCE", width: 300, height: 80 }], true],
    ["a text", [{ type: "TEXT", width: 400, height: 40 }], true],
    [
      "components only",
      [
        { type: "SYMBOL", width: 200, height: 40 },
        { type: "COMPONENT_SET", width: 400, height: 120 },
      ],
      false,
    ],
    ["a section in it", [{ type: "SECTION", width: 2000, height: 1200 }, screen], false],
  ];
  for (const [what, children, board] of cases) {
    expect([what, sectionIsBoard(children)]).toEqual([what, board]);
  }
});

// witness: packages/shared/src/design/io/figma.ts | (count.get(name) ?? 0) > 1 && section !== null → false
it("DIO-FIGTITLES: Screens of one name on a page are told apart by the section they stand in, Hello › Heading; a name of its own stands alone; breaks: six pages called Heading", () => {
  expect(
    screenTitles([
      { name: "Heading", section: "Hello" },
      { name: "Hero", section: "Hello" },
      { name: "Heading", section: "Slots" },
      { name: "Home", section: null },
      { name: "Cart", section: null },
      { name: "Cart", section: null },
    ]),
  ).toEqual(["Hello › Heading", "Hero", "Slots › Heading", "Home", "Cart", "Cart"]);
});
