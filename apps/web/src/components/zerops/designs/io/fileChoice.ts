/**
 * Which files a design is brought in from (Figma's, pen.dev's, a design another project gave out),
 * and the browser's own chooser for one: what the list of designs offers and what the design's own
 * presses read (`fileIn`).
 */
import { MATE_FILE_END } from "@t3tools/shared/design/io/mateFile";

/** What the chooser offers an open design: Figma's files and pen.dev's. */
const ACCEPTS = ".fig,.jam,.deck,.pen";

/** Which reader a file is for, by its name; null for any other file. */
export function designFileOf(file: File): "figma" | "pen" | "mate" | null {
  if (file.name.toLowerCase().endsWith(MATE_FILE_END)) return "mate";
  if (/\.(?:fig|jam|deck)$/iu.test(file.name)) return "figma";
  if (/\.pen$/iu.test(file.name)) return "pen";
  return null;
}

/** The words for a file that is none of them. */
export const NOT_A_DESIGN_FILE =
  "That is no design: bring in one from Mate (.mate), Figma (.fig) or pen.dev (.pen).";

/** What a file is called as words, for what it makes: `spring-menu.fig` is "spring menu". */
export const fileStem = (name: string) =>
  name
    .replace(/\.[^.]+$/u, "")
    .replace(/[-_]+/gu, " ")
    .trim();

/**
 * The browser's own file chooser, for one file a design comes from (`whole`: a new one, which a
 * whole design may make too); null when nothing was chosen.
 */
export function chooseDesignFile(whole = false): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = whole ? `${MATE_FILE_END},${ACCEPTS}` : ACCEPTS;
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}
