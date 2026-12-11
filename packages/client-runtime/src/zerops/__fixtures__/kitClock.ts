/**
 * The kit's reference clock, 08:27 in Europe/Prague on 2026-11-29: every design state and the
 * cases drawing one read the same time.
 *
 * @module zerops/__fixtures__/kitClock
 */
import * as DateTime from "effect/DateTime";

export const NOW = DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-29T07:27:00Z"));

export const minutesAgo = (minutes: number): string =>
  DateTime.formatIso(DateTime.makeUnsafe(NOW - minutes * 60_000));
