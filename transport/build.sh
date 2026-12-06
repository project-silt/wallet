#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ "$(go env GOVERSION)" = go1.27.4 ] || { echo 'Use Go 1.27.4 for this release' >&2; exit 1; }
out=../apps/extension/public/silt-pq
GOOS=js GOARCH=wasm CGO_ENABLED=0 go build -mod=readonly -trimpath -buildvcs=false -ldflags='-s -w' -o "$out/client.wasm" ./client
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" "$out/wasm_exec.js"
cp "$(go env GOROOT)/LICENSE" "$out/GO-LICENSE.txt"
cp "$(go list -m -f '{{.Dir}}' github.com/coder/websocket)/LICENSE.txt" "$out/WEBSOCKET-LICENSE.txt"
