#!/bin/sh
# Lets your Zerops Mate use this Mac or Linux machine. Your Mate shows the whole line to paste:
#   curl -fsSL https://mate.zerops.io/computer.sh | sh -s <project>
#
# It gets what is missing (zcli and WireGuard), signs you in to Zerops in your browser, connects this
# computer to your project's VPN, and starts your Mate's program, which works in a folder of its own.
set -eu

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
  has ssh || install_linux openssh-client openssh-clients openssh openssh-client
  [ "$system" = mac ] || get_bubblewrap || true

  reached || connect
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  ask_mate computer setup "$system" >"$work/setup.sh" 2>/dev/null ||
    fail "Your Mate is too old for this. Update it in its settings, then paste the line again."
  sh "$work/setup.sh"
}

# Talks to the Mate over the VPN, which is what lets this computer in; your own ssh keys take no part.
ask_mate() {
  ssh -F none -T -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
    -o IdentityFile=none -o ConnectTimeout=5 -o LogLevel=ERROR "zerops@$mate" "$@" </dev/null
}
# Every project's Mate has the same name on its own VPN, so it is asked whose it is.
reached() { [ "$(ask_mate 'printf %s "$projectId"' 2>/dev/null || true)" = "$project" ]; }

connect() {
  get_zcli
  has wg-quick || get_wireguard
  if ! "$zcli" project list </dev/null >/dev/null 2>&1; then
    echo "Sign in to Zerops in your browser."
    "$zcli" login </dev/tty >/dev/tty || fail "You are not signed in yet. Paste the line again."
  fi
  echo "Connecting this computer to your project. It may ask for this computer's password."
  "$zcli" vpn up "$project" </dev/tty >/dev/tty || fail "The VPN did not connect. Paste the line again."
  tries=0
  until reached; do
    tries=$((tries + 1))
    [ "$tries" -lt 10 ] || fail "This computer is on the VPN, but your Mate does not answer. Is it running?"
    sleep 1
  done
}

# Signing in through the browser came with zcli 1.1.3; an older one is left alone and not used.
get_zcli() {
  zcli="$(command -v zcli || true)"
  if [ -n "$zcli" ]; then
    version="$("$zcli" version 2>/dev/null | sed -n 's/^zcli version v\([0-9.]*\).*/\1/p' | head -1)"
    oldest="$(printf '%s\n1.1.3\n' "${version:-0}" | sort -t . -k1,1n -k2,2n -k3,3n | head -1)"
    [ "$oldest" != 1.1.3 ] || return 0
  fi
  echo "Getting zcli..."
  curl -fsSL https://zerops.io/zcli/install.sh | sh >/dev/null || fail "zcli could not be downloaded. Try again in a moment."
  zcli="$HOME/.local/bin/zcli"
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
