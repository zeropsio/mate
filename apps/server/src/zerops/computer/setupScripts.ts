/**
 * What `computer setup` prints for the computer to run once it is on the VPN: a Node.js of the
 * program's own, checked against the digest named here, and the program; then the program sets itself
 * up. The person's own Node.js, if any, is left alone.
 *
 * @module computer/setupScripts
 */
import type { ZeropsComputerSystem } from "@t3tools/contracts";

const NODE_VERSION = "24.24.0";
/** From https://nodejs.org/dist/v24.24.0/SHASUMS256.txt. */
const NODE_DIGESTS = {
  "darwin-arm64": "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14",
  "darwin-x64": "584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272",
  "linux-arm64": "b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8",
  "linux-x64": "dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937",
  "win-arm64": "e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f",
  "win-x64": "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc",
} as const;

export interface SetupInput {
  readonly project: string;
  /** How the computer reaches the Mate on the VPN. */
  readonly host: string;
  readonly program: Buffer;
  /** Over the Mate's public address: where it is, its key's digest, and a code for this one computer. */
  readonly web?: { readonly address: string; readonly mate: string; readonly code: string };
}

const settingsWord = ({ project, host, web }: SetupInput): string =>
  Buffer.from(
    JSON.stringify({
      project,
      host,
      ...(web === undefined ? {} : { way: { address: web.address, mate: web.mate } }),
    }),
    "utf8",
  ).toString("base64url");
/** On its input and not among its arguments, which every program there can read. */
const codeInput = ({ web }: SetupInput): string =>
  web === undefined ? "" : ` <<'CODE'\n${web.code}\nCODE`;

/** The program as lines a shell can hold. */
const lines = (program: Buffer): string =>
  program.toString("base64").replaceAll(/.{1,120}/g, "$&\n");

const unixScript = (input: SetupInput): string => `#!/bin/sh
set -eu
fail() { printf '%s\\n' "$1" >&2; exit 1; }
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) build=darwin-arm64 sum=${NODE_DIGESTS["darwin-arm64"]} ;;
  Darwin-x86_64) build=darwin-x64 sum=${NODE_DIGESTS["darwin-x64"]} ;;
  Linux-aarch64 | Linux-arm64) build=linux-arm64 sum=${NODE_DIGESTS["linux-arm64"]} ;;
  Linux-x86_64) build=linux-x64 sum=${NODE_DIGESTS["linux-x64"]} ;;
  *) fail "The Zerops Mate Connector does not run on this kind of computer yet: $(uname -s) $(uname -m)." ;;
esac
base="$HOME/.zerops-mate"
node="$base/node-v${NODE_VERSION}"
root="$base/computer/${input.project}"
mkdir -p "$root"
chmod 700 "$base"
if ! "$node/bin/node" --version >/dev/null 2>&1; then
  echo "Getting the Zerops Mate Connector..."
  work=$(mktemp -d "$base/.node.XXXXXX")
  trap 'rm -rf "$work"' EXIT
  curl -fL --progress-bar -o "$work/node.tar.gz" "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-$build.tar.gz" ||
    fail "The download stopped. Paste the line again."
  got=$( (shasum -a 256 "$work/node.tar.gz" 2>/dev/null || sha256sum "$work/node.tar.gz") | cut -d ' ' -f 1)
  [ "$got" = "$sum" ] || fail "The download is damaged. Paste the line again."
  mkdir "$work/node"
  tar -xzf "$work/node.tar.gz" -C "$work/node" --strip-components 1
  rm -rf "$node"
  mv "$work/node" "$node"
  "$node/bin/node" --version >/dev/null 2>&1 || fail "The Zerops Mate Connector does not run on this system yet: Node.js does not start on it."
fi
"$node/bin/node" -e 'require("fs").writeFileSync(process.argv[1],Buffer.from(require("fs").readFileSync(0,"utf8"),"base64"))' "$root/program.mjs" <<'PROGRAM'
${lines(input.program)}PROGRAM
"$node/bin/node" "$root/program.mjs" setup ${settingsWord(input)}${codeInput(input)}
`;

const windowsScript = (input: SetupInput): string => `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$arm = $env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64'
if ($arm) { $build = 'win-arm64'; $sum = '${NODE_DIGESTS["win-arm64"]}' } else { $build = 'win-x64'; $sum = '${NODE_DIGESTS["win-x64"]}' }
$base = Join-Path $HOME '.zerops-mate'
$node = Join-Path $base 'node-v${NODE_VERSION}'
$root = Join-Path $base 'computer\\${input.project}'
New-Item -ItemType Directory -Force $root | Out-Null
if (-not (Test-Path (Join-Path $node 'node.exe'))) {
  Write-Host 'Getting the Zerops Mate Connector...'
  $zip = Join-Path $base 'node.zip'
  $work = Join-Path $base 'node-new'
  Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-$build.zip" -OutFile $zip
  $got = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($zip))).Replace('-', '')
  if ($got -ne $sum) { Remove-Item $zip; throw 'The download is damaged. Paste the line again.' }
  if (Test-Path $work) { Remove-Item -Recurse -Force $work }
  New-Item -ItemType Directory $work | Out-Null
  & (Join-Path $env:SystemRoot 'System32\\tar.exe') -xf $zip -C $work
  Move-Item (Join-Path $work "node-v${NODE_VERSION}-$build") $node
  Remove-Item -Recurse -Force $work, $zip
}
$program = @'
${lines(input.program)}'@
[IO.File]::WriteAllBytes((Join-Path $root 'program.mjs'), [Convert]::FromBase64String($program))
& (Join-Path $node 'node.exe') (Join-Path $root 'program.mjs') setup ${settingsWord(input)}
if ($LASTEXITCODE -ne 0) { throw 'This PC is not connected yet.' }
`;

export const renderSetup = (system: ZeropsComputerSystem, input: SetupInput): string =>
  system === "windows" ? windowsScript(input) : unixScript(input);
