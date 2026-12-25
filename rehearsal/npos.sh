#!/bin/bash
# A short-lived Silt v2 NPoS dev chain for the wallet tests (D11), from W1's rc5-dev build (Docker
# volume silt-a13-bin-rc5-dev). Silt v2 refuses classical signers, so the dev
# keys are fixed ML-DSA-65: //Alice, //Bob and //Charlie hold 1,000,000 SILT each; //Alice is
# sudo; //One is the genesis validator (see devtx.ts).
# Start it only while no heavy Rust build is running on this Mac. Stop it with:
#   docker rm -f silt-w3-dev && docker volume rm silt-w3-data silt-w3-keys
set -e
cd "$(dirname "$0")"
PORT="${PORT:-29981}"
# Binary volume: W1's rc5-dev by default. Builds before rc5 have no metadata hash in the runtime, so
# they refuse everything the wallet signs (UnknownTransaction::CannotLookup). Builds before rc4 fund an sr25519 //Alice, which devtx.ts
# no longer signs with.
BIN_VOL="${BIN_VOL:-silt-a13-bin-rc5-dev}"

# The wallet chain client, with explicit .ts imports so Node can run it.
mkdir -p lib && cp ../apps/extension/src/ui/silt/chain/*.ts lib/ && rm -f lib/*.test.ts
sed -i.bak -E 's#from "\./(client|tx|units|reads|calls|staking|describe)"#from "./\1.ts"#' lib/*.ts && rm lib/*.bak

# bittensor-core for Node: the extension's own wasm, loaded synchronously.
mkdir -p .core-node
cat > .core-node/bittensor_core_wasm.js <<'JS'
import { readFileSync } from "node:fs"
import * as core from "../../apps/extension/src/vendor/bittensor-core/bittensor_core_wasm.js"
core.initSync({ module: readFileSync(new URL("../../apps/extension/public/bittensor_core_wasm_bg.wasm", import.meta.url)) })
export * from "../../apps/extension/src/vendor/bittensor-core/bittensor_core_wasm.js"
JS

docker rm -f silt-w3-dev >/dev/null 2>&1 || true
docker volume rm silt-w3-data silt-w3-keys >/dev/null 2>&1 || true
docker run -d --name silt-w3-dev -m "${MEM:-2g}" --cpus 1 -p "127.0.0.1:$PORT:9944" \
  -v "$BIN_VOL":/bin2:ro -v silt-w3-data:/data -v silt-w3-keys:/keys \
  --entrypoint sh silt-subtensor-toolchain:1.89 -c '/bin2/node-subtensor seat-key insert-dev --seat-keystore-path /keys --name One >/dev/null; exec /bin2/node-subtensor --chain silt-npos-single --base-path /data --validator --name w3 --node-key 0000000000000000000000000000000000000000000000000000000000000051 --seat-keystore-path /keys --rpc-external --rpc-methods unsafe --rpc-cors all --trie-cache-size 67108864 --db-cache 64 --no-telemetry --no-mdns' >/dev/null
for i in $(seq 1 90); do
  curl -sf -H 'content-type: application/json' -d '{"id":1,"jsonrpc":"2.0","method":"chain_getHeader"}' "http://127.0.0.1:$PORT" >/dev/null && break
  sleep 1
done
EP="ws://127.0.0.1:$PORT" node --no-warnings enable.ts
echo "Silt v2 NPoS dev chain on ws://127.0.0.1:$PORT"
