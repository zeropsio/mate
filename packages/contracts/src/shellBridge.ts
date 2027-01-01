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
  /** This device's own notifications, which ring with the app closed. */
  readonly bell?: ShellBell;
  /** While held, the swipe from the left edge leaves the page where it is and calls `onBack`. */
  readonly holdBack?: (held: boolean) => Promise<void>;
  /** Calls back at each such swipe; returns the way to stop. */
  readonly onBack?: (listener: () => void) => () => void;
}

export interface ShellBell {
  /** The app's id at the service that delivers them: they reach it only from a sender that names the same. */
  readonly app: string;
  /** What the person said to the system's question, asking nothing. */
  readonly permission: () => Promise<"default" | "granted" | "denied">;
  /** Asks the person where the system never asked them; their answer. */
  readonly ask: () => Promise<"default" | "granted" | "denied">;
  /** Whether this device takes notifications now. */
  readonly on: () => Promise<boolean>;
  /** Has the device take them; the https address a sender sends to, `null` where the system gave none. */
  readonly turnOn: () => Promise<string | null>;
  /** The device takes none from then on, whoever still sends them. */
  readonly turnOff: () => Promise<void>;
  /** What the pressed notification was sent with, handed over once; `null` where none was pressed. */
  readonly takePressed: () => Promise<unknown>;
  /** Calls back at each press while the page is open; returns the way to stop. */
  readonly onPressed: (listener: () => void) => () => void;
  /**
   * Asks as a notification comes while the app is open whether it stays quiet: its `conversation`
   * (`<environment>/<thread>`, or `crew/<project>`), empty where it speaks of none or a window of the
   * app's own hides the page. Returns the way to stop.
   */
  readonly onRinging?: (quiet: (conversation: string) => boolean) => () => void;
}

export interface SharedFile {
  readonly name: string;
  /** Its MIME type; empty where the app does not know it. */
  readonly type: string;
  readonly base64: string;
  /** The app could not read it: `base64` is empty. */
  readonly unreadable?: true;
}
