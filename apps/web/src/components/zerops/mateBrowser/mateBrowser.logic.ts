import type {
  AddressPlace,
  AppAddress,
  PreviewSleep,
  VersionsFrom,
} from "@t3tools/client-runtime/data/projections/place";
import {
  addressAt,
  addressAtUrl,
  firstAddress,
  servesCopy,
  type AddressCopy,
} from "@t3tools/client-runtime/zerops/addressFirst";
import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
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

/** `appAddresses` names a tab by its host after its version where several share the version's name. */
const versionLabel = ({ tab, host }: AppAddress) => {
  const suffix = ` · ${host}`;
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

/** The version an address answers for. */
export function versionOf(
  versions: ReadonlyArray<BrowserVersion>,
  address: AppAddress,
): BrowserVersion | undefined {
  return versions.find(({ key }) => key === versionKey(address));
}

export type BrowserView =
  | { readonly kind: "target"; readonly target: AppAddress }
  /** A preview or Draft its Mate wakes, asleep or waking: shown where its page would load, and woken. */
  | { readonly kind: "asleep"; readonly target: AppAddress & { readonly sleep: PreviewSleep } }
  | { readonly kind: "closed-address"; readonly message: string }
  /** Production, which opens only at its own address in a new tab (`framedPlace`). */
  | { readonly kind: "own-tab"; readonly target: AppAddress }
  /** Opened on no host where no address stands first for it (`firstAddress`): the person picks one. */
  | { readonly kind: "pick" }
  | { readonly kind: "reading" | "empty" | "unavailable" };

/**
 * The Draft copy a link named when it opened the browser (`linkOpening`): its change and, for a
 * pooled copy, that copy's acquisition. A switch shows an address with none.
 */
export type BrowserCopy = AddressCopy;

function closedAddressMessage(address: AppAddress): string {
  if (address.answers === "stopped") return `${address.tab} is stopped.`;
  if (address.state !== "live") return `${address.host} isn’t answering yet.`;
  if (address.kind === "preview" && address.mate !== undefined) {
    const detail = address.line.slice(1).join(" · ");
    const subject = `Nothing runs on ${address.mate.name}'s Preview yet`;
    return detail === "" ? `${subject}.` : `${subject}: ${detail}.`;
  }
  return `Nothing runs at ${address.host} yet.`;
}

const copyGone = (copy: BrowserCopy): BrowserView => ({
  kind: "closed-address",
  message: `Draft #${String(copy.number)} no longer runs here.`,
});

/** What the browser shows of one of its addresses: its page, its wake, or why nothing runs there. */
function addressView(address: AppAddress): BrowserView {
  if (address.open) return { kind: "target", target: address };
  const { sleep } = address;
  return sleep === undefined
    ? { kind: "closed-address", message: closedAddressMessage(address) }
    : { kind: "asleep", target: { ...address, sleep } };
}

/**
 * What the browser shows for the host it was opened on: that address, why it shows nothing (also
 * where nothing it lists runs there any more), that Production opens only in its own tab
 * (`framedPlace`), or, opened on none, the first address for where it was opened from (`firstAddress`); with none first,
 * the person picks one of the addresses its bar lists (`browserVersions`). Opened on a Draft's copy
 * (`copy`) whose host now serves another change, or the same change anew, it says so and shows
 * nothing of what answers there now.
 */
export function browserView(
  addresses: ReadonlyArray<AppAddress>,
  host: string | undefined,
  read: AppAddressesRead,
  from: VersionsFrom,
  copy?: BrowserCopy,
): BrowserView {
  if (read === "unavailable") return { kind: "unavailable" };
  const explicit = host === undefined ? undefined : addressAt(addresses, host);
  if (explicit !== undefined && copy !== undefined && !servesCopy(explicit, copy))
    return copyGone(copy);
  if (explicit !== undefined)
    return framedPlace(explicit.place)
      ? addressView(explicit)
      : { kind: "own-tab", target: explicit };
  const framed = addresses.filter(({ place }) => framedPlace(place));
  const target = host === undefined ? firstAddress(framed, from) : undefined;
  if (target !== undefined) return { kind: "target", target };
  if (read === "reading") return { kind: "reading" };
  // Every press opens beside the chat only what the browser shows (`browserShows`): a host it was
  // opened on and no longer lists, once all are read, ran something that ended (a merged change's
  // Preview, a Draft's released copy), never an address of elsewhere.
  if (host !== undefined)
    return copy !== undefined
      ? copyGone(copy)
      : { kind: "closed-address", message: `Nothing runs at ${host} now.` };
  return { kind: addresses.some(({ listed }) => listed) ? "pick" : "empty" };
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
 * HQ's words, a wake to send, Waking… while the sent one has its time, and that it has not woken
 * yet past it. A refusal and a late wake are tried again by hand. Waking… says how long the wake
 * has taken (`waited`, ms since it was sent or first seen waking), counting on into zcp's page.
 */
export function previewWakeView(
  sleep: PreviewSleep | undefined,
  press: WakePress,
  waited?: number,
):
  | { readonly kind: "open" | "wake" | "late" }
  | { readonly kind: "waking"; readonly elapsed: string | undefined }
  | { readonly kind: "refused"; readonly reason: string } {
  const waking = {
    kind: "waking",
    elapsed: waited === undefined ? undefined : wakeElapsed(waited),
  } as const;
  if (sleep === undefined) return { kind: "open" };
  if (sleep === "waking") return waking;
  if (press.kind === "refused") return press;
  if (press.kind === "none") return { kind: "wake" };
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
