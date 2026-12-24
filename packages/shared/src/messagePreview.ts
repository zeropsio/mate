import { cardTitles } from "./agentCards.ts";

/**
 * The opening words of a chat message, the way a list row quotes them: one
 * line, markdown's marks dropped, cut at a word well within
 * `MESSAGE_PREVIEW_MAX_LENGTH` characters. The server stores this on the
 * thread shell (`OrchestrationThreadShell.latestMessagePreview`) so a row
 * that lists conversations can say what was last said without loading a
 * single message.
 */
const MESSAGE_PREVIEW_MAX_LENGTH = 160;

const FENCE_LINE = /^\s{0,3}(?:`{3,}|~{3,}).*$/gmu;
const HORIZONTAL_RULE = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/gmu;
const IMAGE = /!\[([^\]]*)\]\([^)]*\)/gu;
const LINK = /\[([^\]]+)\]\([^)]*\)/gu;
const STRONG = /(\*\*|__)(?=\S)([^\n]*?\S)\1/gu;
// Opens where a word may start (a line's start, a space, an opening bracket or quote), never inside
// one: "rc-*.txt or probe-*.txt" is a glob, not emphasis.
const EMPHASIS = /(^|[\s([{"'“‘])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/gu;
const STRIKE = /~~(?=\S)([^\n]*?\S)~~/gu;
const CODE = /`([^`\n]+)`/gu;
/** Where a composer's draft holds a picture, a file or a terminal's lines: marks, never words. */
const COMPOSER_PLACES = /[\uFFFA-\uFFFC]/gu;
const BLOCK_MARKS = /^\s{0,3}(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,3}[.)]\s+)/gmu;
const TRAILING_PUNCTUATION = /[\s,;:.!?…-]+$/u;
// A table's rule row (`|---|:--:|`), and the pipes that frame and part its cells.
const TABLE_RULE = /^\s{0,3}\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/gmu;
const TABLE_PIPE = /(?<!\\)\|/gu;
const QUOTE_LINE = /^[ \t]{0,3}(?:>[ \t]?)+(.*)$/gmu;
const ALERT_MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/iu;

/**
 * GitHub's five alert kinds and the word each is said as: the chat's callout
 * label, and the word a callout keeps wherever a message is read as plain
 * words.
 */
export const GITHUB_ALERT_WORDS: ReadonlyMap<string, string> = new Map([
  ["note", "Note"],
  ["tip", "Tip"],
  ["important", "Important"],
  ["warning", "Warning"],
  ["caution", "Caution"],
]);

/**
 * A markdown text's quotes as their words: every quote marker dropped, and a
 * GitHub alert's marker line (`> [!WARNING]`) said as its word — "Warning:" —
 * so it runs into the alert's first line once the lines are joined, as the
 * chat draws it. Only a marker alone on its quote's line counts, GitHub's rule.
 */
export function quoteWords(markdown: string): string {
  return markdown.replace(QUOTE_LINE, (_line, rest: string) => {
    const kind = ALERT_MARKER.exec(rest)?.[1];
    return kind === undefined ? rest : `${GITHUB_ALERT_WORDS.get(kind.toLowerCase())}:`;
  });
}

/** What a message carries for its agent after its words: a terminal's lines, a table, a design's place. */
const CONTEXT_BLOCK = /\n*<(terminal|data|design)_context>\n([\s\S]*?)\n<\/\1_context>/gu;
/** A context's head in its block: its name, and the mention its chip stands as in the words. */
const CONTEXT_HEAD = /^- (.+?) \(@([^\s()]+)\):$/gmu;

/**
 * A message's words as the person sent them: the context blocks it carries for its agent left out,
 * each mention said as its chip says it ("@checkout/home.html:6" is "Hero in Home").
 */
function contextWords(markdown: string): string {
  if (!markdown.includes("_context>")) return markdown;
  const names = new Map<string, string>();
  for (const [, , block] of markdown.matchAll(CONTEXT_BLOCK)) {
    for (const [, name, token] of (block ?? "").matchAll(CONTEXT_HEAD))
      names.set(`@${token}`, name!);
  }
  const words = markdown.replace(CONTEXT_BLOCK, "");
  return names.size === 0
    ? words
    : words.replace(/@[^\s()]+/gu, (mention) => names.get(mention) ?? mention);
}

/**
 * A markdown message as plain words on one line, every one of them: what a
 * preview cuts, and what a search quotes around the words it found. A card the
 * Mate drew is said by its title, never by its JSON.
 */
export function messageWords(markdown: string): string {
  return quoteWords(contextWords(cardTitles(markdown)))
    .replace(FENCE_LINE, "")
    .replace(HORIZONTAL_RULE, "")
    .replace(TABLE_RULE, "")
    .replace(TABLE_PIPE, " ")
    .replace(IMAGE, (_image, alt: string) => alt.trim() || "a picture")
    .replace(LINK, "$1")
    .replace(STRONG, "$2")
    .replace(EMPHASIS, "$1$2")
    .replace(STRIKE, "$1")
    .replace(CODE, "$1")
    .replace(BLOCK_MARKS, "")
    .replace(COMPOSER_PLACES, "")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * A file path of two or more parts, standing alone in prose: never one inside an address (a `/`
 * after a word, a dot, a colon or another `/`).
 */
const FILE_PATH = /(?<![\w.:/~-])~?(?:\/\.?[\w@-](?:[\w.@-]*[\w@-])?){2,}\/?/gu;

/**
 * A line's words with each file path said by its last part, as the conversation names a path on
 * its file's chip: a row's line never spells `/var/www/app/…` the chat does not.
 */
export function pathNames(text: string): string {
  return text.replace(FILE_PATH, (path) => path.replace(/\/$/u, "").split("/").at(-1) ?? path);
}

/** A markdown message as plain words, or null when nothing is left to quote. */
export function messagePreviewText(markdown: string): string | null {
  const words = maskSecrets(messageWords(markdown));
  if (words.length === 0) return null;
  return truncateAtWord(words, MESSAGE_PREVIEW_MAX_LENGTH);
}

/**
 * A message's first line that has words once its markdown is read, as plain words
 * (`messagePreviewText`): what a row says a conversation is called, or what a crewmate last said.
 * Null when no line has any.
 */
export function firstLineWords(markdown: string): string | null {
  for (const line of cardTitles(markdown).split("\n")) {
    const words = messagePreviewText(line);
    if (words !== null) return words;
  }
  return null;
}

/** What a quote shows where a credential was. */
const SECRET_MASK = "••••••";

/** Credentials that say what they are by their shape alone. */
const SHAPED_SECRETS: ReadonlyArray<RegExp> = [
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/gu,
  /\beyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{5,}/gu,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{20,}|xox[abposr]-[\w-]{10,})/gu,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/gu,
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}/gu,
  /\bsk-(?:ant-)?[\w-]{20,}/gu,
  /\bAIza[\w-]{35}\b/gu,
];
const BEARER = /\b(Bearer|Basic)\s+[\w.~+/-]+=*/gu;
const URL_PASSWORD = /(\b[a-z][a-z\d+.-]*:\/\/[^\s:/@]*:)([^\s/]+)(@)/giu;
/**
 * A name and its value with nothing between them but a mark, wherever in a word they stand: a field
 * of compact JSON (quoted again inside a string too), a part of a connection string or of a URL's
 * query. An unquoted value ends where the next part begins: a sign inside it is the value's own.
 */
const EMBEDDED_NAME = /(?<![\p{L}\d_.-])([\p{L}_][\p{L}\d_.-]*)\\*["'`]?\s?(?::=|=>|=|:)[ \t]?/gu;
const EMBEDDED_VALUE =
  /\\+"[\s\S]*?\\+"|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|(?:(?!,\s*\\*["']?[\p{L}_][\p{L}\d_.-]*\\*["']?[:=]|[;&][\p{L}_][\p{L}\d_.-]*[:=]|;\s|\}(?:[\s,;)\]}"'`\\]|$)|["'`](?:[\s,;:.)\]}|/<\\]|$)|\\+["'`nrt])\S)+/uy;
/** A name whose value stands under it, a YAML block. */
const BLOCK =
  /^([ \t]*)([\p{L}_][\p{L}\d_.-]*):[ \t]*[|>][-+]?[ \t]*\n(?:\1[ \t]+\S.*(?:\n|$))+/gmu;

/**
 * Up to three words, as a label names a thing: "Password", "API key", "DB_PASSWORD". A word begins
 * with a letter or a digit, never with a mark: a long row of `_` is read once, not over and over.
 */
const LABEL = String.raw`((?:[\p{L}\d][\p{L}\d_.-]* ){0,2}[\p{L}\d][\p{L}\d_.-]*)`;
/** A label in markdown, bold, in code or as a list's item, up to its value: "- **Password:** x". */
const LABELLED = new RegExp(
  String.raw`(?:^[ \t]*(?:(?:[-*+]|\d{1,3}[.)])[ \t]+)?|(?<![\p{L}\d*_~\x60])[*_~\x60]+)${LABEL}[*_~\x60]*\s?(:=|=>|=|:|[–—]|-(?=\s))[*_~\x60]*[ \t]*`,
  "gmu",
);
const CELL_LABEL = new RegExp(`^${LABEL}$`, "u");
const MARKS_ONLY = /^[*_~`]+$/u;

/** The words that name a credential, in the languages its owners write in. */
const SECRET_WORDS = new Set([
  "password",
  "passwd",
  "passphrase",
  "pwd",
  "secret",
  "secrets",
  "token",
  "tokens",
  "credential",
  "credentials",
  "apikey",
  "heslo",
  "passwort",
  "kennwort",
  "contraseña",
  "contrasena",
  "senha",
]);
const SECRET_PAIRS = new Set([
  "api key",
  "access key",
  "private key",
  "secret key",
  "license key",
  "signing key",
  "encryption key",
  "client secret",
]);
/** What joins a credential's name to its value in a sentence: "the password is …". */
const CONNECTORS = new Set(["is", "was", "je", "zní"]);
const SEPARATOR = /^(:=|=>|=|:)$/u;
const NAMED = /^([^=:]+?)(:=|=>|=|:)(.*)$/u;
/** A value that points at a credential rather than being one: `process.env.KEY`, `$TOKEN`. */
const REFERENCE = /^(?:\$|process\.env|os\.environ|env\.|getenv|<|\{|\[|\()/u;
const TRAILING = /[,;.)!?…]+$/u;
/** How many tokens there were or may be, no token. */
const COUNT = /^\d+$/u;

function nameParts(name: string): ReadonlyArray<string> {
  return name
    .replace(/([a-z\d])([A-Z])/gu, "$1 $2")
    .split(/[\s_.-]+/u)
    .map((part) => part.toLocaleLowerCase())
    .filter((part) => part.length > 0);
}

/** Whether a word names a credential: `password`, `SHOP_API_PASSWORD`, `apiKey`, `DB_PASS`. */
function namesSecret(name: string): boolean {
  const parts = nameParts(name.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ""));
  if (parts.some((part) => SECRET_WORDS.has(part))) return true;
  // "pass" is a password only inside a name — `DB_PASS`, never "pass the tests".
  if (parts.length > 1 && parts.includes("pass")) return true;
  return parts.some((part, index) => SECRET_PAIRS.has(`${part} ${parts[index + 1] ?? ""}`));
}

/** `SHOP_API_PASSWORD`, `apiKey`: a name a value follows with no mark between them. */
const nameLike = (name: string) =>
  name.includes("_") || /[a-z][A-Z]/u.test(name) || /^[A-Z\d]{3,}$/u.test(name);

/** A word that reads as a credential rather than as prose: "hunter2", not "expired". */
const secretLike = (value: string) =>
  value.length >= 6 &&
  (/\d/u.test(value) || /[^\p{L}\d]/u.test(value) || /\p{Ll}\p{Lu}/u.test(value));

/**
 * A text with every credential in it masked: the ones known by their shape
 * (tokens, keys, a bearer's, a password in a URL), and every value that
 * follows a credential's name — after `=` or `:`, after a name like
 * `SHOP_API_PASSWORD`, or in a sentence ("the password is hunter2"). The name
 * stays, so the words still say what was there.
 */
export function maskSecrets(text: string): string {
  const known = maskedTexts.get(text);
  if (known !== undefined) {
    // Most recently used last: the oldest is what a full cache lets go.
    maskedTexts.delete(text);
    maskedTexts.set(text, known);
    return known;
  }
  const masked = maskSecretsOnce(text);
  if (maskedTexts.size >= MASKED_TEXTS_HELD) {
    maskedTexts.delete(maskedTexts.keys().next().value!);
  }
  maskedTexts.set(text, masked);
  return masked;
}

/**
 * The texts lately masked: the menu, the projects page and a conversation's
 * panel each mask every Mate's previews on every render, and those previews
 * change only when a message completes.
 */
const MASKED_TEXTS_HELD = 512;
const maskedTexts = new Map<string, string>();

function maskSecretsOnce(text: string): string {
  let masked = text;
  for (const shape of SHAPED_SECRETS) masked = masked.replace(shape, SECRET_MASK);
  masked = masked.replace(BEARER, `$1 ${SECRET_MASK}`).replace(URL_PASSWORD, `$1${SECRET_MASK}$3`);
  masked = masked.replace(BLOCK, (block, indent: string, name: string) =>
    namesSecret(name) ? `${indent}${name}: ${SECRET_MASK}\n` : block,
  );
  return maskNamedSecrets(maskEmbedded(maskCells(maskLabelled(masked))));
}

/** Whether a value under a secret's name is one: not masked yet, no reference, no count. */
const isSecretValue = (name: string, value: string): boolean =>
  value !== "" &&
  !value.includes(SECRET_MASK) &&
  !REFERENCE.test(value) &&
  !MARKS_ONLY.test(value) &&
  !(COUNT.test(value) && /tokens$/iu.test(name));

/** Whether a label's own last words name the credential: "Admin password", never "Password rules". */
function labelNamesSecret(label: string): boolean {
  const words = label.split(" ");
  const last = words.at(-1)!;
  if (namesSecret(last)) return true;
  const before = words.at(-2);
  return before !== undefined && !namesSecret(before) && namesSecret(`${before} ${last}`);
}

function maskLabelled(text: string): string {
  let masked = "";
  let done = 0;
  for (const { 0: labelled, 1: label = "", 2: mark = "", index } of text.matchAll(LABELLED)) {
    if (index < done || !labelNamesSecret(label)) continue;
    const start = index + labelled.length;
    EMBEDDED_VALUE.lastIndex = start;
    const value = EMBEDDED_VALUE.exec(text)?.[0].replace(TRAILING, "") ?? "";
    if (!isSecretValue(label, value)) continue;
    // A dash joins prose too.
    if (/[–—-]/u.test(mark) && !secretLike(value)) continue;
    masked += `${text.slice(done, start)}${SECRET_MASK}`;
    done = start + value.length;
  }
  return masked + text.slice(done);
}

const cellWords = (cell: string) => cell.trim().replace(/^[*_~`]+|[*_~`:]+$/gu, "");

/** A table's cell whose left neighbour names a credential. */
function maskCells(text: string): string {
  if (!text.includes("|")) return text;
  return text
    .split("\n")
    .map((line) => {
      const cells = line.split("|");
      return cells
        .map((cell, index) => {
          const label = cellWords(cells[index - 1] ?? "");
          const value = cellWords(cell);
          return CELL_LABEL.test(label) &&
            labelNamesSecret(label) &&
            !/\s/u.test(value) &&
            secretLike(value) &&
            isSecretValue(label, value)
            ? cell.replace(cell.trim(), () => SECRET_MASK)
            : cell;
        })
        .join("|");
    })
    .join("\n");
}

function maskEmbedded(text: string): string {
  let masked = "";
  let from = 0;
  for (const { 0: named, 1: name = "", index } of text.matchAll(EMBEDDED_NAME)) {
    // It stands inside a value masked already.
    if (index < from || !namesSecret(name)) continue;
    const start = index + named.length;
    EMBEDDED_VALUE.lastIndex = start;
    const value = EMBEDDED_VALUE.exec(text)?.[0].replace(TRAILING, "") ?? "";
    if (!isSecretValue(name, value)) continue;
    masked += `${text.slice(from, start)}${SECRET_MASK}`;
    from = start + value.length;
  }
  return masked + text.slice(from);
}

function maskNamedSecrets(text: string): string {
  const words = Array.from(text.matchAll(/\S+/gu), (match) => ({
    text: match[0],
    start: match.index,
  }));
  const cuts: Array<{ readonly start: number; readonly end: number }> = [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]!;
    const named = NAMED.exec(word.text);
    const name = named?.[1] ?? word.text;
    if (!namesSecret(name)) continue;
    // Where the value starts, and whether a mark says it is one.
    let at: number;
    let marked: boolean;
    if (named !== null && (named[3] ?? "").length > 0) {
      at = word.start + named[1]!.length + named[2]!.length;
      marked = true;
    } else if (named !== null) {
      const next = words[index + 1];
      if (next === undefined) continue;
      at = next.start;
      marked = true;
    } else {
      const next = words[index + 1];
      if (next === undefined) continue;
      if (SEPARATOR.test(next.text)) {
        const value = words[index + 2];
        if (value === undefined) continue;
        at = value.start;
        marked = true;
      } else if (nameLike(name)) {
        at = next.start;
        marked = false;
      } else if (CONNECTORS.has(next.text.toLocaleLowerCase())) {
        const value = words[index + 2];
        if (value === undefined) continue;
        at = value.start;
        marked = false;
      } else continue;
    }
    // A quoted value runs to its closing quote, spaces and all; any other
    // to the next space, the sentence's own punctuation left standing.
    const rest = text.slice(at);
    const quote = rest[0];
    const close = quote === "'" || quote === '"' || quote === "`" ? rest.indexOf(quote, 1) : -1;
    let end: number;
    if (close !== -1) end = at + close + 1;
    else {
      const space = rest.search(/\s/u);
      end = space === -1 ? text.length : at + space;
      end -= TRAILING.exec(text.slice(at, end))?.[0].length ?? 0;
    }
    const value = text.slice(at, end);
    if (!isSecretValue(name, value)) continue;
    if (!marked && !secretLike(value)) continue;
    cuts.push({ start: at, end });
    while (index + 1 < words.length && words[index + 1]!.start < end) index += 1;
  }
  let out = "";
  let cursor = 0;
  for (const cut of cuts) {
    out += `${text.slice(cursor, cut.start)}${SECRET_MASK}`;
    cursor = cut.end;
  }
  return out + text.slice(cursor);
}

function truncateAtWord(text: string, maxLength: number): string {
  const characters = Array.from(text);
  if (characters.length <= maxLength) return text;
  const cut = characters.slice(0, maxLength).join("");
  const lastSpace = cut.lastIndexOf(" ");
  const atWord = lastSpace >= maxLength * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${atWord.replace(TRAILING_PUNCTUATION, "")}…`;
}
