import { expect, it } from "vite-plus/test";

import { composeScreen, designPageFiles } from "../compose.ts";
import { readScreen } from "../tree.ts";
import { playStep, pressEdits, pressesOf, pressOf, startPlay, type PlayPress } from "./play.ts";

const SCREENS = ["home.html", "checkout.html", "menu.html", "order placed.html"];
const attributes = (record: Record<string, string>) => new Map(Object.entries(record));

// witness: packages/shared/src/design/io/play.ts | return decodeURIComponent(plain); → return plain;
it("DIO-PLAYPRESS: A press leads to a screen of the design by its file, written plainly, relatively, without .html or escaped, through a link's href or any element's data-go; back, open over and close are their own presses; another site, an anchor or mail is no press", () => {
  expect(pressOf("a", attributes({ href: "./checkout.html" }), SCREENS)).toEqual({
    kind: "go",
    screen: "checkout.html",
    motion: "none",
  });
  expect(
    pressOf("button", attributes({ "data-go": "checkout", "data-motion": "Slide" }), SCREENS),
  ).toEqual({
    kind: "go",
    screen: "checkout.html",
    motion: "slide",
  });
  expect(pressOf("div", attributes({ "data-go": "order%20placed.html" }), SCREENS)?.kind).toBe(
    "go",
  );
  expect(pressOf("button", attributes({ "data-go": "back" }), SCREENS)?.kind).toBe("back");
  expect(
    pressOf("button", attributes({ "data-open": "menu.html", "data-go": "home.html" }), SCREENS),
  ).toEqual({
    kind: "open",
    screen: "menu.html",
    motion: "none",
  });
  expect(pressOf("button", attributes({ "data-close": "" }), SCREENS)?.kind).toBe("close");
  for (const href of [
    "https://example.com/checkout.html",
    "#top",
    "mailto:a@b.c",
    "/checkout.html",
    "gone.html",
  ]) {
    expect(pressOf("a", attributes({ href }), SCREENS)).toBeNull();
  }
  // A button's href is no link.
  expect(pressOf("button", attributes({ href: "checkout.html" }), SCREENS)).toBeNull();
  const tree = readScreen(
    '<body><a href="checkout.html">Buy</a><p>Words</p><button data-open="menu.html">Menu</button></body>',
  );
  expect(
    pressesOf(tree, SCREENS).map((entry) => [tree.nodes.get(entry.node)!.tag, entry.press.kind]),
  ).toEqual([
    ["a", "go"],
    ["button", "open"],
  ]);
});

// witness: packages/shared/src/design/io/play.ts | if (isLink && press.kind === "go") wanted.set("href", address); → if (!isLink && press.kind === "go") wanted.set("href", address);
it("DIO-PLAYEDIT: Setting a press writes a link's href, any other element's data-go, data-open or data-close, and its motion unless none; every attribute of the old press it no longer uses goes, and a link to another site keeps its href", () => {
  const button = {
    id: "n3",
    tag: "button",
    attributes: attributes({ "data-open": "menu.html", "data-motion": "fade" }),
  };
  expect(pressEdits(button, { kind: "go", screen: "checkout.html", motion: "slide" })).toEqual([
    { kind: "attribute", nodes: ["n3"], name: "data-go", value: "checkout.html" },
    { kind: "attribute", nodes: ["n3"], name: "data-open", value: null },
    { kind: "attribute", nodes: ["n3"], name: "data-motion", value: "slide" },
  ]);
  const link = { id: "n1", tag: "a", attributes: attributes({ href: "home.html", class: "x" }) };
  expect(pressEdits(link, { kind: "go", screen: "checkout.html", motion: "none" })).toEqual([
    { kind: "attribute", nodes: ["n1"], name: "href", value: "checkout.html" },
  ]);
  expect(pressEdits(link, null)).toEqual([
    { kind: "attribute", nodes: ["n1"], name: "href", value: null },
  ]);
  const outside = { id: "n2", tag: "a", attributes: attributes({ href: "https://example.com" }) };
  expect(pressEdits(outside, null)).toEqual([]);
});

// witness: packages/shared/src/design/io/play.ts | return { ...state, over: state.over.slice(0, -1), motion: closing.motion, back: true }; → return { path: state.path.slice(0, -1), over: [], motion: closing.motion, back: true };
it("DIO-PLAYSTEP: A prototype goes on to a screen, opens one over it and closes it, goes on from an open one closing it, and goes back the way it came, each step back moving as the step it takes back came in; back on the first screen stays", () => {
  const go = (screen: string, motion: PlayPress["motion"] = "none"): PlayPress => ({
    kind: "go",
    screen,
    motion,
  });
  const back: PlayPress = { kind: "back", motion: "none" };
  let state = startPlay("home.html");
  expect(playStep(state, back)).toBe(state);
  state = playStep(state, go("checkout.html", "slide"));
  state = playStep(state, { kind: "open", screen: "menu.html", motion: "up" });
  expect([state.path.map((p) => p.screen), state.over.map((p) => p.screen)]).toEqual([
    ["home.html", "checkout.html"],
    ["menu.html"],
  ]);
  const closed = playStep(state, back);
  expect([closed.path.length, closed.over.length, closed.motion, closed.back]).toEqual([
    2,
    0,
    "up",
    true,
  ]);
  const returned = playStep(closed, back);
  expect([returned.path.map((p) => p.screen), returned.motion, returned.back]).toEqual([
    ["home.html"],
    "slide",
    true,
  ]);
  const onward = playStep(state, go("home.html"));
  expect([onward.path.length, onward.over.length]).toEqual([3, 0]);
});

// witness: packages/shared/src/design/parts.ts | if (value !== undefined && !props.has(name)) setAttribute(root, name, value); → if (value !== undefined && props.has(name)) setAttribute(root, name, value);
it("DIO-PLAYPART: A press written on a component's instance is its drawn root's in the played page, so a button component leads where its instance says", () => {
  const page = composeScreen({
    text: '<body><x-button data-go="checkout.html" data-motion="slide">Buy</x-button></body>',
    design: designPageFiles([
      [
        "parts/button.html",
        '<template label="Go"><button class="rounded"><slot>{label}</slot></button></template>',
      ],
    ]),
    assetUrl: () => null,
    tailwindUrl: "",
    marked: false,
  });
  expect(page.live.body).toContain(
    '<button class="rounded" data-go="checkout.html" data-motion="slide">Buy</button>',
  );
});
