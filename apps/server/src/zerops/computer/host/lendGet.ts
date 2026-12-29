/**
 * `mate-get`: brings a program into the lent space, from where its maker gives it out, checked against
 * the digest named here. It runs in the space, as any command of the Mate's, so it can do no more.
 *
 * Hard-coded for the prototype: three programs, one version each, for Apple's own processors.
 *
 * @module computer/host/lendGet
 */
export const MATE_GET = String.raw`#!/bin/sh
set -eu
tools="$MATE_TOOLS"
bin="$tools/bin"
work="$(mktemp -d "${"$"}{TMPDIR}get.XXXXXX")"
trap 'rm -rf "$work"' EXIT

fail() { echo "$1" >&2; exit 1; }
# fetch <name> <address> <sha256>
fetch() {
  echo "Downloading $1"
  curl -fsSL --retry 3 -o "$work/$1" "$2" || fail "$1 could not be downloaded from $2."
  [ "$(shasum -a 256 "$work/$1" | cut -d ' ' -f 1)" = "$3" ] || fail "The download of $1 is not the file expected."
}
# wrapper <name> <first words of the command...>
wrapper() {
  name="$1"; shift
  printf '#!/bin/sh\nexec %s "$@"\n' "$*" > "$bin/$name"
  chmod 755 "$bin/$name"
}
unpacker() {
  [ -x "$bin/7zz" ] && return
  fetch 7zz.tar.xz https://www.7-zip.org/a/7z2301-mac.tar.xz 343eae9ccbbd8f68320adaaa3c87e0244cf39fad0fbec6b9d2cd3e5b0f8a5fbf
  tar -xJf "$work/7zz.tar.xz" -C "$bin" 7zz
}
# app <path of a .app> <name>: signed anew, so that it keeps its caches in the space
app() {
  into="$tools/$(basename "$1")"
  rm -rf "$into"
  mv "$1" "$into"
  xattr -cr "$into" 2>/dev/null || true
  codesign -f -s - "$into" 2>/dev/null || true
  wrapper "$2" "'$into/Contents/MacOS/$(defaults read "$into/Contents/Info" CFBundleExecutable)'"
}

case "${"$"}{1:-}" in
  compiler)
    [ ! -x "$DEVELOPER_DIR/usr/bin/git" ] || { echo "git and the compiler are here already."; exit; }
    from=https://swcdn.apple.com/content/downloads/08/36/142-28105-A_F0FG4R1Z8A/izhlhjech0hbdntjjczgxtbxekul3hbw4l
    fetch CLTools_Executables.pkg $from/CLTools_Executables.pkg 79e98a9a124171de68b51f0bad7ae9fef2dd285a556d9ca54a6177db7bb9608e
    fetch CLTools_macOSNMOS_SDK.pkg $from/CLTools_macOSNMOS_SDK.pkg c83c0a30f02c70b1b36bc0b82aa8216ae8e0fb51fd768ce09072d7a1d4b356ec
    for part in CLTools_Executables CLTools_macOSNMOS_SDK; do
      pkgutil --expand-full "$work/$part.pkg" "$work/$part" >/dev/null
      rm "$work/$part.pkg"
    done
    rm -rf "$tools/CommandLineTools"
    mv "$work/CLTools_Executables/Payload/Library/Developer/CommandLineTools" "$tools/CommandLineTools"
    mkdir -p "$tools/CommandLineTools/SDKs"
    mv "$work"/CLTools_macOSNMOS_SDK/Payload/Library/Developer/CommandLineTools/SDKs/* "$tools/CommandLineTools/SDKs/"
    # Apple's installer makes this name, and SDKROOT is it.
    ln -sf "$(ls "$tools/CommandLineTools/SDKs" | tail -1)" "$tools/CommandLineTools/SDKs/MacOSX.sdk"
    echo "git, cc, make and python3 are here from the next command on." ;;
  browser)
    fetch chrome.zip https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/mac-arm64/chrome-headless-shell-mac-arm64.zip 8f64b835cbc04ab0a6f6cf014fcf5b1acd97bc386045e96d5e3d8fddc9714a54
    rm -rf "$tools/chrome-headless-shell-mac-arm64"
    ditto -xk "$work/chrome.zip" "$tools"
    wrapper chrome "'$tools/chrome-headless-shell-mac-arm64/chrome-headless-shell' --no-sandbox --mute-audio --proxy-server=$http_proxy --user-data-dir='${"$"}{TMPDIR}chrome'"
    echo "A browser without a window is here: chrome --screenshot=page.png http://127.0.0.1:$PORT/" ;;
  blender)
    unpacker
    fetch blender.dmg https://download.blender.org/release/Blender5.3/blender-5.3.1-macos-arm64.dmg 06033f8b57a87dc29cd93ad0046cb9b8aabfdcc7f03414bf31d652670da7288f
    "$bin/7zz" x -y -snld -o"$work/dmg" "$work/blender.dmg" >/dev/null || true
    rm "$work/blender.dmg"
    found="$(find "$work/dmg" -maxdepth 2 -name Blender.app | head -1)"
    [ -n "$found" ] || fail "Blender could not be unpacked."
    chmod -R u+rwX "$found"
    chmod 755 "$found/Contents/MacOS/Blender"
    app "$found" blender
    echo "Blender is here: blender --background --python scene.py" ;;
  app)
    [ -d "${"$"}{2:-}/Contents" ] || fail "mate-get app takes the path of a .app in the Mate's folder."
    name="$(basename "$2" .app | tr 'A-Z ' 'a-z-')"
    app "$2" "$name"
    echo "$2 is here as $name." ;;
  *) fail "mate-get takes compiler (git, cc, make, python3), browser, blender, or app and the path of a .app the person put in the folder." ;;
esac
`;
