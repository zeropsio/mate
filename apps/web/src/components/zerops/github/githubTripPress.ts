import * as Schema from "effect/Schema";

import { storedValue } from "~/lib/storedState";

/**
 * A trip to GitHub pressed on an origin card's sheet, kept in the browser for the signed-in account (D2: no
 * stored state in HQ): back with the return mark and this record, the sheet carries out the pick
 * made before leaving (D1), so a return address alone never connects anything. It lives 15 minutes,
 * as HQ's trip does; a later approval costs one press. `address` is `originSheetMark`'s.
 */
const ORIGIN_TRIP_LIFE = 15 * 60_000;
const originTrip = storedValue(
  "mate:origin-trip",
  Schema.NullOr(Schema.Struct({ address: Schema.String, at: Schema.Number })),
  null,
);

export function markOriginTrip(address: string, now = Date.now()): void {
  originTrip.write({ address, at: now });
}

/** Whether a trip for `address` was pressed in the last 15 minutes; the record goes as read. */
export function takeOriginTrip(address: string, now = Date.now()): boolean {
  const trip = originTrip.read();
  if (trip === null || trip.address !== address) return false;
  originTrip.write(null);
  return now >= trip.at && now - trip.at <= ORIGIN_TRIP_LIFE;
}
