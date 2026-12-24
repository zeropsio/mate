/**
 * Which files a design is brought in from (Figma's and pen.dev's), and the browser's own chooser
 * for one: what the list of designs offers and what the design's own presses read (`fileIn`).
 */

/** What the chooser offers: Figma's files and pen.dev's. */
const ACCEPTS = ".fig,.jam,.deck,.pen";

/** Which reader a file is for, by its name; null for any other file. */
export function designFileOf(file: File): "figma" | "pen" | null {
  if (/\.(?:fig|jam|deck)$/iu.test(file.name)) return "figma";
  if (/\.pen$/iu.test(file.name)) return "pen";
  return null;
}

/** The words for a file that is neither. */
export const NOT_A_DESIGN_FILE = "That is neither a Figma file (.fig) nor a pen.dev file (.pen).";

/** What a file is called as words, for what it makes: `spring-menu.fig` is "spring menu". */
export const fileStem = (name: string) =>
  name
    .replace(/\.[^.]+$/u, "")
    .replace(/[-_]+/gu, " ")
    .trim();

/** The browser's own file chooser, for one Figma or pen.dev file; null when nothing was chosen. */
export function chooseDesignFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ACCEPTS;
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}
