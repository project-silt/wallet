# Mainnet wallet RPC

The public gateway forwards WebSocket upgrades on the exact path `/pq-rpc` to the loopback bridge on port 18746. The bridge carries bytes to the observer over a Unix socket. The observer terminates the wallet’s pinned inner TLS session, then forwards allowed calls to the node on loopback port 9944. The account-history method reads the fixed local index on port 8796.

The service files in this directory use binaries installed at `/opt/silt-wallet-pq`. The origin reads its certificate and private key through a systemd credential from `/etc/silt-wallet-pq/identity.pem`. Only the public certificate belongs in a release. Keep the running identity until a wallet containing its replacement pin is available.

For a read-only check, build `./rpc` with the Go version in `../go.mod` and run from this directory:

```sh
echo '{"jsonrpc":"2.0","id":1,"method":"chain_getBlockHash","params":[0]}' |
  wallet-rpc -endpoint https://rpc.siltnetwork.org/ -certificate rpc-mainnet-public.pem
```

The expected genesis is `0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b`.
