export type ComposerInlineToken =
  | {
      readonly type: "mention";
      readonly value: string;
      readonly source: string;
      readonly start: number;
      readonly end: number;
    }
  | {
      readonly type: "skill";
      readonly value: string;
      readonly source: string;
      readonly start: number;
      readonly end: number;
    };

export interface CollectComposerInlineTokensOptions {
  readonly preserveTrailingFrom?: ReadonlyArray<ComposerInlineToken>;
}

/**
 * An amount of money as prose writes it after a currency sign: `20`, `1,000`, `9.99`, `20k`,
 * `100M`, `1e6`, and news style's millions, billions and trillions (`40mn`, `1.2bn`, `3tn`), in
 * any script's digits and separators (`٥٠`, `١٬٠٠٠`). The lookahead stops a long run of
 * separators from being retried at every length.
 */
const NUMBER = String.raw`\p{Nd}[\p{Nd},._٫٬]*(?![\p{Nd},._٫٬])`;
const AMOUNT = String.raw`${NUMBER}(?:[kK]|[mMbBtT]n?|[eE]\p{Nd}+)?`;

/**
 * A skill name may start with a digit and holds at least one letter, but an amount or a range of
 * them after any currency sign (`$20k`, `£1bn`, `€50-100k`) stays prose: the composer chips every
 * matched `$name`, known or not, and Codex receives every one as `$name`.
 */
const SKILL_MENTION_SOURCE = String.raw`(^|\s)\p{Sc}(?!${AMOUNT}(?:-${AMOUNT})?(?![a-zA-Z0-9_-]|:[a-zA-Z0-9_-]))(?=[a-zA-Z0-9:_-]*[a-zA-Z])([a-zA-Z0-9][a-zA-Z0-9:_-]*)`;
const SKILL_TOKEN_REGEX = new RegExp(`${SKILL_MENTION_SOURCE}(?=\\s)`, "gu");
/**
 * A `$skill` mention, also at the end of the text; group 2 is the name. The composer chips it,
 * Claude's dispatch and Codex's prompt read it, so all three see one set.
 */
export const SKILL_MENTION_PATTERN = new RegExp(`${SKILL_MENTION_SOURCE}(?=\\s|$)`, "gu");

const CURRENCY_AMOUNT_QUERY = new RegExp(
  String.raw`^[.٫]?${AMOUNT}(?:[-–]\p{Sc}?(?:${AMOUNT})?)?(?:\+[\p{L}\p{M}]*|%)?(?:\/\p{Sc}?(?:${NUMBER})?[\p{L}\p{M}]*)*[.,;:!?\p{Pe}*~"'«“‘‹’”»›…]*$`,
  "u",
);

/**
 * Whether the word typed after a currency sign is money rather than a skill's name, so the skill
 * menu stays closed: `$5`, `€9.99`, `$10k`, prices as prose writes them (`$5-10`, `$5–$10`,
 * `$1,000+`, `$5+tax`, `$20/month`, `$3/1M`, `$3/$15`, `￥99/月`, `$8/user/month`) and the
 * punctuation after one (`$10k.`, `($5)`, `[$5]`, `**$5**`). Partial forms (`$5-`, `$20/`) count so the menu doesn't flash.
 */
export function isCurrencyAmountQuery(query: string): boolean {
  return CURRENCY_AMOUNT_QUERY.test(query);
}
const MENTION_TOKEN_REGEX = /(^|\s)@(?:"((?:\\.|[^"\\])*)"|([^\s@"]+))(?=\s)/g;
/**
 * The label body is bounded rather than `*`. Unbounded, every whitespace in
 * the composer is a candidate start: the engine scans the rest of the text for
 * a closing `]`, fails, and rescans from the next whitespace — quadratic on
 * input like " [[[[[…". A cap makes each attempt constant-bounded.
 *
 * Only a basename ever survives the `label !== basename` check below, so this
 * cannot reject a link a user could meaningfully write; the longest filename
 * any common filesystem allows is 255.
 */
const MAX_FILE_LINK_LABEL_LENGTH = 512;
const FILE_LINK_TOKEN_REGEX = new RegExp(
  `(^|\\s)\\[((?:\\\\.|[^\\]\\\\]){0,${MAX_FILE_LINK_LABEL_LENGTH}})\\]\\(([^)\\s]+)\\)(?=\\s)`,
  "g",
);
const URI_SCHEME_REGEX = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const WINDOWS_DRIVE_PATH_REGEX = /^[A-Za-z]:[\\/]/;
// Autocomplete emits canonical file links, so ambiguous bare @scope/package text stays a package.
const SCOPED_PACKAGE_REFERENCE_REGEX =
  /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?:\/[^\s@"]+)*$/;

function collectMentionTokens(text: string): ComposerInlineToken[] {
  const matches: ComposerInlineToken[] = [];

  for (const match of text.matchAll(FILE_LINK_TOKEN_REGEX)) {
    const fullMatch = match[0];
    const prefix = match[1] ?? "";
    const label = (match[2] ?? "").replace(/\\(.)/g, "$1");
    const encodedPath = match[3] ?? "";
    let path = encodedPath;
    try {
      path = decodeURIComponent(encodedPath);
    } catch {
      // Preserve malformed source rather than dropping a user-authored token.
    }
    const separatorIndex = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
    const basename = separatorIndex >= 0 ? path.slice(separatorIndex + 1) : path;
    const hasExternalScheme = URI_SCHEME_REGEX.test(path) && !WINDOWS_DRIVE_PATH_REGEX.test(path);
    if (!path || hasExternalScheme || label !== basename) {
      continue;
    }
    const start = (match.index ?? 0) + prefix.length;
    const end = start + fullMatch.length - prefix.length;
    matches.push({
      type: "mention",
      value: path,
      source: text.slice(start, end),
      start,
      end,
    });
  }

  for (const match of text.matchAll(MENTION_TOKEN_REGEX)) {
    const fullMatch = match[0];
    const prefix = match[1] ?? "";
    const quotedPath = match[2];
    const path = quotedPath !== undefined ? quotedPath.replace(/\\(.)/g, "$1") : (match[3] ?? "");
    if (!path || (quotedPath === undefined && SCOPED_PACKAGE_REFERENCE_REGEX.test(path))) {
      continue;
    }
    const start = (match.index ?? 0) + prefix.length;
    const end = start + fullMatch.length - prefix.length;
    matches.push({
      type: "mention",
      value: path,
      source: text.slice(start, end),
      start,
      end,
    });
  }

  return matches;
}

export function collectComposerInlineTokens(
  text: string,
  options: CollectComposerInlineTokensOptions = {},
): ReadonlyArray<ComposerInlineToken> {
  const matches = collectMentionTokens(text);

  for (const match of text.matchAll(SKILL_TOKEN_REGEX)) {
    const fullMatch = match[0];
    const prefix = match[1] ?? "";
    const value = match[2] ?? "";
    if (!value) {
      continue;
    }
    const start = (match.index ?? 0) + prefix.length;
    const end = start + fullMatch.length - prefix.length;
    matches.push({
      type: "skill",
      value,
      source: text.slice(start, end),
      start,
      end,
    });
  }

  for (const token of options.preserveTrailingFrom ?? []) {
    if (
      token.end === text.length &&
      text.slice(token.start, token.end) === token.source &&
      !matches.some(
        (match) =>
          match.type === token.type && match.start === token.start && match.end === token.end,
      )
    ) {
      matches.push(token);
    }
  }

  return [...matches].sort((left, right) => left.start - right.start);
}
