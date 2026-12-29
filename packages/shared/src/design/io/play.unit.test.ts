import { expect, it } from "vite-plus/test";

import { composeScreen, designPageFiles } from "../compose.ts";
import { readScreen } from "../tree.ts";
import {
  besidePress,
  linkAddress,
  overMotion,
  playStep,
  pressEdits,
  pressesOf,
  pressOf,
  startPlay,
  type PlayPress,
} from "./play.ts";

const SCREENS = ["home.html", "checkout.html", "menu.html", "order placed.html"];
const attributes = (record: Record<string, string>) => new Map(Object.entries(record));

// witness: packages/shared/src/design/io/play.ts | decoded = decodeURIComponent(plain); → decoded = plain;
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
    place: "center",
    keep: false,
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
  state = playStep(state, {
    kind: "open",
    screen: "menu.html",
    motion: "up",
    place: "center",
    keep: false,
  });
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
    tailwind: { url: "" },
    marked: false,
  });
  expect(page.live.body).toContain(
    '<button class="rounded" data-go="checkout.html" data-motion="slide">Buy</button>',
  );
});

// witness: packages/shared/src/design/io/play.ts | const place = OVER_PLACES.find((each) => each === said) ?? "center"; → const place = OVER_PLACES.find((each) => each === said) ?? "by";
it("DIO-PLAYPLACE: A screen opened over another stands in the middle unless its press names a side, the top, the bottom or the pressed element, a press outside closing it unless kept; one at a place comes in from that place, whatever motion is written", () => {
  const opened = (record: Record<string, string>) =>
    pressOf("button", attributes({ "data-open": "menu.html", ...record }), SCREENS);
  expect(opened({})).toMatchObject({ place: "center", keep: false });
  expect(opened({ "data-place": "Right", "data-keep": "" })).toMatchObject({
    place: "right",
    keep: true,
  });
  expect(opened({ "data-place": "aside" })).toMatchObject({ place: "center" });
  expect(overMotion("center", "fade")).toBe("fade");
  expect(overMotion("right", "fade")).toBe("slide");
  expect(overMotion("left", "none")).toBe("slide-right");
  expect(overMotion("bottom", "none")).toBe("up");
  expect(overMotion("by", "slide")).toBe("fade");
  const button = { id: "n1", tag: "button", attributes: attributes({ "data-motion": "fade" }) };
  expect(
    pressEdits(button, {
      kind: "open",
      screen: "menu.html",
      motion: "fade",
      place: "bottom",
      keep: true,
    }),
  ).toEqual([
    { kind: "attribute", nodes: ["n1"], name: "data-open", value: "menu.html" },
    { kind: "attribute", nodes: ["n1"], name: "data-motion", value: null },
    { kind: "attribute", nodes: ["n1"], name: "data-place", value: "bottom" },
    { kind: "attribute", nodes: ["n1"], name: "data-keep", value: "" },
  ]);
});

// witness: packages/shared/src/design/io/play.ts | const y = fitsUnder || roomUnder >= roomOver ? under : anchor.y - gap - size.height; → const y = under;
it("DIO-PLAYBESIDE: A screen opened by an element stands under it and centred on it, above it where there is no room under it and more over it, and moved along to stay inside the window", () => {
  const room = { width: 390, height: 844 };
  const size = { width: 200, height: 160 };
  expect(besidePress({ x: 100, y: 100, width: 80, height: 40 }, size, room)).toEqual({
    x: 40,
    y: 144,
  });
  expect(besidePress({ x: 100, y: 760, width: 80, height: 40 }, size, room)).toEqual({
    x: 40,
    y: 596,
  });
  expect(besidePress({ x: 340, y: 100, width: 40, height: 40 }, size, room).x).toBe(185);
  expect(besidePress({ x: 0, y: 100, width: 20, height: 40 }, size, room).x).toBe(5);
});

// witness: packages/shared/src/design/io/play.ts | if (url !== null && /^https?:$/u.test(url.protocol) && url.hostname.includes(".")) → if (url !== null)
it("DIO-LINKADDRESS: What Ana may write as a link: a page of the design by its name or file, kept as its file, a mail address with or without mailto, a web address with or without https; a script's address, a data address, another scheme, a word or nothing are refused in words; breaks: a link that runs a script or opens a data page is written into the design", () => {
  const pages = [{ file: "checkout.html", name: "Checkout" }];
  const href = (written: string) => {
    const said = linkAddress(written, pages);
    return "href" in said ? said.href : "refused";
  };
  expect(
    [
      "Checkout",
      "checkout",
      "checkout.html",
      "ana@example.com",
      "mailto:ana@example.com",
      "example.com/rooms?x=1",
      "https://example.com",
      " http://example.com/a ",
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html,hi",
      "ftp://example.com",
      "https://localhost",
      "hello",
      "",
    ].map(href),
  ).toEqual([
    "checkout.html",
    "checkout.html",
    "checkout.html",
    "mailto:ana@example.com",
    "mailto:ana@example.com",
    "https://example.com/rooms?x=1",
    "https://example.com",
    "http://example.com/a",
    "refused",
    "refused",
    "refused",
    "refused",
    "refused",
    "refused",
    "refused",
  ]);
});
