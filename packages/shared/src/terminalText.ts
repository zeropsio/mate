/**
 * What a command printed, as its terminal leaves it standing: the text a person reads, without the
 * codes that coloured it or moved over it.
 *
 * @module terminalText
 */
const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);
/** A terminal's own codes: colours and cursor moves, titles and links, single-character ones. */
const TERMINAL_CODES = new RegExp(
  `${ESC}\\[[0-9;?]*[ -/]*[@-~]|${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)|${ESC}[@-Z\\\\-_]`,
  "gu",
);

/** The text with no codes, and of a line drawn over itself (a progress bar) the last. */
export function standingText(text: string): string {
  return text
    .replace(TERMINAL_CODES, "")
    .split("\n")
    .map((line) => {
      const whole = line.trimEnd();
      return whole.slice(whole.lastIndexOf("\r") + 1);
    })
    .join("\n")
    .replace(/^\n+|\n+$/gu, "");
}
