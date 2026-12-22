/**
 * Which state the Data place stands in before a database is open: one answer per outcome of the
 * console's listing, so a first read that fails never reads forever. Pure.
 */

/** One data service as the list draws it; the shape the picker's rows hold. */
export interface DataPickerRow {
  readonly hostname: string;
}

export type DataPickerStateOf<Row extends DataPickerRow> =
  | { readonly kind: "reading" }
  | { readonly kind: "failed"; readonly reason: string | undefined }
  | { readonly kind: "none" }
  | { readonly kind: "listed"; readonly rows: ReadonlyArray<Row> };

export function dataPickerState<Row extends DataPickerRow>(input: {
  /** The console said it cannot open, with its reason where it gave one. */
  readonly unavailable: { readonly reason: string | undefined } | null;
  /** The console's listing; `null` until it answered. */
  readonly listed: ReadonlyArray<Row> | null;
  /** The listing's own read failed: its words. */
  readonly listingFailed: string | undefined;
  /** Zerops' own data services, standing in while the console has not listed them. */
  readonly standIn: ReadonlyArray<Row>;
}): DataPickerStateOf<Row> {
  const { unavailable, listed, listingFailed, standIn } = input;
  if (unavailable !== null) return { kind: "failed", reason: unavailable.reason };
  if (listed === null) {
    if (listingFailed !== undefined) return { kind: "failed", reason: listingFailed };
    return standIn.length > 0 ? { kind: "listed", rows: standIn } : { kind: "reading" };
  }
  return listed.length === 0 ? { kind: "none" } : { kind: "listed", rows: listed };
}
