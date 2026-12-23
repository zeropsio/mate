import { unzlibSync } from "fflate";
import { expect, it } from "vite-plus/test";

import {
  designLinkVersion,
  LINK_BYTES_MAX,
  linkLeaves,
  sfntToWoff,
  siteForLink,
} from "./linkSite.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * A made-up TrueType font of two tables, as an sfnt lays them: `glyf`, words that deflate well, and
 * `head`, four bytes no deflating makes smaller.
 */
const GLYF = encoder.encode("glyph outline ".repeat(40));
const HEAD = new Uint8Array([7, 3, 9, 1]);
function madeUpSfnt(): Uint8Array {
  const tables = [
    { tag: "head", data: HEAD, checksum: 0x11111111 },
    { tag: "glyf", data: GLYF, checksum: 0x22222222 },
  ];
  const pad = (n: number) => (n + 3) & ~3;
  const size = tables.reduce((sum, table) => sum + pad(table.data.length), 12 + 16 * tables.length);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  let offset = 12 + 16 * tables.length;
  tables.forEach((table, at) => {
    const record = 12 + at * 16;
    for (let c = 0; c < 4; c++) bytes[record + c] = table.tag.charCodeAt(c);
    view.setUint32(record + 4, table.checksum);
    view.setUint32(record + 8, offset);
    view.setUint32(record + 12, table.data.length);
    bytes.set(table.data, offset);
    offset += pad(table.data.length);
  });
  return bytes;
}

/** A woff's tables by tag, each unpacked, with what its directory says of it. */
function unpacked(woff: Uint8Array) {
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  const count = view.getUint16(12);
  return Array.from({ length: count }, (_, at) => {
    const entry = 44 + at * 20;
    const tag = String.fromCharCode(...woff.subarray(entry, entry + 4));
    const offset = view.getUint32(entry + 4);
    const packed = view.getUint32(entry + 8);
    const length = view.getUint32(entry + 12);
    const stored = woff.subarray(offset, offset + packed);
    return {
      tag,
      deflated: packed < length,
      checksum: view.getUint32(entry + 16),
      data: packed < length ? unzlibSync(stored) : stored,
    };
  });
}

const dataOf = (bytes: Uint8Array, type: string) =>
  `data:${type};base64,${btoa(String.fromCharCode(...bytes))}`;
const page = (css: string) =>
  encoder.encode(`<!doctype html><html><head><style>${css}</style></head><body>Hi</body></html>`);

// witness: packages/shared/src/design/io/linkSite.ts |       packed: deflated.byteLength < data.byteLength ? deflated : data, →       packed: deflated,
it("DIO-SFNTWOFF: A TrueType font becomes a WOFF whose tables, unpacked, are the font's own with their checksums, sorted by tag, a table deflating would not shrink kept as it is, and whose header says its length and the font's whole size; breaks: the design's font at its link is unreadable or not the one it was drawn in", () => {
  const sfnt = madeUpSfnt();
  const woff = sfntToWoff(sfnt);
  expect(woff).not.toBeNull();
  const view = new DataView(woff!.buffer);
  expect(String.fromCharCode(...woff!.subarray(0, 4))).toBe("wOFF");
  expect(view.getUint32(4)).toBe(0x00010000);
  expect(view.getUint32(8)).toBe(woff!.byteLength);
  expect(view.getUint32(16)).toBe(sfnt.byteLength);
  const tables = unpacked(woff!);
  expect(tables.map((table) => table.tag)).toEqual(["glyf", "head"]);
  expect(tables[0]).toMatchObject({ deflated: true, checksum: 0x22222222 });
  expect(tables[0]!.data).toEqual(GLYF);
  expect(tables[1]).toMatchObject({ deflated: false, checksum: 0x11111111 });
  expect(tables[1]!.data).toEqual(HEAD);
  expect(sfntToWoff(encoder.encode("no font at all"))).toBeNull();
});

// witness: packages/shared/src/design/io/linkSite.ts |     outside += outsideLoadsIn(text); →     outside += 0;
it("DIO-LINKLEAVES: Before a design's link is made, it says how many things its screens load from other sites, while its own pictures and a link to another site are none of them, and how many screens hold a form; breaks: the person learns only at the link that a picture from the web is missing, or is warned about a plain link", () => {
  expect(
    linkLeaves([
      '<img src="https://images.example.com/a.jpg"><img src="assets/hero.png"><a href="https://example.com">site</a><form action="/order"></form>',
      '@import url("https://fonts.example.com/css?family=Inter"); .x{background:url(https://cdn.example.com/b.png)}',
    ]),
  ).toEqual({ outside: 3, forms: 1 });
});

// witness: packages/shared/src/design/io/linkSite.ts |   const woff = sfntToWoff(data); →   const woff = null;
it("DIO-LINKFONTS: A design's folder sent to a link carries each font inside its pages as one file of its own, the same font in every page once: a woff2 as it is, a TrueType font as its woff, and only a font of no kind it knows leaves its rule out; breaks: the link is refused for a .ttf, or the design opens at its link in another face", () => {
  const woff2 = dataOf(new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2, 3]), "font/woff2");
  const ttf = dataOf(madeUpSfnt(), "font/ttf");
  const odd = dataOf(encoder.encode("not a font"), "font/ttf");
  const css = `@font-face{font-family:Display;src:url("${woff2}") format("woff2")}@font-face{font-family:Brand;src:url(${ttf})}@font-face{font-family:Odd;src:url(${odd})}h1{font-family:Display,Brand,sans-serif}`;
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
  expect(index).toContain('@font-face{font-family:Brand;src:url("assets/font-2.woff")}');
  expect(index).not.toContain("Odd;src");
  expect(index).not.toContain("data:");
  expect(index).toContain("h1{font-family:Display,Brand,sans-serif}");
  expect(decoder.decode(files.get("about.html"))).toBe(index);
  expect([...files.keys()].toSorted()).toEqual([
    "about.html",
    "assets/font-1.woff2",
    "assets/font-2.woff",
    "assets/picture-1.png",
    "index.html",
  ]);
  expect(String.fromCharCode(...files.get("assets/font-2.woff")!.subarray(0, 4))).toBe("wOFF");
  expect(dropped).toBe(1);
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
