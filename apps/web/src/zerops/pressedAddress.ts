import { create } from "zustand";

/**
 * The address a person pressed to open, until the browser has it: a sleeping copy opened by its
 * own press wakes on that press, while one merely shown (the browser's first address, its tab
 * switched back to) stays asleep until Wake it (`usePreviewWake`).
 */
const usePressed = create<{ readonly host: string | null }>()(() => ({ host: null }));

/** A press opens this address (`openSite`, `openBrowserOverApp`). */
export function pressAddress(url: string): void {
  usePressed.setState({ host: new URL(url).hostname });
}

/** Whether the address at this host was opened by its own press: said once, then spent. */
export function takePressedAddress(host: string): boolean {
  if (usePressed.getState().host !== host) return false;
  usePressed.setState({ host: null });
  return true;
}

/** The address at this host waits to be opened by its own press. */
export const useAddressPressed = (host: string): boolean =>
  usePressed((state) => state.host === host);
