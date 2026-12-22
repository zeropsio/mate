import type { ReactNode } from "react";

import { InlineButton } from "../../ui/button";

/**
 * A card's blocked line, followed by Try again where it says what was decided could not be read
 * (`onReadAgain`).
 */
export function blockedNote(
  words: string | undefined,
  onReadAgain: (() => void) | undefined,
): ReactNode {
  if (words === undefined || onReadAgain === undefined) return words;
  return (
    <>
      {words}{" "}
      <InlineButton tone="act" onClick={onReadAgain}>
        Try again
      </InlineButton>
    </>
  );
}
