import { useEffect } from "react";

/**
 * Hears that a person is back on a page they were leaving for GitHub's: Back restores it from the
 * browser's cache, mid-press, so what said "Opening GitHub…" is pressable again. The page showing
 * again counts as well. `back` must keep its identity.
 */
export function useBackOnPage(back: () => void): void {
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) back();
    };
    const seen = () => {
      if (document.visibilityState === "visible") back();
    };
    window.addEventListener("pageshow", restored);
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [back]);
}
