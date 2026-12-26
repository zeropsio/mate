/**
 * The PlatformSignals port over a browser tab (DESIGN §6.4): the document's visibility, the
 * window's focus, a return from the back-forward cache or a freeze, the network, and a tick for
 * sleep detection. The tab shares this port across account lifetimes and Mate connections. A person
 * on a call is here though the tab is hidden (`attendance.ts`).
 */
import {
  makePlatformSignals,
  SIGNALS_TICK_MS,
  type PageEvent,
  type PageSource,
  type PlatformSignals,
} from "@t3tools/client-runtime/zerops/knowledge";
import { makeAttendance } from "./attendance";
import { makeTabVisibility } from "./tabVisibility";

const tab: PageSource = {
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
};

const attendance = makeAttendance(tab);
/** Holds the person here while a call is on, though its tab is hidden. */
export const attend = attendance.attend;
/** For what reads and connects: hidden only while nobody looks and no call is on. */
export const browserPlatformSignals: PlatformSignals = makePlatformSignals(attendance.page);

/** For what is seen: the tab itself, call or not. */
const visibility = makeTabVisibility(makePlatformSignals(tab));
export const isTabShown = visibility.isShown;
export const subscribeTabShown = visibility.subscribe;
export const useTabShown = visibility.useShown;
export const whenShown = visibility.runWhenShown;
