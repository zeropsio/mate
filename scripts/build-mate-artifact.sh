#!/usr/bin/env bash
# Builds the self-contained Mate artifact the release loader installs (design sections 8 and 21, C8, C11):
# mate-<version>-linux-amd64.tgz holds package/ as the release tarball extracts, with its dependency
# closure in package/node_modules, so a Mate installs it by extraction and a rename, never npm.
# Then it proves the artifact runs with npm and its registry out of reach (K8).
#
# usage: scripts/build-mate-artifact.sh <release tarball> <version> <out dir>
set -euo pipefail

tarball="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
version="$2"
out="$(mkdir -p "$3" && cd "$3" && pwd)"
repo="$(cd "$(dirname "$0")/.." && pwd)"
asset="mate-${version}-linux-amd64.tgz"

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

mkdir "$work/build"
tar -xzf "$tarball" -C "$work/build"
chmod 0755 "$work/build/package/bin/mate"
# The tarball's own dependencies (native addons the bundle loads from disk; node-pty is bundled).
(cd "$work/build/package" && npm install --omit=dev --no-package-lock --no-audit --no-fund --loglevel=error)
if [[ -d "$work/build/package/node_modules/node-pty/build" ]]; then
  echo "node-pty was compiled while building the artifact; the bundled prebuild was not used." >&2
  exit 1
fi
# Source maps stay out: the Mate runs node without --enable-source-maps, so nothing reads them at run time,
# and they were 29.5 MB raw of the package (the npm tarball keeps them). What the packs were built from
# is the release's server-inputs.json.
find "$work/build/package" -type f -name '*.map' -delete
rm -- "$work/build/package/dist/"*.inputs.json
tar -czf "$out/$asset" -C "$work/build" package

# K8: extracted fresh, the artifact starts with no npm on PATH and no registry.
mkdir "$work/smoke" "$work/bin"
tar -xzf "$out/$asset" -C "$work/smoke"
node "$repo/apps/server/scripts/mateArtifact.ts" check --dir "$work/smoke"
ln -s "$(command -v node)" "$work/bin/node"
smoke_env=(env -i "PATH=$work/bin:/usr/bin:/bin" "HOME=$work" "npm_config_registry=http://127.0.0.1:9")
if "${smoke_env[@]}" sh -c 'command -v npm' >/dev/null; then
  echo "npm is still reachable in the smoke environment" >&2
  exit 1
fi
"${smoke_env[@]}" "$work/smoke/package/bin/mate" --version
help_output="$("${smoke_env[@]}" "$work/smoke/package/bin/mate" serve --help)"
for flag in --mode --host --port --base-dir --no-browser --auto-bootstrap-project-from-cwd; do
  grep -q -- "$flag" <<<"$help_output" || { echo "serve --help lacks $flag" >&2; exit 1; }
done
(cd "$work/smoke/package" && "${smoke_env[@]}" node --input-type=module -e '
  import { createRequire } from "node:module";
  const require = createRequire(process.cwd() + "/package.json");
  if (typeof require("node-pty").spawn !== "function") throw new Error("node-pty did not load");
  console.log("native addons load from the artifact");
')
echo "artifact=$out/$asset"
