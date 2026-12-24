#!/bin/sh
# Builds connector.tgz, the app the Mac shows as "Zerops Mate Connector". Run it on a Mac, and only when
# the app itself has to change: macOS then asks every person for their permissions again.
set -eu
unset SDKROOT
here="$(cd "$(dirname "$0")" && pwd)"
name="Zerops Mate Connector"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
app="$work/$name.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$work/icon.iconset"

cp "$here/Info.plist" "$app/Contents/Info.plist"
# By its time a Mac knows the newer of two builds (`host/macApp.ts`): each project may bring its own.
plutil -replace CFBundleVersion -string "$(date -u +%Y%m%d%H%M)" "$app/Contents/Info.plist"
xcrun --sdk macosx clang -Os -Wall -Wextra -Werror -arch arm64 -arch x86_64 -mmacosx-version-min=13.5 \
  -o "$app/Contents/MacOS/$name" "$here/launcher.c"
strip "$app/Contents/MacOS/$name"
for size in 16 32 128 256; do
  icon="$here/../../../../../desktop/resources/icon.png"
  sips -z "$size" "$size" "$icon" --out "$work/icon.iconset/icon_${size}x${size}.png" >/dev/null
  sips -z "$((size * 2))" "$((size * 2))" "$icon" --out "$work/icon.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns -o "$app/Contents/Resources/icon.icns" "$work/icon.iconset"

# The hardened runtime keeps DYLD_INSERT_LIBRARIES from loading another program's code into the app.
codesign --force --sign - --options runtime "$app"
codesign --verify --strict "$app"
COPYFILE_DISABLE=1 tar --uid 0 --gid 0 --uname "" --gname "" -czf "$here/connector.tgz" -C "$work" "$name.app"
