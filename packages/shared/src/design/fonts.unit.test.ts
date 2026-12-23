import { expect, it } from "vite-plus/test";

import {
  addFontFace,
  fontFamilies,
  fontNamed,
  fontStackWith,
  readFontTables,
  removeFontFamily,
  sfntTables,
} from "./fonts.ts";

// witness: packages/shared/src/design/fonts.ts | if (read.weight === face.weight && read.style === face.style && read.range === face.range) { → if (read.weight === face.weight && read.range === face.range) {
it("DSG-FONT-FACE: A design's font is one @font-face in theme.css per weight and style: a new weight of a family joins the family's faces, the same weight, style and range of letters again takes the place of the one there, the faces stand after the @imports, and taking a family away takes all its faces and names their files; breaks: a second weight makes a second family, an italic overwrites the upright, or a removed font's rule stays and every page asks for a file that is gone", () => {
  const start = `@import url("https://fonts.example/css");\n@theme {\n  --color-ink: #111;\n}\n`;
  const regular = {
    family: "Inter",
    weight: "400",
    style: "normal",
    file: "assets/Inter.woff2",
  } as const;
  let theme = addFontFace(start, regular);
  theme = addFontFace(theme, { ...regular, weight: "700", file: "assets/Inter-Bold.woff2" });
  theme = addFontFace(theme, { ...regular, style: "italic", file: "assets/Inter-Italic.woff2" });
  theme = addFontFace(theme, { ...regular, file: "assets/Inter-v2.woff2" });
  theme = addFontFace(theme, {
    family: "Lora",
    weight: "400 700",
    style: "normal",
    file: "assets/Lora.ttf",
  });
  expect(fontFamilies(theme)).toEqual([
    { family: "Lora", weights: ["400 700"] },
    { family: "Inter", weights: ["400", "700"] },
  ]);
  expect(theme.startsWith('@import url("https://fonts.example/css");\n@font-face {')).toBe(true);
  expect(theme).toContain('src: url("assets/Inter-v2.woff2") format("woff2");');
  expect(theme).not.toContain("assets/Inter.woff2");
  expect(theme).toContain('src: url("assets/Lora.ttf") format("truetype");');
  // A weight that comes as two files of different letters keeps both.
  const subsets = addFontFace(
    addFontFace(start, { ...regular, file: "assets/Inter-latin.woff2", range: "U+0000-00FF" }),
    { ...regular, file: "assets/Inter-ext.woff2", range: "U+0100-024F" },
  );
  expect(subsets).toContain("unicode-range: U+0000-00FF;");
  expect(subsets).toContain('url("assets/Inter-ext.woff2")');
  expect(fontFamilies(subsets)).toEqual([{ family: "Inter", weights: ["400"] }]);
  const without = removeFontFamily(theme, "Inter");
  expect(without.files).toEqual([
    "assets/Inter-v2.woff2",
    "assets/Inter-Bold.woff2",
    "assets/Inter-Italic.woff2",
  ]);
  expect(fontFamilies(without.theme)).toEqual([{ family: "Lora", weights: ["400 700"] }]);
  expect(without.theme).toContain("--color-ink: #111;");
});

/** A font's tables as a file holds them, from literals: big-endian, as OpenType writes them. */
const be16 = (...values: number[]) =>
  values.flatMap((value) => [(value >> 8) & 0xff, value & 0xff]);
const nameTable = (records: ReadonlyArray<readonly [id: number, words: string]>) => {
  const strings = records.map(([, words]) =>
    [...words].flatMap((letter) => be16(letter.charCodeAt(0))),
  );
  let offset = 0;
  const rows = records.flatMap(([id], at) => {
    const row = be16(3, 1, 0x409, id, strings[at]!.length, offset);
    offset += strings[at]!.length;
    return row;
  });
  return new Uint8Array([...be16(0, records.length, 6 + rows.length), ...rows, ...strings.flat()]);
};

// witness: packages/shared/src/design/fonts.ts | if (words !== "" && (family === null || id > family.id)) family = { id, words }; → if (words !== "" && family === null) family = { id, words };
it("DSG-FONT-READ: A font is called by the family its own file names, the typographic one before the one that names each weight apart, with its weight from the file and a variable font's whole range; a file that says nothing is called by its file name; breaks: Inter SemiBold and Inter Bold land as two families, or a variable font is written as one weight and its bold is faked", () => {
  const os2 = new Uint8Array(64);
  os2.set(be16(600), 4);
  os2.set(be16(1), 62);
  const tables = new Map<string, Uint8Array>([
    [
      "name",
      nameTable([
        [1, "Inter SemiBold"],
        [16, "Inter"],
      ]),
    ],
    ["OS/2", os2],
  ]);
  expect(readFontTables((tag) => tables.get(tag) ?? null)).toEqual({
    family: "Inter",
    weight: "600",
    style: "italic",
  });
  // wght from 100 to 900, as 16.16 numbers.
  const fvar = new Uint8Array([
    ...be16(1, 0, 16, 2, 1, 20, 0, 0),
    0x77,
    0x67,
    0x68,
    0x74,
    ...be16(100, 0, 400, 0, 900, 0, 0, 256),
  ]);
  tables.set("fvar", fvar);
  expect(readFontTables((tag) => tables.get(tag) ?? null)?.weight).toBe("100 900");
  expect(readFontTables(() => null)).toBeNull();
  expect(sfntTables(new Uint8Array([1, 2, 3]))).toBeNull();
  expect(fontNamed("assets/SourceSerif-SemiBoldItalic.woff2")).toEqual({
    family: "Source Serif",
    weight: "600",
    style: "italic",
  });
  expect(fontNamed("Lora-VariableFont_wght.ttf").family).toBe("Lora");
  // A name of several words keeps them all: two families never land as one.
  expect(fontNamed("KaTeX_Fraktur-Bold.woff2")).toEqual({
    family: "KaTeX Fraktur",
    weight: "700",
    style: "normal",
  });
});

// witness: packages/shared/src/design/fonts.ts |         .slice(1) →         .slice(0)
it("DSG-FONT-STACK: A font picked for a font variable takes the first place of its value and what stood behind the first font stays behind it; another variable picked is the whole value; breaks: picking Lora for the display font drops Georgia and serif behind it, so a page without the file shows the browser's own font, or the old first font stays in the list forever", () => {
  expect(fontStackWith('"Iowan Old Style", "Palatino", Georgia, serif', '"Lora"')).toBe(
    '"Lora", "Palatino", Georgia, serif',
  );
  // Picked again, or picked while it stood behind: once, in front.
  expect(fontStackWith('"Lora", Georgia, serif', "Georgia")).toBe("Georgia, serif");
  expect(fontStackWith("var(--font-display)", "Inter")).toBe("Inter");
  expect(fontStackWith('"Lora", serif', "var(--font-body)")).toBe("var(--font-body)");
});
