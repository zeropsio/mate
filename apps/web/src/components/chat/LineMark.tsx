import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A line's mark: what kind of thing the line says, a 14 px glyph in a 20 px slot on the text edge
 * with the line's words 8 px after it, where a Mate's face stands on its work line. It is what
 * tells one grey line from another at a glance: one per line, never a second.
 */
export function LineMark({ children }: { readonly children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      // As tall as the line, so it stands level with the first of several.
      className="flex h-lh w-5 shrink-0 items-center justify-center [&_svg]:size-3.5"
      data-line-mark=""
    >
      {children}
    </span>
  );
}

/** The mark of a line that says something went wrong, in the failed ink. */
export function NoteMark() {
  return (
    <LineMark>
      <TriangleAlertIcon className="text-status-failed-text" />
    </LineMark>
  );
}
