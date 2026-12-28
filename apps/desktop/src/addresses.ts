/**
 * Where an address the page asks for opens. The window holds our web alone; signing in, with the
 * pages of the services it goes through, is a window of its own; everything else is the browser's.
 */
export interface Places {
  readonly web: string;
  /** Zerops HQ, where people sign in. */
  readonly zeropsHq: string;
  /** Mate HQ, where GitHub sends a person back after they connect it. */
  readonly mateHq: string;
}

export const PRODUCTION: Places = {
  web: "https://mate.zerops.io",
  zeropsHq: "https://hq.zerops.io",
  mateHq: "https://mate-hq.zerops.io",
};

/** The services Zerops signs in with, and the accounts GitHub and GitLab themselves sign in with. */
const SIGN_IN_ORIGINS: ReadonlySet<string> = new Set([
  "https://github.com",
  "https://gitlab.com",
  "https://accounts.google.com",
  "https://appleid.apple.com",
]);

export type Door = "app" | "sign-in" | "browser" | "nowhere";

function parse(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function outside(url: URL): Door {
  return url.protocol === "https:" || url.protocol === "http:" || url.protocol === "mailto:"
    ? "browser"
    : "nowhere";
}

/** An editor's link to a file on a Mate, which the web offers as a browser would open it. */
function isEditorLink(url: URL): boolean {
  if (url.username !== "" || url.password !== "") return false;
  if (url.protocol === "zed:") return url.host === "ssh";
  return (
    /^(vscode|vscode-insiders|vscodium|cursor|windsurf):$/u.test(url.protocol) &&
    url.host === "vscode-remote" &&
    url.pathname.startsWith("/ssh-remote+")
  );
}

/** A page asks for another window: a link with a target, or `window.open`. */
export function doorOfNewWindow(raw: string, { web, zeropsHq }: Places): Door {
  const url = parse(raw);
  if (url === null) return "nowhere";
  if (url.origin === web) return "app";
  if (url.origin === zeropsHq && url.pathname.startsWith("/embed/")) return "sign-in";
  return outside(url);
}

/**
 * The window's own page asks to go elsewhere. The trips our web makes in place, to HQ and GitHub
 * to connect a repository, take a sign-in window, which hands the way back to the window.
 */
export function doorOfNavigation(raw: string, { web, zeropsHq, mateHq }: Places): Door {
  const url = parse(raw);
  if (url === null) return "nowhere";
  if (url.origin === web) return "app";
  if ([zeropsHq, mateHq, "https://github.com"].includes(url.origin)) return "sign-in";
  return isEditorLink(url) ? "browser" : outside(url);
}

/** A sign-in window's page asks to go elsewhere: `app` is the way back. */
export function doorOfSignIn(raw: string, { web, zeropsHq, mateHq }: Places): Door {
  const url = parse(raw);
  if (url === null) return "nowhere";
  if (url.origin === web) return "app";
  if ([zeropsHq, mateHq].includes(url.origin) || SIGN_IN_ORIGINS.has(url.origin)) return "sign-in";
  return outside(url);
}

/** What our web may ask of the Mac; a page framed in it may only copy and fill the screen. */
const WEB_PERMISSIONS: ReadonlySet<string> = new Set([
  "clipboard-read",
  "clipboard-sanitized-write",
  "fullscreen",
  "notifications",
  "persistent-storage",
  "pointerLock",
]);
const FRAMED_PERMISSIONS: ReadonlySet<string> = new Set([
  "clipboard-sanitized-write",
  "fullscreen",
]);

export function mayUse(input: {
  readonly permission: string;
  readonly origin: string;
  readonly web: string;
  readonly media: ReadonlyArray<string>;
}): boolean {
  const ours = parse(input.origin)?.origin === input.web;
  if (input.permission === "media")
    return ours && input.media.length > 0 && input.media.every((kind) => kind === "audio");
  return (ours ? WEB_PERMISSIONS : FRAMED_PERMISSIONS).has(input.permission);
}
