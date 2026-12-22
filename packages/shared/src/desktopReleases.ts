/**
 * Where the desktop app's builds are, the one address its update, its page (`/mac`) and its one-line
 * install (`apps/web/public/install-mac.sh`, held to it by a test) ask: `/latest/download/<file>` and
 * `/download/vX.Y.Z/<file>` under it. get.zerops.io fills it from this repository's `desktop-vX.Y.Z`
 * pre-releases (`apps/desktop/scripts/release.ts`).
 */
export const DESKTOP_RELEASES = "https://get.zerops.io/mate-desktop/releases";

/** The Mac builds' names, the same in every version. */
export const MAC_BUILDS = {
  arm64: "Zerops-Mate-mac-arm64.zip",
  x64: "Zerops-Mate-mac-x64.zip",
} as const;
