#!/bin/sh
# Builds tools.tgz: the small programs the connector runs as its children on a Mac, so nobody needs
# Apple's developer tools. Run it on a Mac when one of them changes, with
# MATE_CONNECTOR_KEY as `build.sh` has it. They stay outside the app, so a new one costs nobody a permission.
set -eu
key="${MATE_CONNECTOR_KEY:-}"
if [ ! -f "$key/key.pem" ] || [ ! -f "$key/certificate.pem" ]; then
  echo "Nothing built: MATE_CONNECTOR_KEY has to name the folder with key.pem and certificate.pem." >&2
  exit 1
fi
unset SDKROOT
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
keys="$work/build.keychain-db"
trap 'security delete-keychain "$keys" 2>/dev/null; rm -rf "$work"' EXIT
mkdir -p "$work/tools"

xcrun --sdk macosx clang -Os -Wall -Wextra -Werror -arch arm64 -arch x86_64 -mmacosx-version-min=13.5 \
  -framework ApplicationServices -o "$work/tools/permissions" "$here/permissions.c"
xcrun --sdk macosx clang -Os -Wall -Wextra -Werror -arch arm64 -arch x86_64 -mmacosx-version-min=13.5 \
  -sectcreate __TEXT __info_plist "$here/own.plist" -o "$work/tools/Zerops Mate" "$here/own.c"
for arch in arm64 x86_64; do
  for tool in window-stream sign app-hands; do
    xcrun --sdk macosx swiftc -O -target "$arch-apple-macos13.5" -o "$work/$tool-$arch" "$here/$tool.swift"
  done
done
for tool in window-stream sign app-hands; do
  lipo -create "$work/$tool-arm64" "$work/$tool-x86_64" -output "$work/tools/$tool"
done

ours="$(sed -n 's/^export const OUR_CERTIFICATE = "\([0-9a-f]\{40\}\)";$/\1/p' "$here/../host/macApp.ts")"
[ -n "$ours" ]
# A keychain for this build alone: the key goes into none of the person's own.
pass="$(uuidgen)"
security create-keychain -p "$pass" "$keys"
security import "$key/key.pem" -k "$keys" -T /usr/bin/codesign >/dev/null
security import "$key/certificate.pem" -k "$keys" >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pass" "$keys" >/dev/null
for tool in permissions "Zerops Mate" window-stream sign app-hands; do
  strip -x "$work/tools/$tool"
  codesign --force --sign "$ours" --keychain "$keys" --options runtime --timestamp=none "$work/tools/$tool"
  codesign --verify --strict -R "=certificate leaf = H\"$ours\"" "$work/tools/$tool"
done
COPYFILE_DISABLE=1 tar --uid 0 --gid 0 --uname "" --gname "" -czf "$here/tools.tgz" -C "$work/tools" .
