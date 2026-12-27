#!/bin/sh
# Installs the Zerops Mate Connector, which lets your Mate use this Mac or Linux machine as far as you
# allow. Mate shows the whole line to paste, with what you chose there at its end:
#   curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- <project> <host> <files|programs|apps> '<Mate>'
#
# It gets what is missing (zcli and WireGuard), signs you in to Zerops in your browser, connects this
# computer to your project's VPN, and starts the connector. With "files" your Mate can only exchange files
# with this computer, in one folder. Anything more asks you here first and waits for Return; it is no lock
# on your files or accounts, so allow it only to a Mate you trust.
set -eu

# Since this version signing in and a new VPN key are approved in the browser.
zcli_oldest=1.1.4
# What the connector runs on, its own and checked against these: nodejs.org/dist/v24.24.0/SHASUMS256.txt.
node_version=24.24.0

main() {
  project="${1:-}"
  mate="${2:-zcp}.zerops"
  from="${MATE_FROM:-https://mate.zerops.io}"
  [ -n "$project" ] || fail "The end of the line is missing. Copy it again from your Mate."
  # The script comes in through a pipe, so questions are asked and answered on the terminal itself.
  (: </dev/tty) 2>/dev/null || fail "Paste this in a terminal window: it may have to ask you something."
  PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
  export PATH

  case "$(uname -s)" in
    Darwin) system=mac ;;
    Linux) system=linux ;;
    *) fail "This line is for a Mac or a Linux machine. Your Mate has another for Windows." ;;
  esac
  echo "Setting up the Zerops Mate Connector. Connect this computer only to a Mate you trust."
  has ssh || install_linux openssh-client openssh-clients openssh openssh-client

  reached || connect
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  get_node
  # From our own address, not from the Mate: what holds a Mate to what you allow is never the Mate's.
  curl -fsSL -o "$work/program.mjs" "$from/computer/program.mjs" &&
    [ "$("$node" "$work/program.mjs" check 2>/dev/null)" = zerops-mate-connector ] ||
    fail "The Zerops Mate Connector could not be downloaded. Nothing changed. Paste the line again."
  "$node" "$work/program.mjs" connect "$project" "${2:-zcp}" "${3:-}" "${4:-}"
}

# Talks to the Mate over the VPN, which is what lets this computer in; your own ssh keys take no part.
ask_mate() {
  ssh -F none -T -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
    -o IdentityFile=none -o ConnectTimeout=5 -o LogLevel=ERROR "zerops@$mate" "$@" </dev/null
}
# Every project's Mate has the same name on its own VPN, so it is asked whose it is.
reached() {
  answered="$(ask_mate 'printf %s "$projectId"' 2>/dev/null || true)"
  [ "$answered" = "$project" ]
}

connect() {
  get_zcli
  has wg-quick || get_wireguard
  if ! "$zcli" project list </dev/null >/dev/null 2>&1; then
    echo "Sign in to Zerops in your browser."
    "$zcli" login </dev/tty >/dev/tty || fail "You are not signed in yet. Paste the line again."
  fi
  [ -z "$answered" ] || echo "This computer is on another project's VPN and can be on one at a time. You are asked before it switches."
  echo "Connecting this computer to your project. It may ask for this computer's password and open your browser."
  # Named by the flag: a project saved with "zcli scope" wins over one named without it.
  "$zcli" vpn up --project-id="$project" </dev/tty >/dev/tty || fail "The VPN did not connect. Paste the line again."
  tries=0
  until reached; do
    if [ -n "$answered" ]; then
      echo "Nothing changed. This computer stays on the other project's VPN."
      exit 0
    fi
    tries=$((tries + 1))
    if [ "$tries" -ge 10 ]; then
      fail "This project's Mate does not answer. If you kept another project's VPN on, nothing changed. Otherwise check that the Mate runs, then paste the line again."
    fi
    sleep 1
  done
}

get_zcli() {
  zcli="$(command -v zcli || true)"
  if [ -n "$zcli" ]; then
    version="$("$zcli" version 2>/dev/null | sed -n 's/^zcli version v\([0-9.]*\).*/\1/p' | head -1)"
    oldest="$(printf '%s\n%s\n' "${version:-0}" "$zcli_oldest" | sort -t . -k1,1n -k2,2n -k3,3n | head -1)"
    [ "$oldest" != "$zcli_oldest" ] || return 0
  fi
  echo "Getting zcli..."
  zcli="$HOME/.local/bin/zcli"
  installer="$(curl -fsSL https://zerops.io/zcli/install.sh)" && printf '%s\n' "$installer" | sh >/dev/null &&
    "$zcli" version >/dev/null 2>&1 || fail "zcli could not be downloaded. Paste the line again."
}

get_node() {
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) build=darwin-arm64 sum=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14 ;;
    Darwin-x86_64) build=darwin-x64 sum=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272 ;;
    Linux-aarch64 | Linux-arm64) build=linux-arm64 sum=b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8 ;;
    Linux-x86_64) build=linux-x64 sum=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937 ;;
    *) fail "The Zerops Mate Connector does not run on this kind of computer yet: $(uname -s) $(uname -m)." ;;
  esac
  folder="$HOME/.zerops-mate/node-v$node_version"
  node="$folder/bin/node"
  ! "$node" --version >/dev/null 2>&1 || return 0
  echo "Getting the Zerops Mate Connector..."
  curl -fL --progress-bar -o "$work/node.tar.gz" "https://nodejs.org/dist/v$node_version/node-v$node_version-$build.tar.gz" ||
    fail "The download stopped. Paste the line again."
  got="$( (shasum -a 256 "$work/node.tar.gz" 2>/dev/null || sha256sum "$work/node.tar.gz") | cut -d ' ' -f 1)"
  [ "$got" = "$sum" ] || fail "The download is damaged. Paste the line again."
  mkdir "$work/node"
  tar -xzf "$work/node.tar.gz" -C "$work/node" --strip-components 1
  "$work/node/bin/node" --version >/dev/null 2>&1 || fail "The Zerops Mate Connector does not run on this system yet: Node.js does not start on it."
  mkdir -p "$HOME/.zerops-mate"
  chmod 700 "$HOME/.zerops-mate"
  rm -rf "$folder"
  mv "$work/node" "$folder"
}

get_wireguard() {
  echo "Getting WireGuard, for the VPN..."
  if [ "$system" = linux ]; then
    install_linux wireguard-tools wireguard-tools wireguard-tools wireguard-tools ||
      fail "WireGuard could not be installed. Install wireguard-tools, then paste the line again."
    return 0
  fi
  if ! has brew; then
    echo "It comes from Homebrew, which this Mac doesn't have yet. Getting that first."
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" </dev/tty
  fi
  brew install --quiet wireguard-tools || fail "WireGuard could not be installed. Paste the line again."
}

# install_linux <apt> <dnf> <pacman and zypper> <apk>: one program, by its name in each system.
install_linux() {
  if has apt-get; then
    as_root apt-get install -y -qq "$1" >/dev/null 2>&1 ||
      { as_root apt-get update -qq && as_root apt-get install -y -qq "$1"; } >/dev/null
  elif has dnf; then
    as_root dnf install -y -q "$2"
  elif has pacman; then
    as_root pacman -S --noconfirm --needed "$3"
  elif has zypper; then
    as_root zypper --non-interactive install "$3"
  elif has apk; then
    as_root apk add -q "$4"
  else
    return 1
  fi
}

as_root() {
  if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@" </dev/tty; fi
}

has() { command -v "$1" >/dev/null 2>&1; }

fail() {
  printf '\n%s\n' "$1" >&2
  exit 1
}

main "$@"
