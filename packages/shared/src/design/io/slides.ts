/**
 * A design as a deck: its slides are screens in the order `design.json` names them (every screen
 * in the canvas's order when it names none), and a slide's speaker notes stand in its own file, as
 * HTML says what a page is about: `<meta name="notes" content="…">` in its head, lines and all.
 */

const NOTES = /<meta\s+name=(["'])notes\1\s+content=(["'])([\s\S]*?)\2\s*\/?>\n?/iu;

const unescape = (text: string) =>
  text
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** A screen's speaker notes; empty when it has none. */
export const screenNotes = (text: string): string => {
  const match = NOTES.exec(text);
  return match ? unescape(match[3]!) : "";
};

/**
 * The screen's file with these notes: the meta written beside its viewport (else after its title,
 * else first), changed in place, or taken out for none. Nothing else of the file changes.
 */
export function withScreenNotes(text: string, notes: string): string {
  const trimmed = notes.replace(/\s+$/u, "");
  const line = `<meta name="notes" content="${escape(trimmed)}" />`;
  const match = NOTES.exec(text);
  if (match) {
    if (trimmed === "")
      return text.slice(0, match.index) + text.slice(match.index + match[0].length);
    const ending = match[0].endsWith("\n") ? "\n" : "";
    return text.slice(0, match.index) + line + ending + text.slice(match.index + match[0].length);
  }
  if (trimmed === "") return text;
  const anchor =
    /<meta\s+name=(["'])viewport\1[^>]*>\n?/iu.exec(text) ?? /<\/title>\n?/iu.exec(text);
  if (anchor) {
    const at = anchor.index + anchor[0].length;
    const before = anchor[0].endsWith("\n") ? "" : "\n";
    return `${text.slice(0, at)}${before}${line}\n${text.slice(at)}`;
  }
  return `${line}\n${text}`;
}

/** The deck: the named slides that are screens, else every screen. */
export function deckOf(
  slides: ReadonlyArray<string>,
  screens: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const named = slides.filter((slide) => screens.includes(slide));
  return named.length > 0 ? named : screens;
}

/** The slides with one moved to a gap among them as they stand (0 before the first, length after the last). */
export function moveSlide(
  slides: ReadonlyArray<string>,
  slide: string,
  gap: number,
): ReadonlyArray<string> {
  const from = slides.indexOf(slide);
  if (from === -1) return slides;
  const rest = slides.filter((each) => each !== slide);
  const to = Math.max(0, Math.min(rest.length, gap > from ? gap - 1 : gap));
  return [...rest.slice(0, to), slide, ...rest.slice(to)];
}
