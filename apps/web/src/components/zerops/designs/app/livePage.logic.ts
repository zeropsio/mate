/**
 * Which running copy of the app a design's live page shows, and what it can say when none serves.
 * A live page names a service and a path, never an address: the address is the one this
 * conversation's browser would open for that service now, its Draft's copy first.
 */
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import type { LiveScreen } from "@t3tools/shared/design/model";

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
 * Mate's preview, its Mate's dev copy, its Mate's app, then Stage.
 */
function preference(address: AppAddress, from: VersionsFrom): number {
  const own = from.kind === "conversation" && address.mate?.projectId === from.mateProjectId;
  if (from.kind === "conversation" && address.key === from.draftKey) return 0;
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
  /** Its part runs in none of the copies this conversation shows. */
  | { readonly kind: "none" }
  /** No copy the conversation knows is of a part by that name: what it names is not known. */
  | { readonly kind: "unknown" };

/**
 * Which copy of the app a live page shows, as the rest of the product names it: the conversation's
 * Draft (a Mate's dev copy stands at Draft too), a change's Preview, "<Mate>’s app" (the merged code
 * where no Mate is named), Stage, Production. Never the address's own service name.
 */
export function liveCopyWords(
  address: Pick<AppAddress, "kind" | "place" | "change"> & Partial<Pick<AppAddress, "mate">>,
): string {
  const number = address.change?.number;
  if (address.kind === "crew") return "A crewmate's copy";
  if (address.kind === "dev" || address.place === "draft")
    return number === undefined ? "Draft" : `Draft #${String(number)}`;
  if (address.place === "preview")
    return number === undefined ? "Preview" : `Preview #${String(number)}`;
  if (address.place === "main")
    return address.mate === undefined
      ? "The merged code"
      : MAIN_PREVIEW_WORDS.title(address.mate.name);
  return address.place === "stage" ? "Stage" : "Production";
}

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
  // A page may name a copy's own hostname (`appdev`, the copy its Mate looked at): its part.
  const part = serviceOf(service);
  const known = addresses.filter((address) => servesService(address, part));
  if (known.length === 0) return { kind: "unknown" };
  const candidates = known
    .filter((address) => preference(address, from) < Infinity)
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
  /** Which copy of it the conversation shows, in the product's words (`liveCopyWords`). */
  readonly copy: string;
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
        copy: at.kind === "open" || at.kind === "asleep" ? liveCopyWords(at.address) : service,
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

/** An id for a page of the app added by hand to a design's live pages, one it does not use yet. */
export function liveId(taken: ReadonlyArray<string>): string {
  for (let n = 1; ; n += 1) {
    const id = `page-${String(n)}`;
    if (!taken.includes(id)) return id;
  }
}

/** The app's part by its name when the conversation shows exactly one, for an ask to name it. */
export function soleAppService(
  addresses: ReadonlyArray<AppAddress>,
  from: VersionsFrom,
): string | null {
  const services = appServices(addresses, from);
  return services.length === 1 ? services[0]!.service : null;
}

/** A page of another site as its head says it: its host and path, without `www.` or a last `/`. */
export function webPageWords(url: string): string {
  const parsed = URL.parse(url);
  if (parsed === null) return url;
  const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/u, "");
  return `${parsed.hostname.replace(/^www\./u, "")}${path}`;
}

/** Where a live page goes when an address is typed in its line. */
export type TypedPlace =
  | { readonly kind: "path"; readonly path: string }
  | { readonly kind: "web"; readonly url: string };

/**
 * What a typed address means for a page now at `current` (`appOrigin` when it is a page of the
 * app): a path of the app's own origin stays a page of the app, anything else is a page of that
 * site. A bare host gets https; a path alone is of the site the page stands at. Null: not an address.
 */
export function typedPlace(
  text: string,
  current: string | null,
  appOrigin: string | null,
): TypedPlace | null {
  // An address typed or pasted after the field's own "/" is that address, never a path of it.
  const typed = text.trim().replace(/^\/+(?=https?:\/\/|www\.)/iu, "");
  if (typed === "" || /\s/u.test(typed)) return null;
  const href = /^https?:\/\//iu.test(typed)
    ? URL.parse(typed)?.href
    : typed.startsWith("/")
      ? current === null
        ? undefined
        : URL.parse(typed, current)?.href
      : /^[\p{L}\d-]+(?:\.[\p{L}\d-]+)+(?::\d+)?(?:[/?#].*)?$/u.test(typed)
        ? URL.parse(`https://${typed}`)?.href
        : undefined;
  if (href === undefined) return null;
  const url = new URL(href);
  if (appOrigin !== null && url.origin === appOrigin)
    return { kind: "path", path: `${url.pathname}${url.search}${url.hash}` };
  return { kind: "web", url: href };
}
