/**
 * **markOpens** tells the page's open timer (`openTiming`) where the page goes: the document's
 * start, each route change, the page going out of sight, and the first paint of the words of a page
 * that is no conversation. The rest of an opening's marks come from their owners (the ticket, the
 * link, the synchronized history, the paint of the messages).
 */
import { shownHqNavigationAtom, type HqOpened } from "@t3tools/client-runtime/data";
import { DEFAULT_ZEROPS_API_BASE } from "@t3tools/client-runtime/zerops/apiBase";
import {
  OPEN_MAX_MS,
  openTiming,
  type OpenPlace,
  type OpenAsks,
  type OpenRecord,
} from "@t3tools/client-runtime/zerops/openTiming";
import type { ParsedLocation } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import type { AtomRegistry } from "effect/reactivity";

import { PASSED_OVER_TIMING } from "../appShell/appShell.logic";
import type { AppRouter } from "../router";
import { storedValue } from "../lib/storedState";
import { configuredHq } from "./accountHq";

const MATE_ROUTE = "/_chat/mate/$projectId";

/** Routes that lead on to the page the person asked for. */
const LEADS: ReadonlySet<string> = new Set<keyof AppRouter["routesById"]>([
  "/_chat/",
  "/_chat/group/$groupId/",
  "/_chat/group/$groupId/$projectId",
  "/_chat/group/$groupId/flow",
  MATE_ROUTE,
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
  const path = location.pathname;
  const { environmentId, threadId, projectId } = (match?.params ?? {}) as Record<
    string,
    string | undefined
  >;
  if (LEADS.has(route))
    return {
      route,
      path,
      leads: true,
      ...(route === MATE_ROUTE && projectId !== undefined ? { projectId } : {}),
    };
  return route !== CONVERSATION_ROUTE || environmentId === undefined || threadId === undefined
    ? { route, path }
    : { route, path, conversation: { environmentId, threadId } };
}

/** A part of the page still on its way (`Loading`, `Skeleton`), the menu's own left out. */
const ON_ITS_WAY = '[data-slot="loading"], [data-slot="skeleton"]';

/** The part of the page still on its way, by the nearest surface's name; none outside every one. */
let onItsWay: string | undefined;

function wordsStand(router: AppRouter): boolean {
  if (router.state.status !== "idle") return false;
  const page = document.querySelector('[data-slot="sidebar-inset"]');
  const part = page?.querySelector(ON_ITS_WAY);
  if (part != null) {
    const surface = part.closest("[data-zerops-surface]")?.getAttribute("data-zerops-surface");
    onItsWay = surface != null && /^[a-z][a-z0-9-]{0,63}$/u.test(surface) ? surface : undefined;
  }
  return page !== null && part === null && page.textContent !== "";
}

/** After this long the page is looked at four times a second instead of at each frame. */
const EACH_FRAME_MS = 10_000;

let page: AppRouter | null = null;
let looking = false;
let lookingSince = 0;

/** Looks until the page's words were painted, for as long as the timer waits for them. */
function lookForWords(): void {
  const router = page;
  lookingSince = performance.now();
  if (looking || router === null) return;
  looking = true;
  onItsWay = undefined;
  const look = () => {
    const route = openTiming.waitsFor();
    const looked = performance.now() - lookingSince;
    if (route === null || looked > OPEN_MAX_MS) {
      looking = false;
    } else if (wordsStand(router)) {
      // The frame after the one they were drawn for: they were painted.
      requestAnimationFrame(() => {
        looking = false;
        openTiming.mark({
          kind: "words",
          route,
          ...(onItsWay === undefined ? {} : { last: onItsWay }),
        });
        lookForWords();
      });
    } else if (looked < EACH_FRAME_MS) requestAnimationFrame(look);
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

/** The build the person's last told opening ran in this browser. */
const lastBuild = storedValue("mate:opened-build", Schema.NullOr(Schema.String), null);
let visit: HqOpened["visit"];

/** An opening as HQ's `opened` frame takes it, with the build, the visit and the browser. */
export function openedFrame(open: OpenRecord & OpenAsks): HqOpened {
  const build = import.meta.env.APP_BUILD;
  if (visit === undefined) {
    const last = lastBuild.read();
    visit = last === null ? "first" : last === build ? "returning" : "updated";
    lastBuild.write(build);
  }
  const { orgId: _orgId, ...record } = open;
  return {
    ...record,
    build,
    visit,
    phone: window.matchMedia("(pointer: coarse) and (max-width: 767px)").matches,
    automated: navigator.webdriver,
  };
}

/**
 * When the load this page took over began, on this page's clock: the app-shell worker passed its
 * kept page over for this newer one, and the person waits since then. `null` on a load of its own.
 */
function passedOverAt(navigation: PerformanceNavigationTiming | undefined): number | null {
  if (navigation?.type !== "reload") return null;
  const over = navigation.serverTiming.find(({ name }) => name === PASSED_OVER_TIMING);
  return over === undefined ? null : -over.duration;
}

export function markOpens(router: AppRouter): void {
  page = router;
  const navigation = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (document.visibilityState === "hidden") openTiming.mark({ kind: "hidden" });
  const start = passedOverAt(navigation);
  openTiming.mark({
    kind: "page",
    load: navigation?.type === "reload" && start === null ? "warm" : "cold",
    at: placeOf(router, router.latestLocation),
    ...(start === null ? {} : { start }),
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
