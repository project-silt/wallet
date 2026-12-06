#!/bin/sh
# Build the native CLI transport and both server processes for the target platform.
set -eu
cd "$(dirname "$0")"
[ "$#" = 1 ] || { echo 'usage: build-native.sh OUTPUT_DIRECTORY' >&2; exit 2; }
[ "$(go env GOVERSION)" = go1.27.4 ] || { echo 'Use Go 1.27.4 for this release' >&2; exit 1; }
mkdir -p "$1"
for role in rpc bridge origin; do
  CGO_ENABLED=0 go build -trimpath -mod=readonly -buildvcs=false -ldflags='-s -w' -o "$1/silt-pq-$role" "./$role"
done
