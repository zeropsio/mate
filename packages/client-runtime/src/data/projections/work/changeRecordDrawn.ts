/**
 * Which of HQ's two records of a change its card stands from. Each is HQ's at its own moment:
 * navigation's row, with the reader's offers, unless the detail's record is newer (`updatedAt`).
 * The card's join (`workReading`) and a Merge's hold read the same answer, so a hold ends only
 * once the record the card draws says what HQ answered. The change's own read stands beside the
 * application's list by the same rule (`hqChangeMetadata`).
 *
 * @module data/projections/work/changeRecordDrawn
 */

/** Navigation's row when the card stands from it; `undefined` when the detail's record is newer. */
export function navigationRowDrawn<Row extends { readonly updatedAt: string }>(
  listed: Row | undefined,
  detail: { readonly updatedAt: string } | undefined,
): Row | undefined {
  if (listed === undefined || detail === undefined) return listed;
  return Date.parse(detail.updatedAt) > Date.parse(listed.updatedAt) ? undefined : listed;
}
