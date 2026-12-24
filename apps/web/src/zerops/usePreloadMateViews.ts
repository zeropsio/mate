/**
 * The views Create and Add land on, loaded while their dialog is open: the press paints the next
 * view at once — never a blank page while its code loads (run 2, 2026-10-16: the page went blank
 * after Add, and again at the hand-over to the Mate's own view).
 */
import { type AnyRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

const MATE_VIEWS = ["/_chat/mate/new/$birthId", "/_chat/mate/$projectId"] as const;

/** Each view with every layout it stands in: one whose code is still to come holds the page blank. */
export function preloadMateViews(router: {
  readonly looseRoutesById: Readonly<Record<string, AnyRoute>>;
  readonly loadRouteChunk: (route: AnyRoute) => unknown;
}): void {
  for (const id of MATE_VIEWS) {
    let route: AnyRoute | undefined = router.looseRoutesById[id];
    while (route !== undefined) {
      void router.loadRouteChunk(route);
      route = route.parentRoute;
    }
  }
}

export function usePreloadMateViews(): void {
  const router = useRouter();
  useEffect(() => preloadMateViews(router), [router]);
}
