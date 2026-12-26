/** The vault's own words, said alike on its page, in its editors and on a release's missing value. */
export const SHARED_NAME = "Shared vault";

/** An app's own vault by its hostname, or the shared one where no app holds it alone. */
export const appVaultName = (hostname: string | null): string =>
  hostname === null ? SHARED_NAME : `${hostname} vault`;

/** Who sees a hidden value again: Zerops shows it to a person allowed to see secrets. */
export const HIDDEN_READERS = "only people allowed to see secrets can show it";

/** Whether a vault's row holds a value. A hidden one always counts: Mate never reads it. */
export const holdsValue = <
  Row extends { readonly sensitive: boolean; readonly value: string | null },
>(
  row: Row | null,
): row is Row => row !== null && (row.sensitive || (row.value ?? "") !== "");
