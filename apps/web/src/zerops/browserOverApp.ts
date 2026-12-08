import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import { create } from "zustand";

/**
 * The application's browser opened full screen over the app, in this window, where no conversation
 * has a side panel for it (Settings, the Board). It shows one address of `groupId`'s application,
 * or its first one where it opened on none; its Mate bar switches the shown address in place.
 */
export interface BrowserOverApp {
  readonly groupId: string;
  readonly url?: string;
}

interface BrowserOverAppState {
  readonly shown: BrowserOverApp | null;
  readonly open: (groupId: string, url?: string) => void;
  readonly close: () => void;
}

export const useBrowserOverApp = create<BrowserOverAppState>()((set) => ({
  shown: null,
  open: (groupId, url) =>
    set({ shown: url === undefined || !isBrowsableUrl(url) ? { groupId } : { groupId, url } }),
  close: () => set({ shown: null }),
}));

/** Opens an application's address in the browser over the app. */
export function openBrowserOverApp(groupId: string, url?: string) {
  useBrowserOverApp.getState().open(groupId, url);
}
