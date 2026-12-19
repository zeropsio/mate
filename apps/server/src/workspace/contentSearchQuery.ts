import type { ProjectSearchContentsInput } from "@t3tools/contracts";

/** What the file index is asked for a content search that is not a whole-word one. */
export function buildContentSearchQuery(input: Omit<ProjectSearchContentsInput, "cwd">): {
  readonly searchQuery: string;
  readonly regexMode: boolean;
} {
  if (input.caseSensitive) {
    return { searchQuery: input.query, regexMode: input.useRegex };
  }
  // Regex mode needs an explicit inline flag; plain mode relies on smart case, where an
  // all-lowercase needle matches case-insensitively.
  if (input.useRegex) return { searchQuery: `(?i)${input.query}`, regexMode: true };
  return foldsCase(input.query)
    ? { searchQuery: foldCaseForLiteralSearch(input.query), regexMode: true }
    : { searchQuery: input.query.toLowerCase(), regexMode: false };
}

// fff's smart case folds ASCII letters only, so `úvod` would miss `ÚVOD` and a typed `ÚVOD`,
// lowered, would miss itself: a letter with other case forms outside ASCII is spelled out in a
// regex. fff reads a word starting with `!` or `*` as a filter, a word holding `/` or `{` as a
// path filter once the pattern carries `[` and `?`, and `\` as its escape: those queries stay plain.
function foldsCase(query: string): boolean {
  if (/[\\/{]|(?:^|\s)[!*]/.test(query)) return false;
  return Array.from(query).some((letter) => letter > "\x7f" && caseForms(letter).length > 1);
}

function caseForms(letter: string): ReadonlyArray<string> {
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
function foldCaseForLiteralSearch(query: string): string {
  return Array.from(query, (letter) => {
    if (/[a-z]/i.test(letter)) return `[${letter.toLowerCase()}${letter.toUpperCase()}]`;
    const forms = caseForms(letter);
    return forms.length === 1 ? escapeRegExp(letter) : `(?:${forms.map(escapeRegExp).join("|")})`;
  }).join("");
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
