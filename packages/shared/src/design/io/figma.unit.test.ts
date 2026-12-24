import { expect, it } from "vite-plus/test";

import { figmaToDesign, screenTitles, sectionIsBoard, type FigmaDocument } from "./figma.ts";
import { readKiwiMessage, readKiwiSchema, type KiwiValue } from "./kiwi.ts";
import { readTextStyles } from "../textStyles.ts";

const guid = (localID: number) => ({ sessionID: 1, localID });
const under = (parent: number, position: string) => ({ guid: guid(parent), position });
const white = { r: 1, g: 1, b: 1, a: 1 };
const solid = (color: { r: number; g: number; b: number; a: number }, extra = {}) => [
  { type: "SOLID", color, opacity: 1, visible: true, ...extra },
];

/** A press of a prototype: what starts it and what it does. */
type Fields = { readonly [field: string]: KiwiValue };
const act = (interactionType: string, action: Fields, event: Fields = {}): Fields => ({
  event: { interactionType, ...event },
  actions: [action],
});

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

// witness: packages/shared/src/design/io/figma.ts |       } else if (num(node.stackSpacing) > 0) css.push(["gap", spacing]); →       } else if (num(node.stackSpacing) < 0) css.push(["gap", spacing]);
it("DIO-FIGFRAME: A frame on a Figma page becomes a screen of its size that clips as the frame does, whose auto layout is flex with its gap, padding and alignment, a text its words in its font, and a child that fills the cross axis stretches", () => {
  const home = figmaToDesign(DOCUMENT, () => false).files.find(
    (file) => file.file === "home.html",
  )!;
  expect(home.text).toContain("<title>Home</title>");
  expect(home.text).toContain('content="width=1440, height=900"');
  expect(home.text).toContain(
    '<body class="min-h-screen bg-[#ffffff] overflow-hidden flex flex-col gap-[24px] py-[16px] px-[32px] items-center" data-brought>',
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

// witness: packages/shared/src/design/io/figma.ts | classes[to]!.filter((name) => !classes[from]!.includes(name)).map((name) => → classes[from]!.filter((name) => !classes[to]!.includes(name)).map((name) =>
it("DIO-FIGHOVERLOOK: A Figma variant that changes to another of its set while hovered is that one's look on hover, the change back as the pointer leaves being the look's own; breaks: a button that stays black under the pointer", () => {
  const hovering: FigmaDocument = {
    ...VARIANTS,
    nodes: VARIANTS.nodes.map((node) =>
      node.name === "State=Default"
        ? {
            ...node,
            prototypeInteractions: [
              act("ON_HOVER", {
                connectionType: "INTERNAL_NODE",
                navigationType: "SWAP_STATE",
                transitionNodeID: guid(4),
              }),
            ],
          }
        : node.name === "State=Hover"
          ? {
              ...node,
              prototypeInteractions: [
                act("MOUSE_LEAVE", {
                  connectionType: "INTERNAL_NODE",
                  navigationType: "SWAP_STATE",
                  transitionNodeID: guid(3),
                }),
              ],
            }
          : node,
    ),
  };
  const design = figmaToDesign(hovering, () => false);
  const part = design.files.find((file) => file.file === "parts/button.html")!.text;
  expect(part).toContain("data-[state=default]:hover:bg-[#ff0000]");
  expect(part).not.toContain("data-[state=hover]:hover:");
  expect(design.skipped.size).toBe(0);
});

// witness: packages/shared/src/design/io/figma.ts | if (at === to || (ids[at] ?? 0) !== (ids[start] ?? 0)) { → if (at === to) {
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

const COVER = "c0".repeat(20);
const OTHER = "d1".repeat(20);
const picture = (hash: string) => [
  { type: "IMAGE", visible: true, image: { hash }, imageScaleMode: "FILL" },
];
const slotted = (holder: number) => ({
  value: { slotContentIdValue: { guid: guid(holder) } },
});

/**
 * A player whose artwork is a slot holding a cover picture, and whose ground a use may change;
 * three uses: one bringing its own words into the slot, one changing the cover's picture, one
 * changing the ground to a picture.
 */
const USES: FigmaDocument = {
  blobs: [],
  pictures: new Map([
    [COVER, new Uint8Array([1])],
    [OTHER, new Uint8Array([2])],
  ]),
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    {
      guid: guid(2),
      parentIndex: under(0, '"'),
      type: "CANVAS",
      name: "Internal",
      internalOnly: true,
    },
    {
      guid: guid(10),
      parentIndex: under(1, "!"),
      type: "SYMBOL",
      name: "Player",
      size: { x: 200, y: 260 },
      stackMode: "VERTICAL",
      componentPropDefs: [{ id: guid(90), name: "Artwork", type: "SLOT" }],
    },
    {
      guid: guid(11),
      parentIndex: under(10, "!"),
      type: "FRAME",
      name: "Artwork",
      size: { x: 200, y: 200 },
      stackMode: "VERTICAL",
      parameterConsumptionMap: {
        entries: [
          {
            variableField: "SLOT_CONTENT_ID",
            variableData: { value: { propRefValue: { defId: guid(90) } } },
          },
        ],
      },
    },
    {
      guid: guid(12),
      parentIndex: under(11, "!"),
      type: "RECTANGLE",
      name: "Cover",
      size: { x: 200, y: 200 },
      fillPaints: picture(COVER),
    },
    {
      guid: guid(13),
      parentIndex: under(10, '"'),
      type: "FRAME",
      name: "Ground",
      size: { x: 200, y: 60 },
      fillPaints: solid(white),
    },
    {
      guid: guid(20),
      parentIndex: under(1, '"'),
      type: "FRAME",
      name: "Shelf",
      size: { x: 800, y: 600 },
      stackMode: "HORIZONTAL",
    },
    {
      guid: guid(21),
      parentIndex: under(20, "!"),
      type: "INSTANCE",
      name: "Player",
      size: { x: 200, y: 260 },
      symbolData: { symbolID: guid(10) },
      componentPropAssignments: [{ defID: guid(90), varValue: slotted(30) }],
    },
    {
      guid: guid(22),
      parentIndex: under(20, '"'),
      type: "INSTANCE",
      name: "Player",
      size: { x: 200, y: 260 },
      symbolData: {
        symbolID: guid(10),
        symbolOverrides: [{ guidPath: { guids: [guid(12)] }, fillPaints: picture(OTHER) }],
      },
    },
    {
      guid: guid(23),
      parentIndex: under(20, "#"),
      type: "INSTANCE",
      name: "Player",
      size: { x: 200, y: 260 },
      symbolData: {
        symbolID: guid(10),
        symbolOverrides: [{ guidPath: { guids: [guid(13)] }, fillPaints: picture(OTHER) }],
      },
    },
    {
      guid: guid(30),
      parentIndex: under(2, "!"),
      type: "FRAME",
      name: "Artwork",
      isSlotContent: true,
      size: { x: 200, y: 200 },
      stackMode: "VERTICAL",
    },
    {
      guid: guid(31),
      parentIndex: under(30, "!"),
      type: "TEXT",
      name: "Label",
      size: { x: 100, y: 20 },
      textAutoResize: "WIDTH_AND_HEIGHT",
      textData: { characters: "LO FI" },
    },
  ],
};

// witness: packages/shared/src/design/io/figma.ts | definition.type === "SLOT" → definition.type === "SLOTS"
it("DIO-FIGSLOT: A Figma component's slot is a slot of its part holding what the component draws there, and a use that brings its own layers into it carries them into that slot; breaks: three players all showing the first one's cover", () => {
  const files = Object.fromEntries(
    figmaToDesign(USES, () => false).files.map((file) => [file.file, file.text]),
  );
  const part = files["parts/player.html"]!;
  expect(part).toMatch(/<slot name="artwork">\s*<img src="figma-picture:c0/u);
  const [first] = files["shelf.html"]!.split("</x-player>");
  expect(first).toMatch(/<p slot="artwork"[^>]*>LO FI<\/p>/u);
  expect(first).not.toContain(COVER);
});

// witness: packages/shared/src/design/io/figma.ts | if (drawnAsPicture(node)) attributes.push → if (!drawnAsPicture(node)) attributes.push
it("DIO-FIGPICTURE: A use that gives a layer of its component another picture changes that layer only for itself: the picture's address on a layer the part draws as a picture, the layer's ground where the part draws a box", () => {
  const shelf = figmaToDesign(USES, () => false).files.find((file) => file.file === "shelf.html")!;
  const [, second, third] = shelf.text.split("</x-player>");
  expect(second).toMatch(new RegExp(`<x-set name="Cover" src="figma-picture:${OTHER}"`, "u"));
  const ground = /<x-set name="Ground"[^>]*>/u.exec(third ?? "")?.[0] ?? "";
  expect(ground).toContain(`figma-picture:${OTHER}`);
  expect(ground).not.toContain("src=");
});

/** Light and dark colours; a screen wearing light, a card in it wearing dark, a note in that wearing light. */
const MODES: FigmaDocument = {
  blobs: [],
  pictures: new Map(),
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    {
      guid: guid(2),
      parentIndex: under(1, "!"),
      type: "VARIABLE_SET",
      name: "Colours",
      variableSetModes: [
        { id: guid(3), name: "Light" },
        { id: guid(4), name: "Dark" },
      ],
    },
    {
      guid: guid(5),
      parentIndex: under(1, '"'),
      type: "VARIABLE",
      name: "Ink",
      variableSetID: { guid: guid(2) },
      variableResolvedType: "COLOR",
      variableDataValues: {
        entries: [
          { modeID: guid(3), variableData: { value: { colorValue: { r: 0, g: 0, b: 0, a: 1 } } } },
          { modeID: guid(4), variableData: { value: { colorValue: white } } },
        ],
      },
    },
    ...(
      [
        [10, 1, "Home", 3],
        [11, 10, "Card", 4],
        [12, 11, "Note", 3],
      ] as const
    ).map(([id, parent, name, mode]) => ({
      guid: guid(id),
      parentIndex: under(parent, "#"),
      type: "FRAME",
      name,
      size: { x: 800, y: 600 },
      variableModeBySetMap: {
        entries: [{ variableSetID: { guid: guid(2) }, variableModeID: guid(mode) }],
      },
    })),
  ],
};

// witness: packages/shared/src/design/io/figma.ts | if (mode !== "") return ` data-${collection.axis}="${escapeAttribute(mode)}"`; → if (mode === "") return ` data-${collection.axis}="${escapeAttribute(mode)}"`;
it("DIO-FIGMODE: A Figma frame that wears a mode of its own wears the theme of that name, and a frame wearing the first mode inside another has that mode as a theme too, while a screen wearing the first mode stays free to turn light or dark; breaks: a light card drawn dark beside its dark twin", () => {
  const design = figmaToDesign(MODES, () => false);
  const home = design.files.find((file) => file.file === "home.html")!.text;
  expect(/<body[^>]*>/u.exec(home)?.[0]).not.toContain("data-theme");
  expect(/<div[^>]*data-name="Card"[^>]*>/u.exec(home)?.[0]).toContain('data-theme="dark"');
  expect(/<div[^>]*data-name="Note"[^>]*>/u.exec(home)?.[0]).toContain('data-theme="light"');
  const theme = design.files.find((file) => file.file === "theme.css")!.text;
  expect(theme).toMatch(/\[data-theme="light"\] \{\n {2}--color-ink: /u);
});

/** A text whose paragraphs are a heading, a list with a nested item, a line, then numbered steps. */
const LIST: FigmaDocument = {
  blobs: [],
  pictures: new Map(),
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    {
      guid: guid(10),
      parentIndex: under(1, "!"),
      type: "FRAME",
      name: "Recipe",
      size: { x: 800, y: 600 },
    },
    {
      guid: guid(11),
      parentIndex: under(10, "!"),
      type: "TEXT",
      name: "Steps",
      size: { x: 400, y: 200 },
      textData: {
        characters: "Buy\nApples\nGreen\nPears\nThen\nWash\nCut",
        lines: [
          { lineType: "PLAIN" },
          { lineType: "UNORDERED_LIST", indentationLevel: 1, isFirstLineOfList: true },
          { lineType: "UNORDERED_LIST", indentationLevel: 2, isFirstLineOfList: true },
          { lineType: "UNORDERED_LIST", indentationLevel: 1 },
          { lineType: "PLAIN" },
          { lineType: "ORDERED_LIST", indentationLevel: 1, isFirstLineOfList: true },
          { lineType: "ORDERED_LIST", indentationLevel: 1 },
        ],
      },
    },
  ],
};

// witness: packages/shared/src/design/io/figma.ts | while (open.length > level) close(); → while (open.length > level + 1) close();
it("DIO-FIGLIST: A Figma text's list paragraphs are real lists, bulleted or numbered as the file says, a deeper item a list inside the item before it, and a plain paragraph between them stands outside any list; breaks: a list that loses its bullets", () => {
  const recipe = figmaToDesign(LIST, () => false).files.find(
    (file) => file.file === "recipe.html",
  )!;
  const words = /data-name="Steps">(.*)<\/div>/u
    .exec(recipe.text)?.[1]
    ?.replace(/ class="[^"]*"/gu, "");
  expect(words).toBe(
    "<p>Buy</p><ul><li>Apples<ul><li>Green</li></ul></li><li>Pears</li></ul><p>Then</p><ol><li>Wash</li><li>Cut</li></ol>",
  );
});

// witness: packages/shared/src/design/io/figma.ts | num(size.y, 900) < deviceHeight(num(size.x, 1440)); → num(size.y, 900) > deviceHeight(num(size.x, 1440));
it("DIO-FIGHUG: A Figma frame that hugs what it holds and is shorter than a page of its width names its height, so its page ends where the frame ends; a taller one grows with what it holds; breaks: a card whose page stands white below it", () => {
  const hugging = (id: number, name: string, width: number, height: number) => ({
    guid: guid(id),
    parentIndex: under(1, String.fromCharCode(33 + id)),
    type: "FRAME",
    name,
    size: { x: width, y: height },
    stackMode: "VERTICAL",
    stackPrimarySizing: "RESIZE_TO_FIT_WITH_IMPLICIT_SIZE",
  });
  const files = figmaToDesign(
    {
      blobs: [],
      pictures: new Map(),
      nodes: [
        { guid: guid(0), type: "DOCUMENT" },
        { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
        hugging(10, "Card", 720, 707),
        hugging(11, "Long", 390, 2400),
      ],
    },
    () => false,
  ).files;
  const viewport = (file: string) =>
    /content="([^"]*)"/u.exec(files.find((each) => each.file === file)!.text)?.[1];
  expect(viewport("card.html")).toBe("width=720, height=707");
  expect(viewport("long.html")).toBe("width=390");
});

// witness: packages/shared/src/design/io/figma.ts | else if (pageTall) css.push(["min-height", "100vh"]); → else if (pageTall) css.push(["min-height", "0"]);
it("DIO-FIGTALL: A Figma screen of its own height stands as tall as its page, so what it centres stands in its middle and its picture ground reaches its foot; one that grows with what it holds is as tall as that; breaks: a splash whose name stands at its top", () => {
  const files = figmaToDesign(
    {
      blobs: [],
      pictures: new Map(),
      nodes: [
        { guid: guid(0), type: "DOCUMENT" },
        { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
        {
          guid: guid(10),
          parentIndex: under(1, "!"),
          type: "FRAME",
          name: "Splash",
          size: { x: 390, y: 844 },
          stackMode: "VERTICAL",
          stackPrimarySizing: "FIXED",
          stackPrimaryAlignItems: "CENTER",
        },
        {
          guid: guid(11),
          parentIndex: under(1, '"'),
          type: "FRAME",
          name: "Long",
          size: { x: 390, y: 2400 },
          stackMode: "VERTICAL",
          stackPrimarySizing: "RESIZE_TO_FIT_WITH_IMPLICIT_SIZE",
        },
      ],
    },
    () => false,
  ).files;
  const body = (file: string) =>
    /<body class="([^"]*)"/u.exec(files.find((each) => each.file === file)!.text)?.[1] ?? "";
  expect(body("splash.html")).toContain("min-h-screen");
  expect(body("splash.html")).toContain("justify-center");
  expect(body("long.html")).not.toContain("min-h-");
});

// witness: packages/shared/src/design/io/figma.ts | if (lineHeight.units === "RAW" && amount > 0) return String(Math.round(amount * 100) / 100); → if (lineHeight.units === "RAW" && amount > 0) return "normal";
it("DIO-FIGLEADING: A Figma line height is the font's own where the file says auto (100 percent), a multiple where it says a percent a person set (a raw number), and pixels as pixels; breaks: every auto line squeezed to the font size", () => {
  const style = (id: number, name: string, lineHeight: { value: number; units: string }) => ({
    guid: guid(id),
    parentIndex: under(2, String.fromCharCode(33 + id)),
    type: "TEXT",
    styleType: "TEXT",
    name,
    fontSize: 16,
    lineHeight,
  });
  const theme = figmaToDesign(
    {
      blobs: [],
      pictures: new Map(),
      nodes: [
        { guid: guid(0), type: "DOCUMENT" },
        {
          guid: guid(2),
          parentIndex: under(0, "!"),
          type: "CANVAS",
          name: "Styles",
          internalOnly: true,
        },
        style(10, "Auto", { value: 100, units: "PERCENT" }),
        style(11, "Loose", { value: 1.5, units: "RAW" }),
        style(12, "Fixed", { value: 24, units: "PIXELS" }),
      ],
    },
    () => false,
  ).files.find((file) => file.file === "theme.css")!.text;
  expect(
    Object.fromEntries(
      readTextStyles(theme).map((each) => [each.name, each.values["line-height"]]),
    ),
  ).toEqual({ auto: "normal", loose: "1.5", fixed: "24px" });
});

/** A home whose presses go to the cart sliding in, back, open a sheet from below, link out, and one on hover. */
const PRESSES: FigmaDocument = {
  blobs: [],
  pictures: new Map(),
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    ...(
      [
        [10, "Home"],
        [20, "Cart"],
        [30, "Sheet"],
      ] as const
    ).map(([id, name]) => ({
      guid: guid(id),
      parentIndex: under(1, String.fromCharCode(33 + id)),
      type: "FRAME",
      name,
      size: { x: 390, y: 844 },
      ...(name === "Sheet" ? { overlayPositionType: "BOTTOM_CENTER" } : {}),
    })),
    ...(
      [
        [
          11,
          "Buy",
          {
            connectionType: "INTERNAL_NODE",
            navigationType: "NAVIGATE",
            transitionNodeID: guid(20),
            transitionType: "SLIDE_FROM_RIGHT",
          },
          "ON_CLICK",
        ],
        [12, "Back", { connectionType: "BACK" }, "ON_CLICK"],
        [
          13,
          "More",
          {
            connectionType: "INTERNAL_NODE",
            navigationType: "OVERLAY",
            transitionNodeID: guid(30),
          },
          "ON_CLICK",
        ],
        [
          14,
          "Help",
          { connectionType: "URL", connectionURL: "https://example.com/help" },
          "ON_CLICK",
        ],
        [
          15,
          "Peek",
          {
            connectionType: "INTERNAL_NODE",
            navigationType: "NAVIGATE",
            transitionNodeID: guid(20),
          },
          "ON_HOVER",
        ],
      ] as const
    ).map(([id, name, action, interactionType]) => ({
      guid: guid(id),
      parentIndex: under(10, String.fromCharCode(33 + id)),
      type: "FRAME",
      name,
      size: { x: 100, y: 40 },
      transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: id * 50 },
      prototypeInteractions: [{ event: { interactionType }, actions: [action] }],
    })),
  ],
};

// witness: packages/shared/src/design/io/figma.ts |         if (file) return `${start} data-${kind}="${file}"${rest}`; →         if (!file) return `${start} data-${kind}="${file}"${rest}`;
it("DIO-FIGPRESS: A Figma prototype's clicks play: going to a frame goes to its screen with its motion, back goes back, an overlay opens that screen where the file places it, a link out is a link, and a press on hover goes on hover; breaks: presses that lead nowhere in Play", () => {
  const design = figmaToDesign(PRESSES, () => false);
  const home = design.files.find((file) => file.file === "home.html")!.text;
  const tag = (name: string) =>
    new RegExp(`<div[^>]*data-name="${name}"[^>]*>`, "u").exec(home)?.[0] ?? "";
  expect(tag("Buy")).toContain('data-go="cart.html" data-motion="slide"');
  expect(tag("Back")).toContain('data-go="back"');
  expect(tag("More")).toContain('data-open="sheet.html" data-place="bottom"');
  expect(home).toMatch(/<a href="https:\/\/example\.com\/help"[^>]*>\s*<div[^>]*data-name="Help"/u);
  expect(tag("Peek")).toContain('data-on="hover" data-go="cart.html"');
  expect(design.skipped.size).toBe(0);
});

const STARTS: FigmaDocument = {
  blobs: [],
  pictures: new Map(),
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    {
      guid: guid(10),
      parentIndex: under(1, "!"),
      type: "FRAME",
      name: "Splash",
      size: { x: 390, y: 844 },
      prototypeInteractions: [
        act(
          "AFTER_TIMEOUT",
          {
            connectionType: "INTERNAL_NODE",
            navigationType: "NAVIGATE",
            transitionNodeID: guid(20),
          },
          { transitionTimeout: 1.5 },
        ),
      ],
    },
    {
      guid: guid(20),
      parentIndex: under(1, '"'),
      type: "FRAME",
      name: "Home",
      size: { x: 390, y: 844 },
      prototypeInteractions: [
        act(
          "ON_KEY_DOWN",
          { connectionType: "BACK" },
          { keyTrigger: { keyCodes: [37], triggerDevice: "KEYBOARD" } },
        ),
      ],
    },
    {
      guid: guid(30),
      parentIndex: under(1, "#"),
      type: "FRAME",
      name: "Menu",
      size: { x: 200, y: 200 },
    },
    ...(
      [
        [21, "Menu", "MOUSE_ENTER", "OVERLAY"],
        [22, "Tip", "ON_HOVER", "OVERLAY"],
        [23, "Swipe", "DRAG", "NAVIGATE"],
        [24, "Save", "ON_KEY_DOWN", "NAVIGATE"],
      ] as const
    ).map(([id, name, kind, navigationType]) => ({
      guid: guid(id),
      parentIndex: under(20, String.fromCharCode(33 + id)),
      type: "FRAME",
      name,
      size: { x: 100, y: 40 },
      transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: id * 50 },
      prototypeInteractions: [
        act(
          kind,
          {
            connectionType: "INTERNAL_NODE",
            navigationType,
            transitionNodeID: guid(navigationType === "OVERLAY" ? 30 : 10),
          },
          // ⌘S: a key held with ⌘ is the browser's.
          kind === "ON_KEY_DOWN" ? { keyTrigger: { keyCodes: [91, 83] } } : {},
        ),
      ],
    })),
  ],
};

// witness: packages/shared/src/design/io/figma.ts | return { kind: "delay", ms: Math.round(num(event.transitionTimeout, 0.8) * 1000) }; → return { kind: "delay", ms: Math.round(num(event.transitionTimeout, 0.8)) };
it("DIO-FIGSTART: What starts a Figma prototype's press comes with it: a frame's delay and key are its page's, entering a layer opens what stays open while hovering it opens what closes as the pointer leaves, a drag plays as a press, said as drawn near, and a key held with ⌘ is said as not come; breaks: a splash that never goes on", () => {
  const design = figmaToDesign(STARTS, () => false);
  const text = (file: string) => design.files.find((each) => each.file === file)!.text;
  expect(/<body[^>]*>/u.exec(text("splash.html"))?.[0]).toContain(
    'data-on="after 1500ms" data-go="home.html"',
  );
  const home = text("home.html");
  expect(/<body[^>]*>/u.exec(home)?.[0]).toContain('data-on="key ArrowLeft" data-go="back"');
  const tag = (name: string) =>
    new RegExp(`<div[^>]*data-name="${name}"[^>]*>`, "u").exec(home)?.[0] ?? "";
  expect(tag("Menu")).toMatch(/data-on="hover" data-open="menu\.html".* data-keep/u);
  expect(tag("Tip")).toContain('data-on="hover" data-open="menu.html"');
  expect(tag("Tip")).not.toContain("data-keep");
  expect(tag("Swipe")).toContain('data-go="splash.html"');
  expect(tag("Swipe")).not.toContain("data-on");
  expect(tag("Save")).not.toContain("data-go");
  expect([...design.skipped.values()].map((each) => each.count)).toEqual([1]);
  expect([...design.near.keys()]).toEqual(["drag played as a press"]);
});

/** A geometry blob: a square path from (0, 0) of `size`, as Figma's commands write it. */
const square = (size: number) => {
  const view = new DataView(new ArrayBuffer(4 * 9 + 1));
  const points = [
    [1, 0, 0],
    [2, size, 0],
    [2, size, size],
    [2, 0, size],
  ] as const;
  let at = 0;
  for (const [command, x, y] of points) {
    view.setUint8(at, command);
    view.setFloat32(at + 1, x, true);
    view.setFloat32(at + 5, y, true);
    at += 9;
  }
  view.setUint8(at, 0);
  return new Uint8Array(view.buffer);
};

/** An avatar: a round mask under a picture and a badge, and a ring cut from a disc by a smaller one. */
const SHAPES: FigmaDocument = {
  blobs: [square(40), square(40), square(20)],
  pictures: new Map([[COVER, new Uint8Array([1])]]),
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    {
      guid: guid(10),
      parentIndex: under(1, "!"),
      type: "FRAME",
      name: "Profile",
      size: { x: 400, y: 400 },
    },
    ...(
      [
        [11, "ELLIPSE", "Round", { mask: true, fillPaints: solid(white) }],
        [12, "RECTANGLE", "Face", { fillPaints: picture(COVER) }],
        [13, "RECTANGLE", "Badge", { fillPaints: solid(white) }],
      ] as const
    ).map(([id, type, name, extra]) => ({
      guid: guid(id),
      parentIndex: under(10, String.fromCharCode(33 + id)),
      type,
      name,
      size: { x: 80, y: 80 },
      transform: { m00: 1, m01: 0, m02: 20, m10: 0, m11: 1, m12: 30 },
      ...extra,
    })),
    {
      guid: guid(20),
      parentIndex: under(10, "~"),
      type: "BOOLEAN_OPERATION",
      booleanOperation: "SUBTRACT",
      name: "Ring",
      size: { x: 40, y: 40 },
      transform: { m00: 1, m01: 0, m02: 200, m10: 0, m11: 1, m12: 200 },
      fillPaints: solid(white),
      fillGeometry: [{ commandsBlob: 0, windingRule: "EVENODD" }],
    },
    ...(
      [
        [21, "Disc", 1, 0],
        [22, "Hole", 2, 10],
      ] as const
    ).map(([id, name, blob, offset]) => ({
      guid: guid(id),
      parentIndex: under(20, String.fromCharCode(33 + id)),
      type: "ELLIPSE",
      name,
      size: { x: 40, y: 40 },
      transform: { m00: 1, m01: 0, m02: offset, m10: 0, m11: 1, m12: offset },
      fillGeometry: [{ commandsBlob: blob }],
    })),
  ],
};

// witness: packages/shared/src/design/io/figma.ts |       at = until === -1 ? children.length : until - 1; →       at = at + 0;
it("DIO-FIGMASK: A Figma mask is not drawn: the layers above it stand in a box of its place and shape that cuts them, placed from its corner; breaks: an avatar's square photo drawn over its round mask", () => {
  const profile = figmaToDesign(SHAPES, () => false).files.find(
    (file) => file.file === "profile.html",
  )!.text;
  const cut = /<div[^>]*data-name="Round"[^>]*>([\s\S]*?)<\/div>/u.exec(profile)?.[1] ?? "";
  expect(cut).toContain('data-name="Face"');
  expect(cut).toContain('data-name="Badge"');
  expect(profile.match(/data-name="Face"/gu)).toHaveLength(1);
});

// witness: packages/shared/src/design/io/figma.ts |   SUBTRACT: "subtract", →   SUBTRACT: "unite",
it("DIO-FIGJOIN: A Figma boolean of shapes is a joined shape of the same kind: Figma's outline drawn, each of its shapes kept unseen as a part; breaks: a ring that becomes a flat drawing no one can change", () => {
  const profile = figmaToDesign(SHAPES, () => false).files.find(
    (file) => file.file === "profile.html",
  )!.text;
  const ring = /<svg[^>]*data-name="Ring"[^>]*>[\s\S]*?<\/svg>/u.exec(profile)?.[0] ?? "";
  expect(ring).toContain('data-join="subtract"');
  expect(/<svg[^>]*>\s*<path ([^>]*)>/u.exec(ring)?.[1]).toContain("data-joined");
  expect(ring.match(/visibility="hidden"/gu)).toHaveLength(2);
});

// witness: packages/shared/src/design/io/figma.ts |       const kind = grid.axis === "Y" ? "rows" : "columns"; →       const kind = grid.axis === "X" ? "rows" : "columns";
it("DIO-FIGGRID: A Figma frame's shown layout grids are its grids: stripes along x columns, along y rows, a square grid by its size, centred columns by the margin that centres them; a hidden grid is none; breaks: columns read as rows", () => {
  const page = figmaToDesign(
    {
      blobs: [],
      pictures: new Map(),
      nodes: [
        { guid: guid(0), type: "DOCUMENT" },
        { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
        {
          guid: guid(10),
          parentIndex: under(1, "!"),
          type: "FRAME",
          name: "Desk",
          size: { x: 1440, y: 900 },
          layoutGrids: [
            {
              pattern: "STRIPES",
              axis: "X",
              type: "STRETCH",
              numSections: 12,
              gutterSize: 24,
              offset: 80,
            },
            {
              pattern: "STRIPES",
              axis: "Y",
              type: "CENTER",
              numSections: 2,
              gutterSize: 20,
              sectionSize: 300,
            },
            { pattern: "GRID", sectionSize: 8 },
            { pattern: "GRID", sectionSize: 4, visible: false },
          ],
        },
      ],
    },
    () => false,
  ).files.find((file) => file.file === "desk.html")!.text;
  expect(/data-grid="([^"]*)"/u.exec(page)?.[1]).toBe(
    "columns 12 gutter 24 margin 80; rows 2 gutter 20 margin 140; grid 8",
  );
});

const FILM = "f1".repeat(20);
const STILL = "e2".repeat(20);
const hashBytes = (hex: string) => Uint8Array.from(hex.match(/../gu)!.map((h) => parseInt(h, 16)));
/** One page of layers, each filled or lined as given, standing apart. */
const pageOf = (layers: ReadonlyArray<Fields>, pictures: ReadonlyMap<string, Uint8Array>) => ({
  blobs: [],
  pictures,
  nodes: [
    { guid: guid(0), type: "DOCUMENT" },
    { guid: guid(1), parentIndex: under(0, "!"), type: "CANVAS", name: "Page" },
    {
      guid: guid(10),
      parentIndex: under(1, "!"),
      type: "FRAME",
      name: "Effects",
      size: { x: 800, y: 600 },
    },
    ...layers.map((layer, index) => ({
      guid: guid(20 + index),
      parentIndex: under(10, String.fromCharCode(33 + index)),
      size: { x: 100, y: 80 },
      transform: { m00: 1, m01: 0, m02: index * 120, m10: 0, m11: 1, m12: 0 },
      ...layer,
    })),
  ],
});
const effectsPage = (layers: ReadonlyArray<Fields>, pictures = new Map<string, Uint8Array>()) => {
  const design = figmaToDesign(pageOf(layers, pictures), () => false);
  const page = design.files.find((file) => file.file === "effects.html")!.text;
  const tag = (name: string) =>
    new RegExp(`<\\w+[^>]*data-name="${name}"[^>]*>`, "u").exec(page)?.[0] ?? "";
  return { design, tag };
};

// witness: packages/shared/src/design/io/figma.ts | if (bytes && bytes.length <= DESIGN_ASSET_MAX_BYTES && paint === top) { → if (bytes && bytes.length > DESIGN_ASSET_MAX_BYTES && paint === top) {
it("DIO-FIGFILM: A Figma film fill the file holds plays by itself, looped and muted, from its first picture; one the file does not hold stands as its first picture and is said; breaks: a hero film that comes as a grey box", () => {
  const filmed = (hash: string) => ({
    type: "RECTANGLE",
    name: hash === FILM ? "Film" : "Gone",
    fillPaints: [
      {
        type: "VIDEO",
        video: { hash: hashBytes(hash) },
        image: { hash: hashBytes(STILL) },
        visible: true,
      },
    ],
  });
  const { design, tag } = effectsPage(
    [filmed(FILM), filmed("a3".repeat(20))],
    new Map([
      [FILM, new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])],
      [STILL, new Uint8Array([137, 80])],
    ]),
  );
  expect(tag("Film")).toMatch(
    new RegExp(
      `^<video src="figma-picture:${FILM}" poster="figma-picture:${STILL}" autoplay muted loop playsinline`,
      "u",
    ),
  );
  expect(tag("Gone")).toContain(`bg-[url(figma-picture:${STILL})]`);
  expect([...design.near.keys()]).toEqual(["film the file lacks shown as its first picture"]);
  expect(design.pictures.has(FILM)).toBe(true);
});

// witness: packages/shared/src/design/io/figma.ts | grain = Math.max(grain ?? 0, grainOf(effect)); → grain = null;
it("DIO-FIGGLASS: Figma's glass is the design's own glass, frosted, and its noise and grain the design's grain, each said as drawn near; breaks: a glass card that comes clear", () => {
  const { design, tag } = effectsPage([
    { type: "FRAME", name: "Pane", effects: [{ type: "GLASS", radius: 24, visible: true }] },
    {
      type: "FRAME",
      name: "Grainy",
      fillPaints: solid(white),
      effects: [{ type: "NOISE", opacity: 0.3, visible: true }],
    },
  ]);
  expect(tag("Pane")).toContain("[backdrop-filter:blur(12px)_saturate(1.8)]");
  expect(tag("Grainy")).toContain('data-grain="0.3"');
  expect([...design.near.keys()].toSorted()).toEqual([
    "glass drawn as frost",
    "noise drawn as grain",
  ]);
});

// witness: packages/shared/src/design/io/figma.ts | if (layers.length === 1 && plain(layers[0]!)) { → if (layers.length === 1) {
it("DIO-FIGGROUND: A Figma emoji fill is the emoji repeated at its size and a pattern of a picture that picture tiled at its size, a picture's exposure, contrast and vibrance its filters and its warmth said as not come; breaks: a pattern stretched into one picture", () => {
  const { design, tag } = effectsPage(
    [
      {
        type: "RECTANGLE",
        name: "Leaf",
        fillPaints: [
          {
            type: "IMAGE",
            image: { hash: hashBytes(STILL) },
            imageScaleMode: "FILL",
            visible: true,
          },
        ],
      },
      {
        type: "FRAME",
        name: "Leaves",
        fillPaints: [{ type: "EMOJI", emojiCodePoints: [0x1f33f], visible: true }],
      },
      {
        type: "FRAME",
        name: "Tiles",
        fillPaints: [{ type: "PATTERN", sourceNodeId: guid(20), visible: true }],
      },
      {
        type: "RECTANGLE",
        name: "Bright",
        fillPaints: [
          {
            type: "IMAGE",
            image: { hash: hashBytes(STILL) },
            paintFilter: { exposure: 0.5, contrast: -0.2, vibrance: 0.4, temperature: 0.3 },
            visible: true,
          },
        ],
      },
    ],
    new Map([[STILL, new Uint8Array([137, 80])]]),
  );
  expect(tag("Leaves")).toContain(
    "[background-size:32px] [background-position:0_0] [background-repeat:repeat]",
  );
  const emoji = [...design.pictures.values()].map((bytes) => new TextDecoder().decode(bytes));
  expect(emoji.some((text) => text.includes("🌿"))).toBe(true);
  expect(tag("Tiles")).toContain(`bg-[url(figma-picture:${STILL})] [background-size:100px_80px]`);
  expect(tag("Bright")).toContain("[filter:brightness(1.5)_contrast(0.8)_saturate(1.4)]");
  expect([...design.skipped.keys()]).toEqual(["picture's warmth, tint, highlights or shadows"]);
});

// witness: packages/shared/src/design/io/figma.ts | const mix = (top: number, under: number) => (top * alpha + under * a * (1 - alpha)) / out; → const mix = (top: number, _under: number) => top;
it("DIO-FIGLINES: Solid Figma lines laid on each other are the one colour they make, a gradient line is its first colour and said, and a smoothed corner, a soft mask and each named style once are said as drawn near; breaks: a half-clear red line over blue drawn plain red", () => {
  const style = { guid: guid(99) };
  const { design, tag } = effectsPage([
    {
      type: "FRAME",
      name: "Laid",
      strokeWeight: 2,
      strokeAlign: "INSIDE",
      strokePaints: [
        ...solid({ r: 0, g: 0, b: 1, a: 1 }),
        ...solid({ r: 1, g: 0, b: 0, a: 1 }, { opacity: 0.5 }),
      ],
      styleIdForFill: style,
    },
    {
      type: "FRAME",
      name: "Fading",
      strokeWeight: 2,
      cornerRadius: 12,
      cornerSmoothing: 0.6,
      styleIdForFill: style,
      strokePaints: [
        {
          type: "GRADIENT_LINEAR",
          stops: [
            { color: { r: 1, g: 1, b: 0, a: 1 }, position: 0 },
            { color: { r: 0, g: 0, b: 0, a: 1 }, position: 1 },
          ],
          visible: true,
        },
      ],
    },
  ]);
  expect(tag("Laid")).toContain("outline-[#800080]");
  expect(tag("Fading")).toContain("outline-[#ffff00]");
  expect(Object.fromEntries([...design.near].map(([one, { count }]) => [one, count]))).toEqual({
    "colour style kept as its colours": 1,
    "gradient line drawn in its first colour": 1,
    "smoothed corner drawn round": 1,
  });
});
