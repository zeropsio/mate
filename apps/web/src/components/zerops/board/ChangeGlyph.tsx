/**
 * A change's own mark, in the Board's family of 16 px marks drawn in 1.5 px strokes (`TaskGlyph`):
 * open, a circle half filled (work there to look at, not yet in); merged, a circle with a check;
 * dropped, a circle crossed out. It replaces the source-control glyphs a change wore (a pull
 * request's forked lines, a merge's), which say how it is stored rather than where it stands. Its
 * ink is its row's to give; it is hidden from a screen reader, which hears the row's words.
 */
import { cn } from "~/lib/utils";

export type ChangeGlyphState = "open" | "merged" | "dropped";

export function ChangeGlyph({
  state = "open",
  className,
}: {
  readonly state?: ChangeGlyphState;
  /** Its size and ink where the row's differ from 16 px in the ink around it. */
  readonly className?: string | undefined;
}) {
  return (
    <svg
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      data-change-glyph={state}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.5}
      viewBox="0 0 16 16"
    >
      <circle cx="8" cy="8" r="6.25" />
      {state === "open" ? (
        <path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor" stroke="none" />
      ) : state === "merged" ? (
        <path d="m5.25 8.25 1.9 1.9 3.6-3.9" />
      ) : (
        <path d="m6 6 4 4m0-4-4 4" />
      )}
    </svg>
  );
}
