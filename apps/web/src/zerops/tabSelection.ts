/**
 * What the browser keeps, as this tab reads it: each tab's own organization, and the account's last
 * one for a new tab. Shared by the app's storage and the page's boot entry, so both open the same.
 */
export const isSelectionKey = (key: string): boolean =>
  key.startsWith("zerops-mate.zerops-selection.");

export const tabStorage: Pick<Storage, "getItem"> = {
  getItem: (key) =>
    (isSelectionKey(key) ? window.sessionStorage.getItem(key) : null) ??
    window.localStorage.getItem(key),
};
