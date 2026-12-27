#!/bin/sh
# Installs the Zerops Mate Connector, which lets your Mate use this Mac or Linux machine. Your Mate shows
# the whole line to paste:
#   curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- <project>
#
# It gets what is missing (zcli and WireGuard), signs you in to Zerops in your browser, connects this
# computer to your project's VPN, and starts the connector, which works in a folder of its own.
echo "Connecting a computer is paused for now. Your Mate will offer it again."
# The rest of the file is read and thrown away, or curl prints an error under the sentence.
[ -t 0 ] || cat >/dev/null
exit 0
set -eu

# Since this version signing in and a new VPN key are approved in the browser.
zcli_oldest=1.1.4

main() {
  project="${1:-}"
  mate="${2:-zcp}.zerops"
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
  echo "Setting up the Zerops Mate Connector."
  has ssh || install_linux openssh-client openssh-clients openssh openssh-client
  [ "$system" = mac ] || get_bubblewrap || true

  reached || connect
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  ask_mate computer setup "$system" >"$work/setup.sh" 2>/dev/null || case $? in
    64 | 127) fail "Your Mate is too old for this. Update it in its settings, then paste the line again." ;;
    *) fail "Your Mate did not send the Zerops Mate Connector. Paste the line again." ;;
  esac
  sh "$work/setup.sh"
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

# Keeps your Mate in its folder; where it can't be had, the end of the setup says so.
get_bubblewrap() {
  has bwrap || install_linux bubblewrap bubblewrap bubblewrap bubblewrap || return 1
  ! bwrap --ro-bind / / true 2>/dev/null || return 0
  # Ubuntu since 24.04 lets a program do this only under a security profile, which it brings itself.
  [ -x /usr/sbin/apparmor_parser ] || [ -x /sbin/apparmor_parser ] || return 1
  echo "Letting this computer keep your Mate in its folder. It may ask for this computer's password."
  profile=/usr/share/apparmor/extra-profiles/bwrap-userns-restrict
  [ -f "$profile" ] || install_linux apparmor-profiles apparmor-profiles apparmor apparmor-profiles || return 1
  as_root cp "$profile" /etc/apparmor.d/ && as_root apparmor_parser -r /etc/apparmor.d/bwrap-userns-restrict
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
