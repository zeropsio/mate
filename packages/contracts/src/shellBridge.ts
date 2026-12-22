/**
 * What the iPhone app around the web can do for the page beyond a browser:
 * `window.mateShell`, there only in the app's own window and only on our own address.
 *
 * Every member is optional: an app older than the web lacks the newer ones, and a page in a
 * browser has none. A member is added, never changed.
 */
export interface ShellBridge {
  /** The files a person shared to the app from another one, handed over once. */
  readonly takeShared?: () => Promise<ReadonlyArray<SharedFile>>;
  /** Calls back whenever files were shared while the page is open; returns the way to stop. */
  readonly onShared?: (listener: () => void) => () => void;
}

export interface SharedFile {
  readonly name: string;
  /** Its MIME type; empty where the app does not know it. */
  readonly type: string;
  readonly base64: string;
  /** The app could not read it: `base64` is empty. */
  readonly unreadable?: true;
}
