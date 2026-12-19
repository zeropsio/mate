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
