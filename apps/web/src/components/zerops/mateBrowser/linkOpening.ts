/**
 * Where a press on a link to one of the application's addresses goes: the destination {place, copy,
 * path}. The place is the address the link's host names; the path is the link's own page, query and
 * fragment, kept as written; the copy is the Draft copy it served (`BrowserCopy`). Every opener of
 * an address beside the conversation passes it whole to the panel's one browser, which draws a Draft
 * as it draws every address (switch, full view, new tab). An address the browser does not show
 * (`browserShows`), Production above all, opens in a new tab at the link as written. Pure.
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { addressAtUrl, addressCopy } from "@t3tools/client-runtime/zerops/addressFirst";

import { browserShows, type BrowserCopy } from "./mateBrowser.logic";

export type LinkOpening =
  | {
      readonly kind: "browser";
      readonly place: AppAddress;
      readonly url: string;
      readonly copy?: BrowserCopy;
    }
  | { readonly kind: "new-tab"; readonly place: AppAddress; readonly url: string };

/** Undefined where the link names no address of the application: it is an ordinary link. */
export function linkOpening(
  addresses: ReadonlyArray<AppAddress>,
  url: string,
): LinkOpening | undefined {
  const place = addressAtUrl(addresses, url);
  if (place === undefined) return undefined;
  if (!browserShows(addresses, url)) return { kind: "new-tab", place, url };
  const copy = addressCopy(place);
  return { kind: "browser", place, url, ...(copy === undefined ? {} : { copy }) };
}
