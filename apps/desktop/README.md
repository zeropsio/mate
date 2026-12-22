# The Mac app

One window over the hosted web client (`src/addresses.ts` holds what it may load). It bundles no
client and no server: a web release reaches it as it reaches a browser. What the web may ask of the
window is `DesktopBridge` in `packages/contracts/src/ipc.ts`, given to our origin alone.

People install it from [mate.zerops.io/mac](https://mate.zerops.io/mac). It is not signed with an
Apple Developer ID, so a file a browser downloaded has to be allowed in System Settings, one the
install line (`apps/web/public/install-mac.sh`) downloaded does not, and macOS shows no
notifications from it.

## Run it

`vp run --filter @t3tools/desktop start`, with `MATE_DESKTOP_WEB=http://localhost:<port>` for a local
web client. `MATE_DESKTOP_PROFILE` keeps its session in a directory of its own.

## Release it

Release only when the window itself changed. On a Mac, with a version above the last one:

    node apps/desktop/scripts/release.ts 1.0.1

It publishes the pre-release `desktop-v1.0.1` of this repository. Never flag one as a full release:
Mates and HQ read the latest release here for the server package, and GitHub names no pre-release
latest. get.zerops.io copies it and serves the highest version as mate-desktop
(`packages/shared/src/desktopReleases.ts`). An installed app reads `latest.json` there, downloads the
version, checks its sha256 and offers a restart. Its checks run in `.github/workflows/desktop.yml`, beside CI.
