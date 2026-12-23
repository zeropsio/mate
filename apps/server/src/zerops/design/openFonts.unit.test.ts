import { assert, it } from "@effect/vitest";

import { findOpenFonts, readMetadataFiles, readOpenFontList } from "./openFonts.ts";

/** Rows of Fontsource's list as it answered on 2026-12-23 (`api.fontsource.org/v1/fonts`): five of its 2,381. */
const FONTSOURCE = [
  {
    id: "fraunces",
    family: "Fraunces",
    subsets: ["latin", "latin-ext", "vietnamese"],
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    styles: ["italic", "normal"],
    defSubset: "latin",
    variable: true,
    lastModified: "2026-12-11",
    category: "serif",
    license: "OFL-1.1",
    type: "google",
  },
  {
    id: "cormorant-garamond",
    family: "Cormorant Garamond",
    subsets: ["cyrillic", "cyrillic-ext", "latin", "latin-ext", "vietnamese"],
    weights: [300, 400, 500, 600, 700],
    styles: ["italic", "normal"],
    defSubset: "latin",
    variable: true,
    lastModified: "2025-09-08",
    category: "serif",
    license: "OFL-1.1",
    type: "google",
  },
  {
    id: "cormorant",
    family: "Cormorant",
    subsets: ["cyrillic", "cyrillic-ext", "latin", "latin-ext", "vietnamese"],
    weights: [300, 400, 500, 600, 700],
    styles: ["italic", "normal"],
    defSubset: "latin",
    variable: true,
    lastModified: "2025-09-05",
    category: "serif",
    license: "OFL-1.1",
    type: "google",
  },
  {
    id: "gabarito",
    family: "Gabarito",
    subsets: ["latin", "latin-ext"],
    weights: [400, 500, 600, 700, 800, 900],
    styles: ["normal"],
    defSubset: "latin",
    variable: true,
    lastModified: "2025-09-05",
    category: "display",
    license: "OFL-1.1",
    type: "google",
  },
  {
    id: "0xproto",
    family: "0xProto",
    subsets: ["latin"],
    weights: [400, 700],
    styles: ["normal", "italic"],
    defSubset: "latin",
    variable: false,
    lastModified: "2026-01-16",
    category: "monospace",
    license: "OFL-1.1",
    type: "other",
  },
];

/** The head of Fraunces' `METADATA.pb` in Google's repository, as fetched on 2026-12-23. */
const METADATA = `name: "Fraunces"
designer: "Undercase Type, Phaedra Charles, Flavia Zimbardi"
license: "OFL"
category: "SERIF"
fonts {
  name: "Fraunces"
  style: "normal"
  weight: 400
  filename: "Fraunces[SOFT,WONK,opsz,wght].ttf"
  post_script_name: "Fraunces-9ptBlack"
}
fonts {
  name: "Fraunces"
  style: "italic"
  weight: 400
  filename: "Fraunces-Italic[SOFT,WONK,opsz,wght].ttf"
}
subsets: "latin"
`;

// witness: apps/server/src/zerops/design/openFonts.ts |     if (!isRecord(row) || row.type !== "google") return []; →     if (!isRecord(row)) return [];
it("DG-OPENFONT-LIST: The open fonts a design can take are the families of the list that come from Google's repository, each with the folder its whole files stand in; breaks: a family is offered whose files are nowhere to fetch, and the press on it fails", () => {
  const list = readOpenFontList(FONTSOURCE);
  assert.deepStrictEqual(
    list.map((font) => [font.id, font.folder, font.italic, font.weights.length]),
    [
      ["fraunces", "ofl/fraunces", true, 9],
      ["cormorant-garamond", "ofl/cormorantgaramond", true, 5],
      ["cormorant", "ofl/cormorant", true, 5],
      ["gabarito", "ofl/gabarito", false, 6],
    ],
  );
  assert.deepStrictEqual(readOpenFontList({ message: "busy" }), []);
});

// witness: apps/server/src/zerops/design/openFonts.ts |   return [...begins, ...holds].slice(0, most); →   return [...holds, ...begins].slice(0, most);
it('DG-OPENFONT-FIND: A font is found by what a person typed of its name, spaces and capitals aside: the families that begin with it first, then those that hold it, never more than asked for; breaks: "cormorant gar" finds nothing because of its space, or Garamond\'s own family stands under ten that merely hold the letters', () => {
  const list = readOpenFontList(FONTSOURCE);
  const found = (query: string, most?: number) =>
    findOpenFonts(list, query, most).map((font) => font.family);
  assert.deepStrictEqual(found("cormorant gar"), ["Cormorant Garamond"]);
  assert.deepStrictEqual(found("Cormorant"), ["Cormorant Garamond", "Cormorant"]);
  assert.deepStrictEqual(found("ga"), ["Gabarito", "Cormorant Garamond"]);
  assert.deepStrictEqual(found("mora", 1), ["Cormorant Garamond"]);
  assert.deepStrictEqual(found("  "), []);
});

// witness: apps/server/src/zerops/design/openFonts.ts |   return [...metadata.matchAll(/^\s*filename:\s*"([^"\\/]+\.(?:ttf|otf))"\s*$/gimu)].map( →   return [...metadata.matchAll(/^\s*name:\s*"([^"\\/]+\.(?:ttf|otf))"\s*$/gimu)].map(
it("DG-OPENFONT-FILES: A family's files are those its own description in the repository names, upright and italic; breaks: an open font is taken in without its italic, or a name with brackets in it is not found", () => {
  assert.deepStrictEqual(readMetadataFiles(METADATA), [
    "Fraunces[SOFT,WONK,opsz,wght].ttf",
    "Fraunces-Italic[SOFT,WONK,opsz,wght].ttf",
  ]);
  assert.deepStrictEqual(readMetadataFiles('filename: "../../etc/passwd.ttf"'), []);
});
