/**
 * What a person asked from outside the page is seen when it arrives: a pressed notification's
 * conversation, a photo shared to its message. What stands open over the conversation folds. And
 * whether the person sees a conversation now, so that nothing rings for it.
 */
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type RefObject,
} from "react";
import { create } from "zustand";

import { useIsMobile } from "../hooks/useMediaQuery";

export const useInFront = create<{ readonly asks: number }>(() => ({ asks: 0 }));

/** What stands open over the conversation folds now. */
export const askInFront = () => useInFront.setState(({ asks }) => ({ asks: asks + 1 }));

let covers = 0;

/** Something lies over the conversation until the returned way back is taken. */
export function coverConversation(reveal?: () => void): () => void {
  covers += 1;
  const unsubscribe = reveal && useInFront.subscribe(reveal);
  return () => {
    unsubscribe?.();
    covers -= 1;
  };
}

type Surface = "menu" | "sheet" | "inline";

export function hidesConversation(surface: Surface, mobile: boolean, maximized: boolean): boolean {
  return surface === "menu" ? mobile : surface === "sheet" || maximized;
}

export function useCoversConversation(
  open: boolean,
  surface: Surface = "menu",
  maximized = false,
  reveal?: () => void,
): void {
  const hides = hidesConversation(surface, useIsMobile(), maximized) && open;
  useLayoutEffect(() => (hides ? coverConversation(reveal) : undefined), [hides, reveal]);
}

let crewChats: ReadonlyMap<string, string> = new Map();

/** Says in which conversation the crews of each Mate ask, by its project. */
export const crewsAskIn = (chats: ReadonlyMap<string, string>): void => {
  crewChats = chats;
};

/**
 * Whether this page shows the conversation, `<environment>/<thread>`, with nothing over it; for
 * `crew/<project>` the one where that Mate's crews ask.
 */
export function seesConversation(asked: string): boolean {
  const conversation = asked.startsWith("crew/")
    ? (crewChats.get(asked.slice("crew/".length)) ?? "")
    : asked;
  return (
    conversation !== "" &&
    covers === 0 &&
    decodeURI(window.location.pathname).endsWith(`/${conversation}`)
  );
}

/** Written in, or framing a page, whose typed words cannot be seen from here: folded, both are lost. */
export const mayFold = (
  written: boolean,
  panel: { readonly querySelector: (selectors: string) => unknown } | null,
): boolean => !written && panel?.querySelector("iframe") == null;

/** Keep drafts when a notification opens. A sheet reports input through the returned handler. */
export function useFoldsForAsk(
  open: boolean,
  fold: () => void,
  sheet?: RefObject<HTMLElement | null>,
): () => void {
  useCoversConversation(open, sheet ? "sheet" : "menu");
  const written = useRef(false);
  const asked = useEffectEvent(() => {
    if (open && mayFold(written.current, sheet?.current ?? null)) fold();
  });
  useEffect(() => {
    written.current = false;
  }, [open]);
  useEffect(() => useInFront.subscribe(() => asked()), []);
  return useCallback(() => {
    written.current = true;
  }, []);
}
