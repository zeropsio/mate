#!/bin/sh
# Builds mate-tunnel for every computer the connector runs on, into out/.
set -eu
cd "$(dirname "$0")"
for target in darwin/arm64 darwin/amd64 linux/arm64 linux/amd64 windows/amd64 windows/arm64; do
  os=${target%/*} arch=${target#*/}
  end=; [ "$os" != windows ] || end=.exe
  CGO_ENABLED=0 GOOS=$os GOARCH=$arch go build -trimpath -buildvcs=false -ldflags "-s -w -buildid=" -o "out/mate-tunnel-$os-$arch$end" .
done
