import type {
  AddressPlace,
  AppAddress,
  PreviewSleep,
  VersionsFrom,
} from "@t3tools/client-runtime/data/projections/place";
import {
  addressAtUrl,
  addressCopy,
  firstAddress,
  servesCopy,
  type AddressCopy,
} from "@t3tools/client-runtime/zerops/addressFirst";
import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { mateStoppedWords } from "@t3tools/client-runtime/zerops/mateWord";
import type { CopyFollow } from "@t3tools/client-runtime/zerops/changeSites";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";

/**
 * One version the Mate bar switches to: a place's version, a Mate's Draft or Preview, a run, each
 * with every address it answers at (a Stage's app and its api).
 */
export interface BrowserVersion {
  readonly key: string;
  /** Its tab's name, without the host a tab adds where several addresses share one name. */
  readonly label: string;
  readonly place: AddressPlace;
  readonly addresses: ReadonlyArray<AppAddress>;
}

const versionKey = (address: AppAddress) =>
  JSON.stringify([
    address.kind,
    address.environmentId ?? address.projectId ?? null,
    address.mate?.projectId ?? null,
    address.change?.number ?? null,
  ]);

/** `appAddresses` names a tab by its route after its version where several share the version's name. */
const versionLabel = ({ tab, key }: AppAddress) => {
  const suffix = ` · ${key}`;
  return tab.endsWith(suffix) ? tab.slice(0, -suffix.length) : tab;
};

/**
 * The listed addresses as versions (open, or a preview or Draft its Mate wakes, `listed`), in the
 * addresses' own order (the ladder's, the reader's Mates first).
 */
export function browserVersions(
  addresses: ReadonlyArray<AppAddress>,
): ReadonlyArray<BrowserVersion> {
  const versions = new Map<string, { -readonly [K in keyof BrowserVersion]: BrowserVersion[K] }>();
  for (const address of addresses) {
    if (!address.listed) continue;
    const key = versionKey(address);
    const version = versions.get(key);
    if (version === undefined)
      versions.set(key, {
        key,
        label: versionLabel(address),
        place: address.place,
        addresses: [address],
      });
    else version.addresses = [...version.addresses, address];
  }
  return [...versions.values()];
}

export function browserAddressChoices(
  versions: ReadonlyArray<BrowserVersion>,
  shown: AppAddress | undefined,
) {
  const choices = versions.flatMap((version) =>
    version.addresses.map((address) => ({ version, address, current: address.key === shown?.key })),
  );
  return shown === undefined || choices.some(({ current }) => !current)
    ? ({ kind: "menu", choices } as const)
    : ({ kind: "single", address: shown } as const);
}

/** The version an address answers for. */
export function versionOf(
  versions: ReadonlyArray<BrowserVersion>,
  address: AppAddress,
): BrowserVersion | undefined {
  return versions.find(({ key }) => key === versionKey(address));
}

export type BrowserView =
  | {
      readonly kind: "target";
      readonly target: AppAddress;
      /** Followed from the Draft copy it was opened on (`copyFollow`): it keeps that page here. */
      readonly followed?: true;
    }
  /** A preview or Draft its Mate wakes, asleep or waking: shown where its page would load, woken by a press. */
  | { readonly kind: "asleep"; readonly target: AppAddress & { readonly sleep: PreviewSleep } }
  /** Nothing serves at an address: why, and the address where the browser lists it. */
  | { readonly kind: "closed-address"; readonly message: string; readonly target?: AppAddress }
  /** The Draft it was opened on runs nowhere to show now: its title stays, and where it went. */
  | {
      readonly kind: "draft-away";
      readonly number: number;
      readonly where: Exclude<CopyFollow["kind"], "runs">;
    }
  /** Production, which opens only at its own address in a new tab (`framedPlace`). */
  | { readonly kind: "own-tab"; readonly target: AppAddress }
  /** Opened on no host where no address stands first for it (`firstAddress`): the person picks one. */
  | { readonly kind: "pick" }
  | { readonly kind: "reading" | "empty" | "unavailable" };

/**
 * The copy of a Draft the browser was opened on (`linkOpening`), its dev copy or its Preview: its
 * change, for a pooled copy that copy's acquisition, and the part it served, which the browser
 * follows once the copy is gone.
 */
export type BrowserCopy = AddressCopy;

/**
 * The copy a browser tab is on: the one it was opened on, else the one its address serves
 * (`addressCopy`), which the tab keeps from then on (`keepCopy`). The one place every opener's tab
 * gets its copy, so a tab on a Draft's copy or Preview follows that Draft whoever opened it: a link
 * in the conversation, a tile on a sheet outside it, a crew copy or an answer's Try line.
 */
export function tabCopy(
  browser: { readonly url?: string; readonly copy?: BrowserCopy },
  addresses: ReadonlyArray<AppAddress> | undefined,
): BrowserCopy | undefined {
  if (browser.copy !== undefined) return browser.copy;
  if (browser.url === undefined || addresses === undefined) return undefined;
  const address = addressAtUrl(addresses, browser.url);
  return address === undefined ? undefined : addressCopy(address);
}

/**
 * What the browser says over a page whose place builds a newer version (`AppAddress.building`):
 * the page is the version before, never a final one, until the build ends; nothing otherwise.
 */
export function browserBuilding(view: BrowserView): string | undefined {
  return view.kind === "target" && view.target.building === true
    ? BROWSER_BUILDING_WORDS
    : undefined;
}

export const BROWSER_BUILDING_WORDS =
  "Updating: this is the previous version until the new one is built.";

/** What the browser says after a Draft's title where nothing of it runs to show (`draft-away`). */
export const DRAFT_AWAY_WORDS = {
  checking: "is being checked: its Preview opens here once it is built.",
  failed: "didn’t pass its check: nothing of it runs to show.",
  merged: "is merged: it opens here once its Mate's app runs it.",
  closed: "was closed: nothing of it runs any more.",
  gone: "isn’t running anywhere to show right now.",
} as const satisfies Record<Exclude<CopyFollow["kind"], "runs">, string>;

/**
 * Whether an address that serves nothing now ran before: its Mate or its part stopped. Every other
 * one is said with "yet" (`closedAddressMessage`), nothing of it having run there.
 */
export const closedAddressRan = (address: AppAddress): boolean =>
  address.mate?.stopped === true || address.answers === "stopping" || address.answers === "stopped";

function closedAddressMessage(address: AppAddress): string {
  // Its Mate stopped, nothing of it serves or wakes until the Mate starts: said of the Mate.
  if (address.mate?.stopped === true) return `${mateStoppedWords(address.mate.name)}.`;
  if (closedAddressRan(address)) return `${address.tab} is ${address.answers}.`;
  if (address.state !== "live") return `${address.key} isn’t answering yet.`;
  if (address.kind === "preview" && address.mate !== undefined) {
    const detail = address.line.slice(1).join(" · ");
    const subject = `Nothing runs on ${address.mate.name}'s Preview yet`;
    return detail === "" ? `${subject}.` : `${subject}: ${detail}.`;
  }
  return `Nothing runs at ${address.key} yet.`;
}

/**
 * A routed address whose Mate, not stopped, can't say whether it serves: an app started in the
 * service by hand, which no report holds. Only the page itself can tell, so the browser shows it.
 */
const pageTells = (address: AppAddress): boolean =>
  address.state === "live" &&
  address.answers === "unknown" &&
  address.sleep === undefined &&
  address.mate?.stopped !== true;

/** What the browser shows of one of its addresses: its page, its wake, or why nothing runs there. */
function addressView(address: AppAddress): BrowserView {
  if (address.open || pageTells(address)) return { kind: "target", target: address };
  const { sleep } = address;
  return sleep === undefined
    ? { kind: "closed-address", message: closedAddressMessage(address), target: address }
    : { kind: "asleep", target: { ...address, sleep } };
}

/**
 * Where a browser opened on a Draft's copy goes once its host no longer serves that copy (another
 * change, the same change anew, or nothing): where the Draft's part runs now (`copyFollow`, its
 * next copy, its Preview, its Mate's main preview once merged), never what answers at the old host;
 * where nothing of it runs to show, its title and where it went.
 */
function followedView(
  addresses: ReadonlyArray<AppAddress>,
  read: AppAddressesRead,
  copy: BrowserCopy,
  follow: CopyFollow | undefined,
): BrowserView {
  if (follow === undefined) return { kind: "reading" };
  const away = (where: Exclude<CopyFollow["kind"], "runs">): BrowserView => ({
    kind: "draft-away",
    number: copy.number,
    where,
  });
  if (follow.kind !== "runs") {
    // HQ's runs may lack a copy the Mate itself reports: its address then names the change.
    const held =
      follow.kind === "gone"
        ? addresses.filter(
            ({ kind, change }) =>
              kind === "draft" &&
              change?.number === copy.number &&
              (copy.part === undefined || change.part === copy.part),
          )
        : [];
    const target = held.find(({ open }) => open) ?? held.find(({ sleep }) => sleep !== undefined);
    if (target === undefined) return away(follow.kind);
    const view = addressView(target);
    return view.kind === "target" ? { ...view, followed: true } : view;
  }
  const address = addressAtUrl(addresses, follow.url);
  if (address === undefined && read === "reading") return { kind: "reading" };
  if (address === undefined || !framedPlace(address.place)) return away("gone");
  // A dev copy no Draft holds stays so until one takes it, which need not be this one.
  if (address.kind === "dev" && address.change === undefined && read === "ready")
    return away("gone");
  // The lease can change before HQ updates its runs. After a merge, main has no change number.
  if (address.kind !== "main" && address.change?.number !== copy.number) return { kind: "reading" };
  const view = addressView(address);
  return view.kind === "target" ? { ...view, followed: true } : view;
}

/**
 * What the browser shows for the URL it was opened on: that address, why it shows nothing (also
 * where nothing it lists runs there any more), that Production opens only in its own tab
 * (`framedPlace`), or, opened on none, the first address for where it was opened from (`firstAddress`); with none first,
 * the person picks one of the addresses its bar lists (`browserVersions`). Opened on a Draft's copy
 * (`copy`) its host no longer serves, it follows the Draft (`followedView`, by `follow`).
 */
export function browserView(
  addresses: ReadonlyArray<AppAddress>,
  url: string | undefined,
  read: AppAddressesRead,
  from: VersionsFrom,
  copy?: BrowserCopy,
  follow?: CopyFollow,
): BrowserView {
  if (read === "unavailable") return { kind: "unavailable" };
  const explicit = url === undefined ? undefined : addressAtUrl(addresses, url);
  if (copy !== undefined && (explicit === undefined || !servesCopy(explicit, copy)))
    return followedView(addresses, read, copy, follow);
  if (explicit !== undefined)
    return framedPlace(explicit.place)
      ? addressView(explicit)
      : { kind: "own-tab", target: explicit };
  const framed = addresses.filter(({ place }) => framedPlace(place));
  const target = url === undefined ? firstAddress(framed, from) : undefined;
  if (target !== undefined) return { kind: "target", target };
  if (read === "reading") return { kind: "reading" };
  // Every press opens beside the chat only what the browser shows (`browserShows`): a host it was
  // opened on and no longer lists, once all are read, ran something that ended (a merged change's
  // Preview), never an address of elsewhere.
  if (url !== undefined)
    return { kind: "closed-address", message: `Nothing runs at ${new URL(url).hostname} now.` };
  return { kind: addresses.some(({ listed }) => listed) ? "pick" : "empty" };
}

/**
 * The page the browser shows at its address: the one it was opened on, a followed Draft's at where
 * it runs now, else the address's own.
 */
export function shownPage(view: BrowserView, url: string | undefined): string | undefined {
  if (view.kind !== "target" && view.kind !== "asleep") return undefined;
  const { target } = view;
  if (url === undefined) return target.url;
  if (view.kind === "target" && view.followed === true) {
    const page = new URL(url);
    return new URL(`${page.pathname}${page.search}${page.hash}`, target.url).href;
  }
  return addressAtUrl([target], url) === undefined ? target.url : url;
}

/**
 * Whether the browser opened on `url` shows that address: its page, or its wake where its Mate
 * wakes it (`addressView`), never Production's (`framedPlace`). The one rule every press that offers to open an address beside the
 * chat follows; an address it would not show opens in a new tab instead.
 */
export function browserShows(addresses: ReadonlyArray<AppAddress>, url: string): boolean {
  const address = addressAtUrl(addresses, url);
  return (
    address !== undefined &&
    framedPlace(address.place) &&
    addressView(address).kind !== "closed-address"
  );
}

/** How long an asleep address may stay asleep after a wake HQ took before the browser says so. */
export const WAKE_WAIT_MS = 60_000;

/** Where a person's wake of the shown asleep address stands. */
export type WakePress =
  | { readonly kind: "none" }
  /** Sent, or taken by HQ; `late` once it is still asleep `WAKE_WAIT_MS` after HQ took it. */
  | { readonly kind: "sent"; readonly late: boolean }
  | { readonly kind: "refused"; readonly reason: string };

/**
 * What the browser shows of a preview or Draft its Mate wakes, by its run (`sleep`) and the press:
 * the page once it runs; Waking… while its run says so, whoever woke it; otherwise a refusal in
 * HQ's words, asleep until the person presses Wake it (showing it wakes nothing), Waking… while
 * the sent wake has its time, and that it has not woken yet past it. A refusal and a late wake are
 * tried again by hand. Waking… says how long the wake has taken (`waited`, ms since it was sent or
 * first seen waking), counting on into zcp's page.
 */
export function previewWakeView(
  sleep: PreviewSleep | undefined,
  press: WakePress,
  waited?: number,
):
  | { readonly kind: "open" | "asleep" | "late" }
  | { readonly kind: "waking"; readonly elapsed: string | undefined }
  | { readonly kind: "refused"; readonly reason: string } {
  const waking = {
    kind: "waking",
    elapsed: waited === undefined ? undefined : wakeElapsed(waited),
  } as const;
  if (sleep === undefined) return { kind: "open" };
  if (sleep === "waking") return waking;
  if (press.kind === "refused") return press;
  if (press.kind === "none") return { kind: "asleep" };
  return press.late ? { kind: "late" } : waking;
}

/**
 * How long a wake has taken, in the form zcp's starting page counts on once the container runs
 * (devsup `elapsedText`), so a person reads one count from asleep to the page: "40 s so far",
 * "4 min 5 s so far".
 */
export function wakeElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return seconds < 60
    ? `${seconds} s so far`
    : `${Math.floor(seconds / 60)} min ${seconds % 60} s so far`;
}

/** The widths a person tries the site at, narrowest first: a phone's, a tablet's, a desktop's. */
export const DEVICE_WIDTHS = {
  phone: 390,
  tablet: 768,
  desktop: 1024,
} as const satisfies Record<string, number>;

export type DeviceWidth = keyof typeof DEVICE_WIDTHS;

/**
 * The widths a frame `room` px wide shows at their real size, narrowest first. The widest of them
 * is the room itself, so fewer than two leave nothing to choose: a side panel narrower than a
 * tablet offers none.
 */
export function deviceWidthsFor(room: number): ReadonlyArray<DeviceWidth> {
  const fits = (Object.keys(DEVICE_WIDTHS) as DeviceWidth[]).filter(
    (each) => DEVICE_WIDTHS[each] <= room,
  );
  return fits.length < 2 ? [] : fits;
}
