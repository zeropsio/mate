import { expect, it } from "vite-plus/test";

import { designLinkVersion, LINK_BYTES_MAX, linkLeaves, siteForLink } from "./linkSite.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** A font's bytes as its kind begins: woff2, ttf. */
const WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2, 3]);
const TTF = new Uint8Array([0, 1, 0, 0, 9, 9]);
const dataOf = (bytes: Uint8Array, type: string) =>
  `data:${type};base64,${btoa(String.fromCharCode(...bytes))}`;

const page = (css: string) =>
  encoder.encode(`<!doctype html><html><head><style>${css}</style></head><body>Hi</body></html>`);

// witness: packages/shared/src/design/io/linkSite.ts | if (kind !== null && !linkTakesFont(kind)) fonts.push(file.split("/").at(-1) ?? file); → if (kind !== null) fonts.push(file.split("/").at(-1) ?? file);
it("DIO-LINKLEAVES: Before a design's link is made, it says which of its fonts a link refuses (ttf, otf) and how many things its screens load from other sites, while woff2 and woff fonts and its own pictures come along; breaks: the person learns only at the link that the brand font or a picture from the web is missing, or is warned about a woff2 that comes", () => {
  const leaves = linkLeaves({
    assets: [
      "assets/brand.ttf",
      "assets/display.woff2",
      "assets/text.woff",
      "assets/logo.otf",
      "assets/hero.png",
    ],
    texts: [
      '<img src="https://images.example.com/a.jpg"><img src="assets/hero.png"><a href="https://example.com">site</a>',
      '@import url("https://fonts.example.com/css?family=Inter"); .x{background:url(https://cdn.example.com/b.png)}',
    ],
  });
  expect(leaves.fonts).toEqual(["brand.ttf", "logo.otf"]);
  expect(leaves.outside).toBe(3);
});

// witness: packages/shared/src/design/io/linkSite.ts | return keeps ? moved : ""; → return moved;
it("DIO-LINKFONTS: A design's folder sent to a link carries each woff2 or woff font inside its pages as one file of its own, the same font in every page once, and leaves out a ttf or otf font's whole rule so the visitor's own font stands in; breaks: the link is refused for a font file, or its pages load fonts from data it never serves", () => {
  const woff2 = dataOf(WOFF2, "font/woff2");
  const ttf = dataOf(TTF, "font/ttf");
  const css = `@font-face{font-family:Display;src:url("${woff2}") format("woff2")}@font-face{font-family:Brand;src:url(${ttf})}h1{font-family:Display,Brand,sans-serif}`;
  const { files, dropped, over } = siteForLink(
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
  expect(index).not.toContain("Brand;src");
  expect(index).not.toContain("data:");
  expect(index).toContain("h1{font-family:Display,Brand,sans-serif}");
  expect(decoder.decode(files.get("about.html"))).toBe(index);
  expect([...files.keys()].toSorted()).toEqual([
    "about.html",
    "assets/font-1.woff2",
    "assets/picture-1.png",
    "index.html",
  ]);
  expect(files.get("assets/font-1.woff2")).toEqual(WOFF2);
  expect(dropped).toBe(1);
  expect(over).toBeNull();
});

// witness: packages/shared/src/design/io/linkSite.ts | over: files.size > LINK_FILES_MAX ? "files" : size > LINK_BYTES_MAX ? "size" : null, → over: files.size > LINK_FILES_MAX ? "files" : null,
it("DIO-LINKFITS: A design's folder that holds more than 20 MiB or more than 200 files is said not to fit a link before anything is sent; breaks: the press sends it and HQ refuses it as too large", () => {
  const big = new Map([["index.html", new Uint8Array(LINK_BYTES_MAX + 1)]]);
  expect(siteForLink(big).over).toBe("size");
  const many = new Map(
    Array.from({ length: 201 }, (_, at) => [`p${String(at)}.png`, new Uint8Array(1)] as const),
  );
  expect(siteForLink(many).over).toBe("files");
  expect(siteForLink(new Map([["index.html", page("")]])).over).toBeNull();
});

// witness: packages/shared/src/design/io/linkSite.ts | .map(([file, revision]) => `${file}\u0000${revision}`) → .map(([file]) => file)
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
