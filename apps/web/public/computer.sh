#!/bin/sh
# Installs the Zerops Mate Connector, which lets your Mate use this Mac or Linux machine as far as you
# allow. Mate shows the whole line to paste, with what you chose there at its end:
#   curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- <project> <host> <files|programs|apps> '<Mate>' '<code>' for=<this-work|always>
#
# It starts the connector, which asks your Mate to let this computer in: Mate shows it with the same code
# as here, and you press Connect there. The connector carries its own way into your project, so nothing
# else is installed and this computer's network stays as it is. With "files" your Mate can only exchange
# files with this computer, in one folder. What you allow is said here last, before Return connects it; it is no
# lock on your files or accounts, so allow it only to a Mate you trust.
set -eu

# What the connector runs on, its own and checked against these: nodejs.org/dist/v24.24.0/SHASUMS256.txt.
node_version=24.24.0

main() {
  project="${1:-}"
  # From where Zerops' downloads are, not from the Mate: what holds a Mate to what you allow is never the Mate's.
  case "${MATE_FROM:-}" in
    http://localhost:* | http://127.0.0.1:*) releases="$MATE_FROM/computer/releases" ;;
    *) releases=https://get.zerops.io/mate-connector/releases ;;
  esac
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

  # Beside where it stays: a system may let nothing start from its folder for temporary files.
  mkdir -p "$HOME/.zerops-mate"
  chmod 700 "$HOME/.zerops-mate"
  work="$(mktemp -d "$HOME/.zerops-mate/.setup.XXXXXX")"
  trap 'rm -rf "$work"' EXIT
  trap 'exit 130' HUP INT TERM
  get_node
  get_program || fail "The Zerops Mate Connector could not be downloaded from get.zerops.io. Nothing changed. Paste the line again in a few minutes."
  "$node" "$work/program.mjs" connect "$project" "${2:-zcp}" "${3:-}" "${4:-}" "${5:-}" "${6:-}"
}

# The live version, whole: latest.json names it with its digest.
get_program() {
  curl -fsSL -o "$work/latest.json" "$releases/latest/download/latest.json" || return 1
  latest="$("$node" -p 'const { version, program } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); version + " " + program' "$work/latest.json" 2>/dev/null)" || return 1
  curl -fsSL -o "$work/program.mjs" "$releases/download/v${latest% *}/program.mjs" || return 1
  [ "$(digest "$work/program.mjs")" = "${latest#* }" ] &&
    [ "$("$node" "$work/program.mjs" check 2>/dev/null)" = zerops-mate-connector ]
}

digest() { (shasum -a 256 "$1" 2>/dev/null || sha256sum "$1") | cut -d ' ' -f 1; }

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
  [ "$(digest "$work/node.tar.gz")" = "$sum" ] || fail "The download is damaged. Paste the line again."
  mkdir "$work/node"
  tar -xzf "$work/node.tar.gz" -C "$work/node" --strip-components 1
  "$work/node/bin/node" --version >/dev/null 2>&1 || fail "The Zerops Mate Connector does not run on this system yet: Node.js does not start on it."
  rm -rf "$folder"
  mv "$work/node" "$folder"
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
