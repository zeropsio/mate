/**
 * What a person asked from outside the page is seen when it arrives: a pressed notification's
 * conversation, a photo shared to its message. What stands open over the conversation folds.
 */
import { useCallback, useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { create } from "zustand";

export const useInFront = create<{ readonly asks: number }>(() => ({ asks: 0 }));

/** What stands open over the conversation folds now. */
export const askInFront = () => useInFront.setState(({ asks }) => ({ asks: asks + 1 }));

/** Written in, or framing a page, whose typed words cannot be seen from here: folded, both are lost. */
export const mayFold = (
  written: boolean,
  panel: { readonly querySelector: (selectors: string) => unknown } | null,
): boolean => !written && panel?.querySelector("iframe") == null;

/**
 * Folds what stands open over the conversation as something is asked in front; written in since it
 * opened or framing a page (in `panel`), it stays, as its words are kept nowhere else. It takes the
 * returned `onInput`.
 */
export function useFoldsForAsk(
  open: boolean,
  fold: () => void,
  panel?: RefObject<HTMLElement | null>,
): () => void {
  const written = useRef(false);
  const asked = useEffectEvent(() => {
    if (open && mayFold(written.current, panel?.current ?? null)) fold();
  });
  useEffect(() => {
    written.current = false;
  }, [open]);
  useEffect(() => useInFront.subscribe(() => asked()), []);
  return useCallback(() => {
    written.current = true;
  }, []);
}
