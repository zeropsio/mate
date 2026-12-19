/**
 * The PlatformSignals port over a browser tab (DESIGN §6.4): the document's visibility, the
 * window's focus, a return from the back-forward cache or a freeze, the network, and a tick for
 * sleep detection. The tab shares this port across account lifetimes and Mate connections.
 */
import {
  makePlatformSignals,
  SIGNALS_TICK_MS,
  type PageEvent,
  type PlatformSignals,
} from "@t3tools/client-runtime/zerops/knowledge";
import { makeTabVisibility } from "./tabVisibility";

export const browserPlatformSignals: PlatformSignals = makePlatformSignals({
  hidden: () => typeof document !== "undefined" && document.visibilityState === "hidden",
  online: () => typeof navigator === "undefined" || navigator.onLine !== false,
  now: () => ({ wall: Date.now(), mono: performance.now() }),
  listen: (hear) => {
    const browser = window;
    const page = browser.document;
    const on = (event: PageEvent) => () => hear(event);
    const onVisibility = () =>
      hear({ type: "visibility", hidden: page.visibilityState === "hidden" });
    const onPageShow = (event: Event) =>
      hear({ type: "pageshow", persisted: (event as PageTransitionEvent).persisted === true });
    const windowEvents = [
      ["focus", on({ type: "focus" })],
      // Chrome moves its focused frame before the window's blur: focus gone into a frame of this
      // page (a preview) still reads as this document's.
      ["blur", () => hear({ type: "blur", left: !page.hasFocus() })],
      ["online", on({ type: "online" })],
      ["offline", on({ type: "offline" })],
      ["pageshow", onPageShow],
    ] as const;
    const onResume = on({ type: "resume" });
    page.addEventListener("visibilitychange", onVisibility);
    page.addEventListener("resume", onResume);
    for (const [type, listener] of windowEvents) browser.addEventListener(type, listener);
    // One timer at a time, so a throttled or frozen tab's ticks stay what they are: a gap.
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      timer = setTimeout(tick, SIGNALS_TICK_MS);
      hear({ type: "tick" });
    };
    tick();
    return () => {
      clearTimeout(timer);
      page.removeEventListener("visibilitychange", onVisibility);
      page.removeEventListener("resume", onResume);
      for (const [type, listener] of windowEvents) browser.removeEventListener(type, listener);
    };
  },
});

const visibility = makeTabVisibility(browserPlatformSignals);
export const isTabShown = visibility.isShown;
export const subscribeTabShown = visibility.subscribe;
export const useTabShown = visibility.useShown;
export const whenShown = visibility.runWhenShown;
