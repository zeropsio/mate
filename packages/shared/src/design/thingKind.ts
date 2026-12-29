/** What an element with this tag is, in a person's words: one naming for the canvas and the Mate's lines. */
export function kindOfTag(tag: string): string {
  if (/^h[1-6]$/u.test(tag)) return "heading";
  if (tag === "p") return "paragraph";
  if (tag === "a" || tag === "button" || tag.startsWith("x-")) return "button";
  return "text";
}
