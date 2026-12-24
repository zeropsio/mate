#!/bin/sh
# Builds tools.tgz: the small programs the connector runs as its children on a Mac, so nobody needs
# Apple's developer tools. Run it on a Mac when one of them, or AGENT_DEVICE_VERSION, changes. They
# stay outside the app, so a new one costs nobody a permission.
set -eu
unset SDKROOT
here="$(cd "$(dirname "$0")" && pwd)"
version="$(sed -n 's/^export const AGENT_DEVICE_VERSION = "\(.*\)";$/\1/p' "$here/../host/apps.ts")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/source" "$work/tools"

xcrun --sdk macosx clang -Os -Wall -Wextra -Werror -arch arm64 -arch x86_64 -mmacosx-version-min=13.5 \
  -framework ApplicationServices -o "$work/tools/permissions" "$here/permissions.c"
xcrun --sdk macosx clang -Os -Wall -Wextra -Werror -arch arm64 -arch x86_64 -mmacosx-version-min=13.5 \
  -o "$work/tools/own" "$here/own.c"
for arch in arm64 x86_64; do
  xcrun --sdk macosx swiftc -O -target "$arch-apple-macos13.5" -o "$work/window-stream-$arch" "$here/window-stream.swift"
done
lipo -create "$work/window-stream-arm64" "$work/window-stream-x86_64" -output "$work/tools/window-stream"

# agent-device's own helper, which it would otherwise compile on the person's Mac.
(cd "$work" && npm pack --silent "agent-device@$version" >/dev/null && tar -xzf agent-device-*.tgz -C source)
helper="$(dirname "$(find "$work/source" -path "*macos-helper/Package.swift" -print -quit)")"
(cd "$helper" && xcrun --sdk macosx swift build -c release --arch arm64 --arch x86_64 >/dev/null &&
  cp "$(xcrun --sdk macosx swift build -c release --arch arm64 --arch x86_64 --show-bin-path)/agent-device-macos-helper" "$work/tools/")
cp "$work/source/package/LICENSE" "$work/tools/agent-device-LICENSE"

for tool in permissions own window-stream agent-device-macos-helper; do
  strip -x "$work/tools/$tool"
  codesign --force --sign - --options runtime "$work/tools/$tool"
done
COPYFILE_DISABLE=1 tar --uid 0 --gid 0 --uname "" --gname "" -czf "$here/tools.tgz" -C "$work/tools" .
