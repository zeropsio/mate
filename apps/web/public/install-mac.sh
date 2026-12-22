#!/bin/sh
# Installs Zerops Mate for Mac: downloads the newest version, checks it against the checksum its source
# names, puts it in Applications and opens it. Nothing else on the Mac changes.
#   curl -fsSL https://mate.zerops.io/install-mac.sh | sh
set -eu

main() {
  source="${MATE_DESKTOP_RELEASES:-https://get.zerops.io/mate-desktop/releases}"
  app="Zerops Mate.app"

  [ "$(uname -s)" = Darwin ] || fail "This installs the Mac app; this computer is not a Mac."
  build=mac-x64
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] && build=mac-arm64

  to=/Applications
  [ -w "$to" ] || { to="$HOME/Applications"; mkdir -p "$to"; }

  # Beside its place, so the last step is a rename: the old app or the new one, never half of one.
  work="$(mktemp -d "$to/.zerops-mate.XXXXXX")"
  trap 'rm -rf "$work"' EXIT

  latest="$(curl -fsSL "$source/latest/download/latest.json")" || fail "Couldn't reach the download. Try again in a moment."
  version="$(printf %s "$latest" | plutil -extract version raw -o - -)"
  name="$(printf %s "$latest" | plutil -extract "files.$build.name" raw -o - -)"
  sum="$(printf %s "$latest" | plutil -extract "files.$build.sha256" raw -o - -)"

  echo "Downloading Zerops Mate $version..."
  curl -fL --progress-bar -o "$work/app.zip" "$source/download/v$version/$name" || fail "The download stopped. Run the same line again."
  [ "$(shasum -a 256 "$work/app.zip" | cut -d ' ' -f 1)" = "$sum" ] || fail "The download is damaged. Run the same line again."
  ditto -x -k "$work/app.zip" "$work"

  if pgrep -qx "Zerops Mate"; then
    osascript -e 'quit app id "io.zerops.mate"' >/dev/null 2>&1 || true
    sleep 2
  fi
  [ ! -e "$to/$app" ] || mv "$to/$app" "$work/old.app"
  mv "$work/$app" "$to/$app"

  echo "Zerops Mate is in $to. Opening it."
  open "$to/$app"
}

fail() {
  echo "$1" >&2
  exit 1
}

main
