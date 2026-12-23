import { expect, it } from "vite-plus/test";

import {
  designLinkVersion,
  LINK_BYTES_MAX,
  linkBehind,
  screensWithForms,
  siteForLink,
} from "./linkSite.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** A font's first bytes as its kind begins: woff2, TrueType. */
const WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2, 3]);
const TTF = new Uint8Array([0, 1, 0, 0, 9, 9, 9]);

const dataOf = (bytes: Uint8Array, type: string) =>
  `data:${type};base64,${btoa(String.fromCharCode(...bytes))}`;
const page = (css: string) =>
  encoder.encode(`<!doctype html><html><head><style>${css}</style></head><body>Hi</body></html>`);

// witness: packages/shared/src/design/io/linkSite.ts |   if (input.missing !== null && input.missing.length > 0) →   if (false)
it("DIO-LINKBEHIND: A design's link says before the press only what is sure to stay behind, its live pages and what a form sends, and after it, beside the address, the files the export could not pack in, by name, and nothing of what the export brings along from another site; breaks: the person is told a font from an open font's site will not show though it is at the link, or never learns a picture was left out", () => {
  const forms = screensWithForms([
    '<style>@import url("https://fonts.example.com/css?family=Inter")</style><form><input></form>',
    '<img src="assets/hero.png">',
  ]);
  expect(forms).toBe(1);
  expect(linkBehind({ live: 2, forms, missing: null, left: null })).toEqual([
    "the live pages stay out, being the app's own",
    "a form sends nothing, as in Play",
  ]);
  expect(linkBehind({ live: 0, forms: 0, missing: [], left: 0 })).toEqual([]);
  expect(linkBehind({ live: 0, forms: 0, missing: ["hero.png"], left: null })).toEqual([
    "the export could not put in hero.png, so the link lacks it",
  ]);
});

// witness: packages/shared/src/design/io/linkSite.ts |           file = `assets/font-${String(fonts.size + 1)}.${fontKindOf(data, type as string)}`; →           file = `assets/font-${String(fonts.size + 1)}.woff2`;
it("DIO-LINKFONTS: A design's folder sent to a link carries each font inside its pages as the file it is, under its own kind, the same font in every page once, and leaves none out; breaks: the design opens at its link in another face, or a TrueType font is served as what it is not", () => {
  const woff2 = dataOf(WOFF2, "font/woff2");
  const ttf = dataOf(TTF, "font/ttf");
  const named = dataOf(encoder.encode("an otf by its type"), "font/otf");
  const css = `@font-face{font-family:Display;src:url("${woff2}") format("woff2")}@font-face{font-family:Brand;src:url(${ttf})}@font-face{font-family:Third;src:url(${named})}h1{font-family:Display,Brand,sans-serif}`;
  const { files, over } = siteForLink(
    new Map([
      ["index.html", page(css)],
      ["about.html", page(css)],
      ["assets/picture-1.png", new Uint8Array([1])],
    ]),
  );
  const index = decoder.decode(files.get("index.html"));
  expect(index).toContain(
    '@font-face{font-family:Display;src:url("assets/font-1.woff2") format("woff2")}',
  );
  expect(index).toContain('@font-face{font-family:Brand;src:url("assets/font-2.ttf")}');
  expect(index).toContain('@font-face{font-family:Third;src:url("assets/font-3.otf")}');
  expect(index).not.toContain("data:");
  expect(index).toContain("h1{font-family:Display,Brand,sans-serif}");
  expect(decoder.decode(files.get("about.html"))).toBe(index);
  expect([...files.keys()].toSorted()).toEqual([
    "about.html",
    "assets/font-1.woff2",
    "assets/font-2.ttf",
    "assets/font-3.otf",
    "assets/picture-1.png",
    "index.html",
  ]);
  expect(files.get("assets/font-2.ttf")).toEqual(TTF);
  expect(over).toBeNull();
});

// witness: packages/shared/src/design/io/linkSite.ts |     over: files.size > LINK_FILES_MAX ? "files" : size > LINK_BYTES_MAX ? "size" : null, →     over: files.size > LINK_FILES_MAX ? "files" : null,
it("DIO-LINKFITS: A design's folder that holds more than 20 MiB or more than 200 files is said not to fit a link before anything is sent; breaks: the press sends it and HQ refuses it as too large", () => {
  const big = new Map([["index.html", new Uint8Array(LINK_BYTES_MAX + 1)]]);
  expect(siteForLink(big).over).toBe("size");
  const many = new Map(
    Array.from({ length: 201 }, (_, at) => [`p${String(at)}.png`, new Uint8Array(1)] as const),
  );
  expect(siteForLink(many).over).toBe("files");
  expect(siteForLink(new Map([["index.html", page("")]])).over).toBeNull();
});

// witness: packages/shared/src/design/io/linkSite.ts |     .map(([file, revision]) => `${file}\u0000${revision}`) →     .map(([file]) => file)
it("DIO-LINKVERSION: A design's link version changes with any of its files' revisions and not with their order; breaks: a link made before a change never offers Update, or offers it for nothing", () => {
  const before = designLinkVersion([
    ["home.html", "r1"],
    ["theme.css", "r7"],
  ]);
  expect(
    designLinkVersion([
      ["theme.css", "r7"],
      ["home.html", "r1"],
    ]),
  ).toBe(before);
  expect(
    designLinkVersion([
      ["home.html", "r2"],
      ["theme.css", "r7"],
    ]),
  ).not.toBe(before);
  expect(before.length).toBeLessThanOrEqual(128);
});
