#!/bin/sh
# Builds connector.tgz, the app the Mac shows as "Zerops Mate Connector". Run it on a Mac, when the app
# itself has to change. MATE_CONNECTOR_KEY names the folder with our certificate and its key, which lie
# outside the repository: a Mac keeps a person's permissions only for an app signed with that same one.
set -eu
key="${MATE_CONNECTOR_KEY:-}"
if [ ! -f "$key/key.pem" ] || [ ! -f "$key/certificate.pem" ]; then
  echo "Nothing built: MATE_CONNECTOR_KEY has to name the folder with key.pem and certificate.pem." >&2
  exit 1
fi
unset SDKROOT
here="$(cd "$(dirname "$0")" && pwd)"
name="Zerops Mate Connector"
work="$(mktemp -d)"
keys="$work/build.keychain-db"
trap 'security delete-keychain "$keys" 2>/dev/null; rm -rf "$work"' EXIT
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

ours="$(sed -n 's/^export const OUR_CERTIFICATE = "\([0-9a-f]\{40\}\)";$/\1/p' "$here/../host/macApp.ts")"
[ -n "$ours" ]
# A keychain for this build alone: the key goes into none of the person's own.
pass="$(uuidgen)"
security create-keychain -p "$pass" "$keys"
security import "$key/key.pem" -k "$keys" -T /usr/bin/codesign >/dev/null
security import "$key/certificate.pem" -k "$keys" >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pass" "$keys" >/dev/null
# The hardened runtime keeps DYLD_INSERT_LIBRARIES from loading another program's code into the app.
codesign --force --sign "$ours" --keychain "$keys" --options runtime --timestamp=none "$app"
# The rule each updater holds a new app to (`host/macApp.ts`): another certificate stops here.
codesign --verify --strict -R "=identifier \"io.zerops.mate.connector\" and certificate leaf = H\"$ours\"" "$app"
COPYFILE_DISABLE=1 tar --uid 0 --gid 0 --uname "" --gname "" -czf "$here/connector.tgz" -C "$work" "$name.app"
