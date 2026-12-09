#!/bin/bash
# Fresh private dev chain for the wallet test: --tmp state, hashed accounts on, a subnet with a book.
set -e
: "${SILT_DEVNODE_DIR:?folder with node-subtensor (Silt v2 dev build)}" "${SILTCLI_SDK:?siltcli v2 sdk/python folder (role tests seed a subnet)}"
cd "$(dirname "$0")"
# Copy the wallet chain client with explicit .ts imports so Node can run it.
mkdir -p lib && cp ../apps/extension/src/ui/silt/chain/*.ts lib/ && sed -i.bak -E 's#from "\./(client|tx|units|reads|calls)"#from "./\1.ts"#' lib/*.ts && rm lib/*.bak
docker rm -f silt-wallet-v2-devnode >/dev/null
docker run -d --name silt-wallet-v2-devnode -p 127.0.0.1:39944:9944 -v "$SILT_DEVNODE_DIR":/n:ro siltcli-devnode-runner:1 /n/node-subtensor --dev --one --tmp --rpc-external --rpc-cors all --rpc-port 9944 >/dev/null
for i in $(seq 1 60); do curl -sf -H 'content-type: application/json' -d '{"id":1,"jsonrpc":"2.0","method":"chain_getHeader"}' http://127.0.0.1:39944 >/dev/null && break; sleep 1; done
node enable.ts | tail -1
(cd "$SILTCLI_SDK"
SILT_DEV_ENDPOINT=ws://127.0.0.1:39944 SILT_DEV_NODE_CMD="docker exec silt-wallet-v2-devnode /n/node-subtensor" PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m pytest -p no:cacheprovider -q tests/silt_roles 2>&1 | tail -1)
node seed.ts | tail -1
node state.ts | grep "^2 book"
