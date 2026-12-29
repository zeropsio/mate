/**
 * What a person asked from outside the page is seen when it arrives: a pressed notification's
 * conversation, a photo shared to its message. What stands open over the conversation folds. And
 * whether the person sees a conversation now, so that nothing rings for it.
 */
import { useCallback, useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { create } from "zustand";

import { useIsMobile } from "../hooks/useMediaQuery";

export const useInFront = create<{ readonly asks: number }>(() => ({ asks: 0 }));

/** What stands open over the conversation folds now. */
export const askInFront = () => useInFront.setState(({ asks }) => ({ asks: asks + 1 }));

let covers = 0;

/** Something lies over the conversation until the returned way back is taken. */
export function coverConversation(): () => void {
  covers += 1;
  return () => {
    covers -= 1;
  };
}

/** On a phone what is `open` hides the conversation under it; on a wider screen it stays in sight. */
export function useCoversConversation(open: boolean): void {
  const hides = useIsMobile() && open;
  useEffect(() => (hides ? coverConversation() : undefined), [hides]);
}

/** Whether this page shows the conversation, `<environment>/<thread>`, with nothing over it. */
export const seesConversation = (conversation: string): boolean =>
  conversation !== "" &&
  covers === 0 &&
  decodeURI(window.location.pathname).endsWith(`/${conversation}`);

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
  useCoversConversation(open);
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
