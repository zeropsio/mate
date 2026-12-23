/**
 * Which running copy of the app a design's live page shows, and what it can say when none serves.
 * A live page names a service and a path, never an address: the address is the one this
 * conversation's browser would open for that service now, its Draft's copy first.
 */
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import type { Box, DesignManifest, LiveScreen } from "@t3tools/shared/design/model";

/** A part by the name its copies share: `app` for `appdev`, `apppool`, `appstage`. */
export function serviceOf(part: string): string {
  const suffix = ["stage", "pool", "dev"].find(
    (candidate) => part.length > candidate.length && part.endsWith(candidate),
  );
  return suffix === undefined ? part : part.slice(0, -suffix.length);
}

const servesService = (address: AppAddress, service: string): boolean => {
  const part = address.change?.part ?? address.part;
  return part !== undefined && serviceOf(part) === service;
};

/**
 * The copies a conversation shows a service at, in the order it prefers them: its own Draft, its
 * Mate's preview, its Mate's dev copy, its Mate's merged app, then Stage.
 */
function preference(address: AppAddress, from: VersionsFrom): number {
  const own = from.kind === "conversation" && address.mate?.projectId === from.mateProjectId;
  if (from.kind === "conversation" && address.host === from.draftHost) return 0;
  if (own && address.kind === "draft") return 1;
  if (own && address.kind === "preview") return 2;
  if (own && address.kind === "dev") return 3;
  if (own && address.kind === "main") return 4;
  if (address.place === "stage") return 5;
  return Number.POSITIVE_INFINITY;
}

/** Where a live page stands now. */
export type LiveAt =
  | { readonly kind: "open"; readonly address: AppAddress; readonly url: string }
  | {
      readonly kind: "asleep";
      readonly address: AppAddress & { readonly sleep: NonNullable<AppAddress["sleep"]> };
    }
  | { readonly kind: "stopped"; readonly mate: string }
  | { readonly kind: "none" };

/** The page at `path` of an address: `/` is the address's own page, any other its origin's path. */
export function pageUrl(base: string, path: string): string {
  if (path === "/" || path === "") return base;
  return new URL(path.startsWith("/") ? path : `/${path}`, new URL(base).origin).href;
}

/** The copy of `service` this conversation shows, and how it stands. */
export function liveAt(
  addresses: ReadonlyArray<AppAddress>,
  from: VersionsFrom,
  service: string,
  path: string,
): LiveAt {
  const candidates = addresses
    .filter((address) => servesService(address, service) && preference(address, from) < Infinity)
    .toSorted((a, b) => preference(a, from) - preference(b, from));
  const open = candidates.find((address) => address.open);
  if (open !== undefined) return { kind: "open", address: open, url: pageUrl(open.url, path) };
  const asleep = candidates.find(
    (address): address is AppAddress & { sleep: NonNullable<AppAddress["sleep"]> } =>
      address.sleep !== undefined,
  );
  if (asleep !== undefined) return { kind: "asleep", address: asleep };
  const stopped = candidates.find((address) => address.mate?.stopped === true);
  if (stopped?.mate !== undefined) return { kind: "stopped", mate: stopped.mate.name };
  return { kind: "none" };
}

/** A service the conversation can put on the canvas, with where it opens now. */
export interface AppService {
  readonly service: string;
  /** Its address's own name, as the browser's tab says it. */
  readonly tab: string;
  readonly at: LiveAt;
}

/** Every service the conversation shows, each at the copy it prefers, by name. */
export function appServices(
  addresses: ReadonlyArray<AppAddress>,
  from: VersionsFrom,
): ReadonlyArray<AppService> {
  const services = new Set<string>();
  for (const address of addresses) {
    const part = address.change?.part ?? address.part;
    if (part !== undefined && preference(address, from) < Infinity) services.add(serviceOf(part));
  }
  return [...services]
    .toSorted((a, b) => a.localeCompare(b))
    .map((service) => {
      const at = liveAt(addresses, from, service, "/");
      return {
        service,
        tab: at.kind === "open" || at.kind === "asleep" ? at.address.tab : service,
        at,
      };
    });
}

/** The widths a live page is tried at, with a height a screen of that size shows. */
export const LIVE_SIZES = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 834, height: 1194 },
  phone: { width: 390, height: 844 },
} as const;
export type LiveSize = keyof typeof LIVE_SIZES;

export const liveSizeOf = (page: Pick<LiveScreen, "width">): LiveSize =>
  page.width <= LIVE_SIZES.phone.width
    ? "phone"
    : page.width <= LIVE_SIZES.tablet.width
      ? "tablet"
      : "desktop";

/** The space between a screen and the page built from it, and above a new page. */
export const LIVE_GAP = 120;

/**
 * Where a live page stands: under the screen it was built from (moving with it), so a row of screens
 * keeps its order; else its own place. A screen that is gone leaves it at its own place.
 */
export function livePageBox(page: LiveScreen, screens: ReadonlyMap<string, Box>): Box {
  const screen = page.screen === null ? undefined : screens.get(page.screen);
  if (screen === undefined) return page;
  return {
    x: screen.x,
    y: screen.y + screen.height + LIVE_GAP,
    width: page.width,
    height: page.height,
  };
}

/** A new unpaired page's place: in a row under everything on the canvas. */
export function newLivePlace(
  manifest: DesignManifest,
  screens: ReadonlyMap<string, Box>,
): { readonly x: number; readonly y: number } {
  const boxes = [...screens.values(), ...manifest.live.map((page) => livePageBox(page, screens))];
  if (boxes.length === 0) return { x: 0, y: 0 };
  const left = Math.min(...boxes.map((box) => box.x));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: bottom + LIVE_GAP };
}
