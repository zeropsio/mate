import { useLayoutEffect, useState } from "react";

import { watchLogBox } from "./RunCappedBox";

/**
 * Whether a command's one line (`Headline`'s `line`) says less than the command: its words or its
 * code cut, or its code left out for want of room. Read again as the line's room or what it `says`
 * changes, together with the log's boxes and drawn in that same frame; while its row stands `open`,
 * as it was read closed.
 */
export function useLineCut(
  says: string,
  open: boolean,
): readonly [boolean, (line: HTMLElement | null) => void] {
  const [line, setLine] = useState<HTMLElement | null>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    if (line === null || open || typeof ResizeObserver === "undefined") return;
    let drawn: boolean | null = null;
    return watchLogBox(line, () => {
      const next = lineIsCut(line);
      if (next === drawn) return null;
      drawn = next;
      return () => setCut(next);
    });
  }, [line, says, open]);
  return [cut, setLine];
}

function lineIsCut(line: HTMLElement): boolean {
  const words = line.querySelector<HTMLElement>("[data-line-words]");
  return (
    // Its code wrapped under its words, out of the one line it shows.
    line.scrollHeight > line.clientHeight * 1.5 ||
    (words !== null && words.offsetWidth > line.clientWidth + 1) ||
    [...line.querySelectorAll("code")].some((code) => code.scrollWidth > code.clientWidth + 1)
  );
}
