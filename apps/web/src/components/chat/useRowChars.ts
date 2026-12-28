/**
 * How many characters a row of printed text holds where it stands: a mono line as wide as the text
 * (`measure`), over the hundred characters' width it holds. Read before the first paint, and as
 * that width changes (a phone turned, a panel opened beside the conversation).
 */
import { useCallback, useState } from "react";

/** A row of the card at its widest: until its line is measured, and where nothing is laid out. */
const WIDEST_ROW_CHARS = 84;

export function useRowChars() {
  const [rowChars, setRowChars] = useState(WIDEST_ROW_CHARS);
  const measure = useCallback((line: HTMLElement | null) => {
    const hundred = line?.firstElementChild;
    if (line === null || !(hundred instanceof HTMLElement)) return;
    const read = () => {
      const chars = Math.floor((line.clientWidth / hundred.offsetWidth) * 100);
      if (chars > 0 && Number.isFinite(chars)) setRowChars(chars);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(line);
    return () => observer.disconnect();
  }, []);
  return [rowChars, measure] as const;
}
