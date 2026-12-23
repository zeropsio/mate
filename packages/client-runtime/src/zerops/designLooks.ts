/**
 * A page the Mate looked at that is one of its own designs: the Mate server's local address for a
 * screen (`/api/mate/design/screen?design=…&screen=home.html`) or a whole design's sheet. Said as
 * what it is, "Home", never as its address.
 */

export interface DesignLook {
  /** The design's folder: `app/design/checkout`. */
  readonly design: string;
  /** The screen's file; null for the whole design's sheet. */
  readonly screen: string | null;
}

const SCREEN_PATH = /\/api\/mate\/design\/(screen|sheet)$/u;

/** The design and screen an address shows, or null for any other page. */
export function designLookOf(address: string): DesignLook | null {
  const parsed = URL.canParse(address)
    ? new URL(address)
    : URL.canParse(address, "http://localhost")
      ? new URL(address, "http://localhost")
      : null;
  if (parsed === null) return null;
  const kind = SCREEN_PATH.exec(parsed.pathname)?.[1];
  const design = parsed.searchParams.get("design");
  if (kind === undefined || design === null || design === "") return null;
  const screen = kind === "screen" ? parsed.searchParams.get("screen") : null;
  return { design, screen: screen === null || screen === "" ? null : screen };
}

/** A screen's file as a person names it: `home.html` is "Home", `pay-phone.html` "Pay phone". */
export function screenWords(file: string): string {
  const name = file
    .replace(/\.html?$/u, "")
    .replace(/[-_]+/gu, " ")
    .trim();
  return name === "" ? file : `${name[0]!.toUpperCase()}${name.slice(1)}`;
}

/** What a look at a design says: "Home", or "the whole design" for its sheet. */
export function designLookWords(look: DesignLook): string {
  return look.screen === null ? "the whole design" : screenWords(look.screen);
}
