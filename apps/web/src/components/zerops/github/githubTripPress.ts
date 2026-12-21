/**
 * A trip to GitHub pressed on an origin card's sheet, kept in the browser for the signed-in account
 * (D2: no stored state in HQ): the pick it was pressed for (on GitHub, or in Mate for a private
 * repository the app must see first, D7) and the card's address to come back to. Back with the
 * return mark and this record, the sheet carries the pick out by itself (D1), so a return address
 * alone never connects anything; Settings › Automation, where GitHub's Configure page lands, links
 * back to the card. It lives 15 minutes, as HQ's trip does; a later approval costs one press.
 * `address` is `originSheetMark`'s.
 */
import * as Schema from "effect/Schema";

import { storedValue } from "~/lib/storedState";

const ORIGIN_TRIP_LIFE = 15 * 60_000;
const Pick = Schema.Literals(["connected", "declined"]);
const originTrip = storedValue(
  "mate:origin-trip",
  Schema.NullOr(
    Schema.Struct({ address: Schema.String, at: Schema.Number, pick: Pick, back: Schema.String }),
  ),
  null,
);

export type OriginTripPick = typeof Pick.Type;

export function markOriginTrip(
  address: string,
  pick: OriginTripPick,
  back: string,
  now = Date.now(),
): void {
  originTrip.write({ address, at: now, pick, back });
}

const fresh = (at: number, now: number) => now >= at && now - at <= ORIGIN_TRIP_LIFE;

/** The pick a trip for `address` was pressed for in the last 15 minutes; the record goes as read. */
export function takeOriginTrip(address: string, now = Date.now()): OriginTripPick | null {
  const trip = originTrip.read();
  if (trip === null || trip.address !== address) return null;
  originTrip.write(null);
  return fresh(trip.at, now) ? trip.pick : null;
}

/** The card a trip of the last 15 minutes left from, to link back to; the record stays. */
export function originTripBack(now = Date.now()): string | null {
  const trip = originTrip.read();
  return trip !== null && fresh(trip.at, now) ? trip.back : null;
}
