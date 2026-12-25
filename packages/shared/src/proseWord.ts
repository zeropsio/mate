/**
 * Whether a span of prose stands as a word of its own: the one rule for every link the client
 * draws into words it did not get as a link (a pasted address, a change's `#N`, an `@Name`).
 * Inside a path, an address, a host or a longer word a span is part of that, never a link.
 */

/** A character that, before a span, makes it part of a longer word, a path, an address or a host. */
const JOINS_BEFORE = /[\p{L}\p{N}_\-/\\.@~#]/u;

/** A character that, after a span, makes it part of a longer word, a path or an address. */
const JOINS_AFTER = /[\p{L}\p{N}_\-/\\@]/u;

/** A full stop or colon ends a sentence, but carries a host or a port on when more follows it. */
const ENDS_OR_JOINS = /[.:]/u;
const CARRIED_ON = /[\p{L}\p{N}_/]/u;

export function standsAsWord(text: string, start: number, end: number): boolean {
  const before = text[start - 1];
  if (before !== undefined && JOINS_BEFORE.test(before)) return false;
  const after = text[end];
  if (after === undefined) return true;
  if (JOINS_AFTER.test(after)) return false;
  const next = text[end + 1];
  return !(ENDS_OR_JOINS.test(after) && next !== undefined && CARRIED_ON.test(next));
}

/** The host of an address written with its scheme (`http://apistage:8080` → `apistage`). */
const SCHEMED_HOST = /^[a-z][a-z\d+.-]*:\/\/(?:[^@/?#\s]*@)?([^/:?#\s]*)/iu;

/**
 * Whether an address markdown found in bare prose is one: it stands as a word, a `www.` one names
 * a host after it (`www.` before a full stop names none), and its host has a dot. A host of one
 * label (`apistage`, `localhost`) is a machine's name inside a container, which no reader's
 * browser reaches.
 */
export function isProseAddress(text: string, start: number, end: number): boolean {
  const address = text.slice(start, end);
  if (/^www\b/iu.test(address) && !/^www\.[^\s.]/iu.test(address)) return false;
  const host = SCHEMED_HOST.exec(address)?.[1];
  if (host !== undefined && !/[^.]\.[^.]/u.test(host)) return false;
  return standsAsWord(text, start, end);
}

/**
 * The top-level domains people write an address under without its scheme (`github.com/acme`).
 * An address under another names its scheme, since a file (`README.md`, `setup.py`) reads as one.
 */
const BARE_HOST_DOMAINS = new Set([
  "com",
  "net",
  "org",
  "io",
  "dev",
  "app",
  "cloud",
  "info",
  "co",
  "me",
  "eu",
  "cz",
  "sk",
  "de",
  "uk",
  "us",
]);

/** A host of dotted labels and the path after it, as prose writes one without its scheme. */
const BARE_HOST_ADDRESS =
  /[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*\.([a-z]{2,})(?:\/[^\s<>]*)?/giu;

/** Punctuation that ends the sentence around an address rather than the address. */
const TRAILING_PUNCTUATION = /[.,:;!?'"*_~]$/u;

/** The address without the sentence's punctuation after it; a bracket stays when it closes one. */
function trimmedAddress(address: string): string {
  let trimmed = address;
  for (;;) {
    if (TRAILING_PUNCTUATION.test(trimmed)) {
      trimmed = trimmed.slice(0, -1);
      continue;
    }
    const close = trimmed.at(-1);
    const open = close === ")" ? "(" : close === "]" ? "[" : undefined;
    if (open !== undefined && trimmed.split(open).length < trimmed.split(close!).length) {
      trimmed = trimmed.slice(0, -1);
      continue;
    }
    return trimmed;
  }
}

export interface BareHostAddress {
  readonly start: number;
  readonly end: number;
  readonly href: string;
}

/**
 * The web addresses prose writes without a scheme (`github.com/acme/app, then…`): a host under a
 * domain people write bare, standing as a word, the sentence's punctuation after it left out.
 * Each opens over https.
 */
export function bareHostAddresses(text: string): BareHostAddress[] {
  const found: BareHostAddress[] = [];
  for (const match of text.matchAll(BARE_HOST_ADDRESS)) {
    if (!BARE_HOST_DOMAINS.has(match[1]!.toLowerCase())) continue;
    const address = trimmedAddress(match[0]);
    const start = match.index;
    const end = start + address.length;
    if (!address.includes(".") || !standsAsWord(text, start, end)) continue;
    found.push({ start, end, href: `https://${address}` });
  }
  return found;
}

const SCHEMED_ADDRESS = /https?:\/\/[^\s<>]+/giu;

/**
 * The web addresses a plain line writes with their scheme (`Pay at https://claude.ai/settings`),
 * for words drawn without markdown: by the prose rule, the sentence's punctuation left out.
 */
export function schemedAddresses(text: string): BareHostAddress[] {
  const found: BareHostAddress[] = [];
  for (const match of text.matchAll(SCHEMED_ADDRESS)) {
    const href = trimmedAddress(match[0]);
    const end = match.index + href.length;
    if (isProseAddress(text, match.index, end)) found.push({ start: match.index, end, href });
  }
  return found;
}

/**
 * Every web address a plain line writes, in the line's order. One without a scheme links only when
 * it names a page: a bare host is as often a server (`smtp.gmail.com`) as a site.
 */
export function plainAddresses(text: string): BareHostAddress[] {
  const schemed = schemedAddresses(text);
  const bare = bareHostAddresses(text).filter(
    ({ start, end, href }) =>
      href.includes("/", "https://".length) &&
      !schemed.some((each) => start < each.end && each.start < end),
  );
  return [...schemed, ...bare].sort((left, right) => left.start - right.start);
}
