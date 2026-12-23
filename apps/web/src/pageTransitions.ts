/**
 * Going from one page to another is one view transition: the page's content cross-fades and nothing
 * else changes (`index.css`, "pages"). The menu stands, and where both pages have the app bar its
 * raised place slides from the project to its Mate or back. Among settings' own pages the bar
 * stands too, its raised places slide and the page fades under it (`settings`). A New project's
 * Create is one too: the New project page, or an account's first run, gives way to its first
 * Mate's view, and the Mate's face goes from the one to the other (`mate-birth`).
 *
 * From one conversation to another it cuts: that is the move of the whole day, and it answers in
 * the press's own frame.
 *
 * It is the router's default, decided here from where a navigation leaves and where it lands, so
 * no link or `navigate` asks for it and none can forget to.
 */
import { prefersReducedMotion } from "~/lib/reducedMotion";

/** The transition's type, as `index.css` selects it (`:active-view-transition-type(pages)`). */
const PAGES = "pages";
/** With it, the trail above the page's title is one element across the two pages. */
const PAGES_TRAIL = "pages-trail";
/** New project's Create landing on its first Mate's view: the face goes with it. */
const MATE_BIRTH = "mate-birth";

/** Where a New project's Create lands (`newProjectView`). */
const BIRTH_PATH = /^\/mate\/new\/[^/]+\/?$/;

/** With it, the app bar's raised place is one element across the two pages. */
const PAGES_PLACE = "pages-place";
/** Among the pages behind the capsule (`settingsRooms.ts`). */
const SETTINGS = "settings";
/** With it, the bar's raised places slide: only while none of them is scrolled out of the bar. */
const SETTINGS_PLACES = "settings-places";
const SETTINGS_PATH = /^\/(?:settings|usage|git)(?:\/|$)/;

/** Every page beside the menu that is no conversation and none of settings'. */
const PAGE_PATHS = [
  /^\/zerops(?:\/new)?\/?$/,
  /^\/group\/[^/]+(?:\/[^/]+)?\/?$/,
  /^\/change\/[^/]+\/[^/]+\/?$/,
  /^\/projects\/[^/]+(?:\/delete)?\/?$/,
  /^\/chief\/?$/,
];
/** A Mate's conversation: its own address, its door's, a draft's. */
const CONVERSATION_PATHS = [
  /^\/mate\/[^/]+\/?$/,
  /^\/draft\/[^/]+\/?$/,
  /^\/[^/]{16,}\/[^/]{16,}\/?$/,
];

/** A project's page holds several under one address: its search names the one that stands. */
const PROJECT_PATH = /^\/group\/[^/]+\/settings\/?$/;
const PROJECT_PAGE_KEYS = ["tab", "mate", "place", "repo", "sub"] as const;

interface PageAddress {
  readonly pathname: string;
  readonly search: object;
}

/** The page an address opens; two addresses of one page differ only in what stands on it. */
function pageAt({ pathname, search }: PageAddress): string {
  if (!PROJECT_PATH.test(pathname)) return pathname;
  const named = new Map(Object.entries(search));
  return JSON.stringify([pathname, ...PROJECT_PAGE_KEYS.map((key) => named.get(key))]);
}

type Kind = "page" | "settings" | "conversation" | "other";

function kindOf(pathname: string): Kind {
  if (SETTINGS_PATH.test(pathname)) return "settings";
  if (PAGE_PATHS.some((path) => path.test(pathname))) return "page";
  return CONVERSATION_PATHS.some((path) => path.test(pathname)) ? "conversation" : "other";
}

/**
 * Whether the trail of the page being left is in view (`Crumbs`' `page-crumbs`, inside the
 * frame's content region): only then does it hold still into the next page. One scrolled away
 * would travel in from where it was left, so there the next page's trail comes with its page.
 */
function trailInView(): boolean {
  if (typeof document === "undefined") return false;
  const trail = document.querySelector(".page-crumbs");
  const region = trail?.closest('[data-slot="sidebar-inset"]');
  if (trail == null || region == null) return false;
  const box = trail.getBoundingClientRect();
  const within = region.getBoundingClientRect();
  return box.height > 0 && box.top >= within.top && box.bottom <= within.bottom;
}

/**
 * Whether the bar's pages all stand in it: one that scrolls would have its raised place drawn past
 * the bar's edge while it slides.
 */
function placesInView(): boolean {
  if (typeof document === "undefined") return false;
  const pages = document.querySelector("[data-settings-pages] [data-slot=scroll-area-viewport]");
  return pages !== null && pages.scrollWidth <= pages.clientWidth + 1;
}

/** Whether the page being left has the app bar, whose raised place then goes with the person. */
function placeInView(): boolean {
  return (
    typeof document !== "undefined" &&
    document.querySelector('[data-app-bar] [data-slot="place-switch"] [data-raised]') !== null
  );
}

/**
 * The view transition types of one navigation, as the router asks for them; none (`false`: no
 * transition at all) from one conversation to another, on the same page with another search, for
 * an address that is no page beside the menu, and for a person who asked for less motion.
 */
export function pageTransitionTypes(change: {
  readonly fromLocation?: PageAddress | undefined;
  readonly toLocation: PageAddress;
}): Array<string> | false {
  if (change.fromLocation === undefined || prefersReducedMotion()) return false;
  if (pageAt(change.fromLocation) === pageAt(change.toLocation)) return false;
  if (BIRTH_PATH.test(change.toLocation.pathname)) return [MATE_BIRTH];
  const from = kindOf(change.fromLocation.pathname);
  const to = kindOf(change.toLocation.pathname);
  if (from === "other" || to === "other") return false;
  if (from === "conversation" && to === "conversation") return false;
  if (from === "settings" && to === "settings")
    return placesInView() ? [SETTINGS, SETTINGS_PLACES] : [SETTINGS];
  return [PAGES, ...(trailInView() ? [PAGES_TRAIL] : []), ...(placeInView() ? [PAGES_PLACE] : [])];
}

/**
 * The router's `defaultViewTransition`, only where the browser tells one transition's type from
 * another's: without types the router would run the browser's whole-window cross-fade on every
 * navigation, so there the pages cut.
 */
export function pagesViewTransition():
  | { readonly defaultViewTransition: { readonly types: typeof pageTransitionTypes } }
  | Record<string, never> {
  const typed =
    typeof document !== "undefined" &&
    "startViewTransition" in document &&
    typeof CSS !== "undefined" &&
    CSS.supports("selector(:active-view-transition-type(a))");
  return typed ? { defaultViewTransition: { types: pageTransitionTypes } } : {};
}
