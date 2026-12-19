import { expect, it } from "@effect/vitest";

import { buildContentSearchQuery } from "./contentSearchQuery.ts";

// Whether the file index finds `query`, match case off, in `line`: a regex as written; plain text by
// smart case, which folds ASCII letters only.
const finds = (query: string, line: string) => {
  const { searchQuery, regexMode } = buildContentSearchQuery({
    query,
    caseSensitive: false,
    useRegex: false,
    wholeWord: false,
    limit: 10,
  });
  return regexMode
    ? new RegExp(searchQuery).test(line)
    : line.replace(/[A-Z]/g, (letter) => letter.toLowerCase()).includes(searchQuery);
};

// witness: apps/server/src/workspace/contentSearchQuery.ts | return Array.from(query).some((letter) => letter > "\x7f" && caseForms(letter).length > 1); → return Array.from(query).some((letter) => letter > "\x7f" && letter.toLowerCase() !== letter);
it("WS-ACCENT: A content search with match case off finds accented text in any case it is typed or written in: `úvod` and `ÚVOD` each find `ÚVOD`, `Úvod` and `úvod`", () => {
  const lines = ["ÚVOD", "Úvod", "úvod"];
  expect({
    lower: lines.map((line) => finds("úvod", line)),
    upper: lines.map((line) => finds("ÚVOD", line)),
  }).toEqual({
    lower: [true, true, true],
    upper: [true, true, true],
  });
});
