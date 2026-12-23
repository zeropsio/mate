/**
 * **markOpens** tells the page's open timer (`openTiming`) where the page goes: the document's
 * start, each route change, the page going out of sight, and the first paint of the words of a page
 * that is no conversation. The rest of an opening's marks come from their owners (the ticket, the
 * link, the synchronized history, the paint of the messages).
 */
import { shownHqNavigationAtom, type HqOpened } from "@t3tools/client-runtime/data";
import { DEFAULT_ZEROPS_API_BASE } from "@t3tools/client-runtime/zerops";
import {
  openTiming,
  type OpenPlace,
  type OpenAsks,
  type OpenRecord,
} from "@t3tools/client-runtime/zerops/openTiming";
import { ZEROPS_SELECTION_STORAGE_KEY } from "@t3tools/client-runtime/zerops/session";
import type { ParsedLocation } from "@tanstack/react-router";
import type { AtomRegistry } from "effect/reactivity";

import type { AppRouter } from "../router";
import { configuredHq } from "./accountHq";

/** Routes that lead on to the page the person asked for. */
const LEADS: ReadonlySet<string> = new Set<keyof AppRouter["routesById"]>([
  "/_chat/",
  "/_chat/group/$groupId/",
  "/_chat/group/$groupId/$projectId",
  "/_chat/group/$groupId/flow",
  "/_chat/mate/$projectId",
  "/settings",
  "/settings/$",
  "/service-stack/$serviceId/deploy/$appVersionId",
  "/org/$orgId/$environmentId/$threadId",
  "/org/$orgId/",
]);

const CONVERSATION_ROUTE = "/_chat/$environmentId/$threadId";

function placeOf(router: AppRouter, location: ParsedLocation): OpenPlace {
  const match = router.matchRoutes(location).at(-1);
  const route = match === undefined || match.routeId === "__root__" ? "/" : match.routeId;
  if (LEADS.has(route)) return { route, leads: true };
  const { environmentId, threadId } = (match?.params ?? {}) as Record<string, string | undefined>;
  return route !== CONVERSATION_ROUTE || environmentId === undefined || threadId === undefined
    ? { route }
    : { route, conversation: { environmentId, threadId } };
}

/** A part of the page still on its way (`Loading`, `Skeleton`), the menu's own left out. */
const ON_ITS_WAY = '[data-slot="loading"], [data-slot="skeleton"]';

function wordsStand(router: AppRouter): boolean {
  if (router.state.status !== "idle") return false;
  const page = document.querySelector('[data-slot="sidebar-inset"]');
  return page !== null && page.querySelector(ON_ITS_WAY) === null && page.textContent !== "";
}

/** After this long the page is looked at four times a second instead of at each frame. */
const EACH_FRAME_MS = 10_000;

let page: AppRouter | null = null;
let looking = false;

/** Looks until the page's words were painted, for as long as the timer waits for them. */
function lookForWords(): void {
  const router = page;
  if (looking || router === null) return;
  looking = true;
  const from = performance.now();
  const look = () => {
    const route = openTiming.waitsFor();
    if (route === null) {
      looking = false;
    } else if (wordsStand(router)) {
      // The frame after the one they were drawn for: they were painted.
      requestAnimationFrame(() => {
        looking = false;
        openTiming.mark({ kind: "words", route });
        lookForWords();
      });
    } else if (performance.now() - from < EACH_FRAME_MS) requestAnimationFrame(look);
    else setTimeout(look, 250);
  };
  look();
}

/** Counts what the page asks over HTTP; its sockets' owners count their own questions. */
function countRequests(): void {
  const hq = new URL(configuredHq().address, window.location.href).origin;
  const zerops = import.meta.env.VITE_ZEROPS_API_URL?.trim() || DEFAULT_ZEROPS_API_BASE;
  const zeropsHost = new URL(zerops, window.location.href).host;
  const observer = new PerformanceObserver((list) => {
    for (const { name, startTime } of list.getEntries()) {
      const { host, pathname, origin } = new URL(name);
      if (origin === hq) openTiming.asked("hq", 1, startTime);
      else if (host === zeropsHost) openTiming.asked("zerops", 1, startTime);
      else if (/\/mate\//u.test(pathname)) openTiming.asked("mate", 1, startTime);
      else if (origin === window.location.origin) openTiming.asked("file", 1, startTime);
    }
  });
  observer.observe({ type: "resource", buffered: true });
}

/** Where a browser keeps the build its last told opening ran. */
const BUILD_KEY = "mate:opened-build";

/** Whether this browser opened Mate before, and with which build; read before the app writes anything. */
function visitOf(): "first" | "updated" | "returning" {
  try {
    const last = window.localStorage.getItem(BUILD_KEY);
    if (last !== null) return last === import.meta.env.APP_BUILD ? "returning" : "updated";
    // A browser that chose an organization opened Mate before a build was kept.
    const opened = Object.keys(window.localStorage).some((key) =>
      key.startsWith(ZEROPS_SELECTION_STORAGE_KEY),
    );
    return opened ? "updated" : "first";
  } catch {
    return "first";
  }
}
let visit: ReturnType<typeof visitOf> = "first";

/** An opening as HQ's `opened` frame takes it, with the build, the visit and the screen. */
export function openedFrame({ orgId: _, ...record }: OpenRecord & OpenAsks): HqOpened {
  try {
    window.localStorage.setItem(BUILD_KEY, import.meta.env.APP_BUILD);
  } catch {
    // Without storage every visit is a first one.
  }
  return {
    ...record,
    build: import.meta.env.APP_BUILD,
    visit,
    phone: window.matchMedia("(pointer: coarse) and (max-width: 767px)").matches,
  };
}

export function markOpens(router: AppRouter): void {
  page = router;
  visit = visitOf();
  const navigation = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (document.visibilityState === "hidden") openTiming.mark({ kind: "hidden" });
  openTiming.mark({
    kind: "page",
    load: navigation?.type === "reload" ? "warm" : "cold",
    at: placeOf(router, router.latestLocation),
  });
  router.subscribe("onBeforeNavigate", (event) => {
    openTiming.mark({ kind: "route", at: placeOf(router, event.toLocation) });
  });
  router.subscribe("onResolved", lookForWords);
  document.addEventListener("visibilitychange", () => {
    openTiming.mark({ kind: document.visibilityState === "hidden" ? "hidden" : "shown" });
  });
  countRequests();
}

/** Marks the organization the page shows and its menu's first complete picture. */
export function markOrganization(registry: AtomRegistry.AtomRegistry, orgId: string): () => void {
  openTiming.mark({ kind: "organization", orgId });
  lookForWords();
  return registry.subscribe(
    shownHqNavigationAtom,
    (shown) => {
      if (shown.orgId === orgId && shown.read === "read") openTiming.mark({ kind: "menu", orgId });
    },
    { immediate: true },
  );
}
