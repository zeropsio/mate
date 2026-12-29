import { expect, it } from "@effect/vitest";

import { buildContentSearchQuery } from "./contentSearchQuery.ts";

const ask = (query: string, caseSensitive = false, useRegex = false) =>
  buildContentSearchQuery({ query, caseSensitive, useRegex, wholeWord: false, limit: 10 });

// Whether the file index finds `query` in `line`, as fff 0.9.4 reads a query: it trims it and joins
// its words with one space; a regex runs as written (its `\x{…}` is JS's `\u{…}`, its `(?i)` JS's
// `i` flag); plain text is matched by smart case, which folds ASCII letters only, and a plain word
// holding anything but letters, digits and `_` may be fff's own syntax (a filter, an escape), so it
// counts as not found.
const finds = (query: string, line: string, caseSensitive = false, useRegex = false) => {
  const { searchQuery, regexMode } = ask(query, caseSensitive, useRegex);
  const words = searchQuery.trim().split(/\s+/);
  if (regexMode) {
    const regex = words.join(" ").replace(/\\x\{(\w+)\}/g, "\\u{$1}");
    return new RegExp(regex.replace("(?i)", ""), regex.includes("(?i)") ? "iu" : "u").test(line);
  }
  if (words.some((word) => /[^\p{L}\p{N}_]/u.test(word))) return false;
  const folded = caseSensitive ? line : line.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return folded.includes(words.join(" "));
};

// witness: apps/server/src/workspace/contentSearchQuery.ts | (!caseSensitive && Array.from(query).some((letter) => caseForms(letter).length > 1)) → (!caseSensitive && Array.from(query).some((letter) => letter.toLowerCase() !== letter))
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

// witness: apps/server/src/workspace/contentSearchQuery.ts | (words.length === 1 && /[^\p{L}\p{N}_]/u.test(words[0]!)) || → false ||
it("WS-LONE: A content search for one word that the file index would read as a filter or a wildcard (`*/`, `src/*`, `!search`, `{a,b}`, `yield*`, `a\\new`) finds that text, and only that text, with match case on or off; a regex of one word that starts with a quantifier (`*`, `*.ts`, `+foo`) stays invalid", () => {
  const words = ["*/", "src/*", "!search", "{a,b}", "yield*", "a\\new"];
  const found = (caseSensitive: boolean) =>
    words.map((word) => [
      finds(word, `x ${word} y`, caseSensitive),
      finds(word, word.replace(/[^\w]/g, ""), caseSensitive),
    ]);
  const expected = words.map(() => [true, false]);
  // fff's regex reads a quantifier right after the empty match put first as repeating it, and then
  // finds every line; after a flag group it has nothing to repeat and the regex is refused.
  const quantifiers = ["*", "*.ts", "+foo"];
  const repeatsTheEmptyMatch = (caseSensitive: boolean) =>
    quantifiers.map((query) =>
      /^\\x00\{0\}[*+?{]/.test(ask(query, caseSensitive, true).searchQuery),
    );
  expect({
    off: found(false),
    on: found(true),
    regexOff: repeatsTheEmptyMatch(false),
    regexOn: repeatsTheEmptyMatch(true),
  }).toEqual({
    off: expected,
    on: expected,
    regexOff: quantifiers.map(() => false),
    regexOn: quantifiers.map(() => false),
  });
});

// witness: apps/server/src/workspace/contentSearchQuery.ts | query !== words.join(" ") || → false ||
it("WS-BLANKS: Blanks other than one space between words are searched as typed: `two  spaces` finds `two  spaces` but not `two spaces`, and a tab finds only a tab, in plain text and in a regex", () => {
  const found = (useRegex: boolean) =>
    ["two  spaces", "two\tspaces", "café  au"].map((query) => [
      finds(query, `x ${query} y`, false, useRegex),
      finds(query, `x ${query.replace(/\s+/, " ")} y`, false, useRegex),
    ]);
  const expected = [
    [true, false],
    [true, false],
    [true, false],
  ];
  expect({ plain: found(false), regex: found(true) }).toEqual({ plain: expected, regex: expected });
});

// witness: apps/server/src/workspace/contentSearchQuery.ts | if (words.length > 1 && words.some(mayBeFilterWord)) return false; → if (false) return false;
it("WS-FILTER: A content search of several words keeps the file index's filters (`src/`, `*.ts`, `!test`, `type:ts`), even beside accented text or wide blanks", () => {
  const queries = ["ÚVOD src/", "úvod  *.ts", "!test  café", "type:ts Úvod"];
  expect(queries.map((query) => ask(query))).toEqual(
    queries.map((query) => ({ searchQuery: query.toLowerCase(), regexMode: false })),
  );
});
