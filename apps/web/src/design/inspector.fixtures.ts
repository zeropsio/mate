/**
 * The design inspector's fixtures: a made-up pricing screen's elements as the canvas measures
 * them, its theme's variables, a button component and the colours and fonts it uses.
 */
import type {
  DesignPart,
  DesignToken,
  NodeId,
  ScreenEdit,
  ScreenHead,
  ScreenNode,
} from "@t3tools/shared/design/model";

import type {
  InspectedElement,
  InspectedProperty,
  InspectorSelection,
} from "~/components/zerops/designs/inspector/inspector.logic";

/** The screen's own colours, as `getComputedStyle` answers them: design content, not the app's theme. */
const INK = "rgb(15, 23, 42)";
const BRAND = "rgb(79, 70, 229)";
const PAPER = "rgb(255, 255, 255)";
const LINE = "rgb(226, 232, 240)";
const CLEAR = "rgba(0, 0, 0, 0)";
const AMBER = "rgb(245, 158, 11)";
const GLASS_LINE = "rgba(255, 255, 255, 0.2)";

export const TOKENS: ReadonlyArray<DesignToken> = [
  { name: "--tracking-display-headline-tight", kind: "length", value: "-0.02em", themes: {} },
  { name: "--spacing-section-between-long-blocks", kind: "length", value: "64px", themes: {} },
  { name: "--color-brand", kind: "color", value: "#4f46e5", themes: { dark: "#818cf8" } },
  { name: "--color-ink", kind: "color", value: "#0f172a", themes: { dark: "#f8fafc" } },
  { name: "--color-paper", kind: "color", value: "#ffffff", themes: { dark: "#0b1020" } },
  { name: "--color-muted", kind: "color", value: "#64748b", themes: {} },
  { name: "--font-display", kind: "font", value: '"Fraunces", serif', themes: {} },
  { name: "--font-sans", kind: "font", value: '"Inter", sans-serif', themes: {} },
  { name: "--radius-card", kind: "length", value: "16px", themes: {} },
  { name: "--spacing-section", kind: "length", value: "48px", themes: {} },
];
export const THEMES = ["dark"];
export const USED_COLORS = [
  "#0f172a",
  "#ffffff",
  "#4f46e5",
  "#f59e0b",
  "#e2e8f0",
  "rgb(16 185 129)",
];
export const USED_FONTS = ['"Inter", sans-serif', '"Fraunces", serif'];
export const ASSETS = ["assets/hero.png", "assets/team.jpg", "assets/logo.svg"];
export const PARTS: ReadonlyArray<DesignPart> = [
  {
    name: "button",
    file: "parts/button.html",
    props: [
      { name: "variant", choices: ["solid", "ghost", "link"], fallback: "solid" },
      { name: "size", choices: ["md", "sm"], fallback: "md" },
      { name: "label", choices: null, fallback: "Save" },
    ],
    slots: ["icon", ""],
  },
];

/** What an element answers for every property its file leaves alone. */
const ZERO = "0px";
const BASE: Readonly<Partial<Record<InspectedProperty, string>>> = {
  width: ZERO,
  height: ZERO,
  "margin-left": ZERO,
  "margin-right": ZERO,
  "padding-top": ZERO,
  "padding-right": ZERO,
  "padding-bottom": ZERO,
  "padding-left": ZERO,
  "border-top-width": ZERO,
  "border-right-width": ZERO,
  "border-bottom-width": ZERO,
  "border-left-width": ZERO,
  "border-top-left-radius": ZERO,
  "border-top-right-radius": ZERO,
  "border-bottom-right-radius": ZERO,
  "border-bottom-left-radius": ZERO,
  display: "block",
  position: "static",
  "flex-direction": "row",
  "flex-wrap": "nowrap",
  "flex-grow": "0",
  "justify-content": "normal",
  "align-items": "normal",
  "align-self": "auto",
  "justify-items": "normal",
  "row-gap": "normal",
  "column-gap": "normal",
  "grid-template-columns": "none",
  left: "auto",
  top: "auto",
  rotate: "none",
  "font-family": '"Inter", sans-serif',
  "font-weight": "400",
  "font-size": "16px",
  "line-height": "24px",
  "letter-spacing": "normal",
  "text-align": "start",
  "text-transform": "none",
  "text-decoration-line": "none",
  color: INK,
  "background-color": CLEAR,
  "background-image": "none",
  "background-size": "auto",
  "object-fit": "fill",
  "border-top-color": LINE,
  "border-top-style": "solid",
  "box-shadow": "none",
  filter: "none",
  "backdrop-filter": "none",
  opacity: "1",
  "mix-blend-mode": "normal",
};

const node = (
  id: NodeId,
  tag: string,
  options: {
    readonly parent?: NodeId;
    readonly children?: ReadonlyArray<NodeId>;
    readonly attributes?: Readonly<Record<string, string>>;
    readonly text?: string;
    readonly label?: string;
  } = {},
): ScreenNode => ({
  id,
  tag,
  parent: options.parent ?? null,
  children: options.children ?? [],
  attributes: new Map(Object.entries(options.attributes ?? {})),
  text: options.text ?? null,
  typable: false,
  label: options.label ?? options.text ?? tag,
  layer: { kind: "group", absolute: false, undrawn: false, folded: null },
  range: [0, 0],
  startTag: [0, 0],
  endTag: null,
});

const PAGE = {
  box: { x: 0, y: 0, width: 1440, height: 1200 },
  display: "block",
  flexDirection: "row",
  alignItems: "normal",
  position: "static",
  filter: "none",
};
const IN_ROW = {
  box: { x: 120, y: 160, width: 1200, height: 420 },
  display: "flex",
  flexDirection: "row",
  alignItems: "stretch",
  position: "relative",
  filter: "none",
};
const IN_COLUMN = {
  box: { x: 120, y: 160, width: 360, height: 420 },
  display: "flex",
  flexDirection: "column",
  alignItems: "normal",
  position: "static",
  filter: "none",
};

const element = (
  inspected: Omit<InspectedElement, "computed" | "declared"> & {
    readonly computed?: Partial<Record<InspectedProperty, string>>;
    readonly declared?: Readonly<Record<string, string>>;
  },
): InspectedElement => ({
  ...inspected,
  computed: { ...BASE, ...inspected.computed },
  declared: inspected.declared ?? {},
});

const card = element({
  node: node("n4", "div", {
    parent: "n3",
    children: ["n5", "n6", "n7"],
    attributes: { class: "flex flex-col gap-4 rounded-card bg-white p-6 shadow-lg" },
    label: "Plan card",
  }),
  box: { x: 120, y: 160, width: 360, height: 420 },
  parent: IN_ROW,
  computed: {
    display: "flex",
    "flex-direction": "column",
    "row-gap": "16px",
    "column-gap": "16px",
    "padding-top": "24px",
    "padding-right": "24px",
    "padding-bottom": "24px",
    "padding-left": "24px",
    "background-color": PAPER,
    "border-top-left-radius": "16px",
    "border-top-right-radius": "16px",
    "border-bottom-right-radius": "16px",
    "border-bottom-left-radius": "16px",
    "box-shadow":
      "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(15, 23, 42, 0.12) 0px 10px 15px -3px, rgba(15, 23, 42, 0.08) 0px 4px 6px -4px",
    width: "360px",
    height: "420px",
  },
  declared: {
    "background-color": "var(--color-paper)",
    "border-top-left-radius": "var(--radius-card)",
    "border-top-right-radius": "var(--radius-card)",
    "border-bottom-right-radius": "var(--radius-card)",
    "border-bottom-left-radius": "var(--radius-card)",
    width: "360px",
  },
});

const heading = element({
  node: node("n5", "h2", { parent: "n4", text: "Team plan" }),
  box: { x: 144, y: 184, width: 312, height: 36 },
  parent: IN_COLUMN,
  computed: {
    "font-family": '"Fraunces", serif',
    "font-weight": "600",
    "font-size": "28px",
    "line-height": "36px",
    "letter-spacing": "-0.4px",
    color: INK,
    width: "312px",
    height: "36px",
  },
  declared: {
    "font-family": "var(--font-display)",
    "font-size": "1.75rem",
    color: "var(--color-ink)",
  },
});

/** A headline whose every value is long: a unitless line height, variables with long names, big sizes. */
const longHeadline = element({
  node: node("n13", "h1", { parent: "n4", text: "Your first parcel, posted with care" }),
  box: { x: 144, y: 184, width: 1234.56, height: 1234.56 },
  parent: IN_COLUMN,
  computed: {
    "font-family": '"Instrument Serif Display Condensed", serif',
    "font-weight": "400",
    "font-size": "96px",
    "line-height": "94.08px",
    "letter-spacing": "-1.92px",
    "column-gap": "64px",
    "row-gap": "64px",
    display: "flex",
    color: INK,
    width: "1234.56px",
    height: "1234.56px",
  },
  declared: {
    "line-height": "0.98",
    "letter-spacing": "var(--tracking-display-headline-tight)",
    "column-gap": "var(--spacing-section-between-long-blocks)",
    "font-size": "6rem",
  },
});

const picture = element({
  node: node("n8", "img", {
    parent: "n3",
    attributes: { src: "assets/hero.png", alt: "" },
    label: "Hero picture",
  }),
  box: { x: 520, y: 160, width: 800, height: 420 },
  parent: IN_ROW,
  computed: {
    "object-fit": "cover",
    "flex-grow": "1",
    width: "800px",
    height: "420px",
    "border-top-left-radius": "24px",
    "border-top-right-radius": "24px",
    "border-bottom-right-radius": "24px",
    "border-bottom-left-radius": "24px",
  },
  declared: { "object-fit": "cover", "border-top-left-radius": "1.5rem" },
});

const NODES = new Map<NodeId, ScreenNode>([
  [
    "n9",
    node("n9", "x-button", {
      parent: "n4",
      children: ["n10", "n11"],
      attributes: { variant: "ghost", label: "Start trial" },
      label: "button",
    }),
  ],
  ["n10", node("n10", "svg", { parent: "n9", attributes: { slot: "icon" }, label: "Arrow icon" })],
  ["n11", node("n11", "span", { parent: "n9", text: "Start a 14-day trial" })],
]);

const instance = element({
  node: NODES.get("n9")!,
  box: { x: 144, y: 516, width: 312, height: 40 },
  parent: IN_COLUMN,
  computed: {
    display: "inline-flex",
    "align-items": "center",
    "column-gap": "8px",
    "padding-left": "16px",
    "padding-right": "16px",
    "padding-top": "8px",
    "padding-bottom": "8px",
    "font-weight": "500",
    "font-size": "14px",
    "line-height": "20px",
    color: BRAND,
    "border-top-left-radius": "8px",
    "border-top-right-radius": "8px",
    "border-bottom-right-radius": "8px",
    "border-bottom-left-radius": "8px",
    width: "312px",
    height: "40px",
  },
});

const price = element({
  node: node("n6", "p", { parent: "n4", text: "$24 a month" }),
  box: { x: 144, y: 236, width: 312, height: 28 },
  parent: IN_COLUMN,
  computed: {
    "font-size": "20px",
    "line-height": "28px",
    "font-weight": "500",
    color: BRAND,
    "text-align": "start",
    width: "312px",
    height: "28px",
  },
  declared: { color: "var(--color-brand)" },
});

const badge = element({
  node: node("n12", "span", { parent: "n4", text: "Popular", label: "Popular badge" }),
  box: { x: 396, y: 176, width: 72, height: 24 },
  parent: { ...IN_COLUMN, position: "relative" },
  computed: {
    position: "absolute",
    left: "276px",
    top: "16px",
    rotate: "6deg",
    "font-size": "12px",
    "line-height": "16px",
    "font-weight": "600",
    "text-transform": "uppercase",
    "letter-spacing": "0.6px",
    color: PAPER,
    "background-color": AMBER,
    "padding-top": "4px",
    "padding-bottom": "4px",
    "padding-left": "10px",
    "padding-right": "10px",
    "border-top-left-radius": "999px",
    "border-top-right-radius": "999px",
    "border-bottom-right-radius": "999px",
    "border-bottom-left-radius": "999px",
    width: "72px",
    height: "24px",
  },
});

const hero = element({
  node: node("n2", "section", { parent: "n1", children: ["n3"], label: "Hero" }),
  box: { x: 0, y: 64, width: 1440, height: 12.5 },
  parent: PAGE,
  computed: {
    display: "flex",
    "row-gap": "12.5px",
    "column-gap": "12.5px",
    "background-image":
      "linear-gradient(135deg, rgb(79, 70, 229) 0%, rgb(236, 72, 153) 60%, rgb(245, 158, 11) 100%)",
    "padding-top": "96px",
    "padding-bottom": "96px",
    "padding-left": "120px",
    "padding-right": "120px",
    "border-top-width": "1px",
    "border-right-width": "0px",
    "border-bottom-width": "1px",
    "border-left-width": "0px",
    "border-top-color": GLASS_LINE,
    "border-top-style": "dashed",
    "box-shadow": "rgba(255, 255, 255, 0.25) 0px 1px 0px 0px inset",
    "backdrop-filter": "blur(12px)",
    filter: "saturate(1.2) blur(2px)",
    opacity: "0.92",
    "mix-blend-mode": "multiply",
    width: "1440px",
    height: "12.5px",
  },
});

const body = element({
  node: node("n1", "body", {
    children: ["n2"],
    attributes: { class: "bg-white text-slate-900", "data-theme": "dark" },
    label: "body",
  }),
  box: { x: 0, y: 0, width: 1440, height: 1200 },
  parent: null,
  computed: { "background-color": PAPER, width: "1440px", height: "1200px" },
  declared: { "background-color": "var(--color-paper)" },
});

const HEAD: ScreenHead = { title: "Pricing", width: 1440, height: null };

export const SELECTIONS = {
  none: { kind: "none" },
  screen: { kind: "screen", head: HEAD, body, nodes: NODES },
  frame: { kind: "elements", elements: [card], nodes: NODES, card: null },
  text: { kind: "elements", elements: [heading], nodes: NODES, card: null },
  long: { kind: "elements", elements: [longHeadline], nodes: NODES, card: null },
  image: { kind: "elements", elements: [picture], nodes: NODES, card: null },
  instance: { kind: "elements", elements: [instance], nodes: NODES, card: null },
  definition: {
    kind: "component",
    part: PARTS[0]!,
    template: node("n0", "body", {
      children: ["n1"],
      attributes: { variant: "solid | ghost | link", size: "md | sm", label: "Save" },
    }),
    text: `<template variant="solid | ghost | link" size="md | sm" label="Save">\n  <button class="rounded-control px-4" data-variant="{variant}">{label}</button>\n</template>\n`,
  },
  several: { kind: "elements", elements: [heading, price], nodes: NODES, card: null },
  free: { kind: "elements", elements: [badge], nodes: NODES, card: null },
  gradient: { kind: "elements", elements: [hero], nodes: NODES, card: null },
} satisfies Readonly<Record<string, InspectorSelection>>;

/** Each edit and preview, said on the console, where a look that presses the controls reads it. */
export const recordEdit = (edit: ScreenEdit | ReadonlyArray<ScreenEdit>) =>
  console.info("inspector edit", JSON.stringify(edit));
export const recordPreview = (edit: ScreenEdit | null) =>
  console.info("inspector preview", JSON.stringify(edit));
