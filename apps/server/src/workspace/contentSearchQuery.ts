import type { ProjectSearchContentsInput } from "@t3tools/contracts";

// Put first in a regex of one word: fff never reads a word that starts with `\` as a filter.
const EMPTY_MATCH = String.raw`\x00{0}`;

/** What the file index is asked for a content search that is not a whole-word one. */
export function buildContentSearchQuery(input: Omit<ProjectSearchContentsInput, "cwd">): {
  readonly searchQuery: string;
  readonly regexMode: boolean;
} {
  if (input.useRegex) {
    const query = keepRegexWhitespace(input.query);
    // Regex mode needs an explicit inline flag for match case off. Behind the empty match, a flag
    // comes either way: a leading `*` or `+` stays a quantifier with nothing to repeat (an invalid
    // regex), never one of the empty match's.
    if (/^\S+$/.test(query)) {
      const flag = input.caseSensitive ? "(?-i)" : "(?i)";
      return { searchQuery: `${EMPTY_MATCH}${flag}${query}`, regexMode: true };
    }
    return { searchQuery: input.caseSensitive ? query : `(?i)${query}`, regexMode: true };
  }
  if (searchesAsLiteralRegex(input.query, input.caseSensitive)) {
    return {
      searchQuery: `${EMPTY_MATCH}${literalRegex(input.query, input.caseSensitive)}`,
      regexMode: true,
    };
  }
  // Plain mode relies on smart case, where an all-lowercase needle matches case-insensitively.
  return {
    searchQuery: input.caseSensitive ? input.query : input.query.toLowerCase(),
    regexMode: false,
  };
}

// fff 0.9.4 reads its own syntax in the words of a query: `!x` leaves out paths holding `x`,
// `type:`, `src/`, `/src`, `*.ts`, a path glob or a brace glob keeps only the paths they match,
// and a leading `\` escapes the next character. It trims the query and joins the remaining words
// with one space, and its smart case folds ASCII letters only. A query that only filters (one
// word), whose blanks matter, or that holds a letter with case forms outside ASCII is therefore
// searched as a literal regex. A query of several words that may hold a filter stays plain, so
// its filters keep working; this errs towards a filter, since one taken for text would silently
// widen or empty the results.
function searchesAsLiteralRegex(query: string, caseSensitive: boolean): boolean {
  const words = query.match(/\S+/g) ?? [];
  if (words.length === 0) return false;
  if (words.length > 1 && words.some(mayBeFilterWord)) return false;
  return (
    (words.length === 1 && /[^\p{L}\p{N}_]/u.test(words[0]!)) ||
    query !== words.join(" ") ||
    (!caseSensitive && Array.from(query).some((letter) => caseForms(letter).length > 1))
  );
}

function mayBeFilterWord(word: string): boolean {
  return (
    /^[!\\*]./.test(word) ||
    word.startsWith("type:") ||
    /^\/.|.\/$/.test(word) ||
    /\/.*[*?[{]|[*?[{].*\//.test(word) ||
    /\{[^}]*,/.test(word)
  );
}

// fff joins words with one space before compiling a regex, so other blanks are spelled out,
// unless the regex gives them a meaning: extended mode, an escaped blank or a quantifier's braces.
function keepRegexWhitespace(query: string): string {
  const words = query.match(/\S+/g) ?? [];
  if (query === words.join(" ") || words.some(mayBeFilterWord)) return query;
  if (/\(\?[a-z]*x|\\\s|\{[^{}]*\s/i.test(query)) return query;
  return query.replace(/\s/g, escapeWhitespace);
}

function caseForms(letter: string): ReadonlyArray<string> {
  if (letter <= "\x7f") return [letter];
  const lower = letter.toLowerCase();
  const upper = letter.toUpperCase();
  if (upper === "Σ") return ["Σ", "σ", "ς"];
  if (lower === "ß") return ["ß", "ẞ"];
  const forms = [letter];
  if (lower !== letter) forms.push(lower);
  // Don't turn a literal letter into a different word (for example, ß into SS).
  if (upper !== letter && upper !== lower && upper.toLowerCase() === lower) forms.push(upper);
  return forms;
}

// fff's regexes run without Unicode classes, so the forms are alternatives, never a class.
function literalRegex(query: string, caseSensitive: boolean): string {
  return Array.from(query, (letter) => {
    if (/\s/.test(letter)) return escapeWhitespace(letter);
    if (caseSensitive) return escapeRegExp(letter);
    if (/[a-z]/i.test(letter)) return `[${letter.toLowerCase()}${letter.toUpperCase()}]`;
    const forms = caseForms(letter);
    return forms.length === 1 ? escapeRegExp(letter) : `(?:${forms.map(escapeRegExp).join("|")})`;
  }).join("");
}

const escapeWhitespace = (blank: string): string => {
  const code = blank.codePointAt(0)!.toString(16);
  return blank <= "\x7f" ? `\\x${code.padStart(2, "0")}` : `\\x{${code}}`;
};

// A backslash is spelled as its code: fff reads `\n` as a line break even after an escaping `\`.
const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, (character) =>
    character === "\\" ? "\\x5c" : `\\${character}`,
  );
