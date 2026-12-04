# Silt Wallet

Silt Wallet is a Chrome extension built from Talisman. Its popup and dashboard let users manage Silt accounts, inspect mining rewards, stake SILT and trade subnet tokens. To review it without funds, choose **Get Started**, set a browser vault password, then choose **Watch a Silt address** and enter a public Silt receiving address. Adding a watched address leaves its signing key with its owner.

## Network and permissions

The mainnet build reads chain data from `https://rpc.siltnetwork.org` and checks the genesis hash before displaying balances. Operators can also connect to a node on localhost. The manifest grants `storage` for the wallet's local state and `alarms` for automatic locking. A signed transaction reaches the selected node after the user reviews and confirms it.

## WebAssembly in this package

| Module | Source and purpose |
| --- | --- |
| `silt-crypto/wallet-crypto.wasm` | The background worker loads this file from the extension with `chrome.runtime.getURL`. It performs ML-DSA-65 signing and key derivation locally. The Rust source, locked dependencies and build command are in the wallet repository’s [crypto directory](https://github.com/project-silt/wallet/tree/main/crypto). |
| `assets/raptorq_bg-*.wasm` | The QR encoder uses the local module from `raptorq` 1.7.24 to turn data into QR frames. See [RaptorQ source](https://github.com/cberner/raptorq) and `apps/extension/src/ui/domains/Sign/Qr/Encoders/RaptorQrEncoder.tsx` in the wallet source. |
| Polkadot crypto in JavaScript chunks | The inherited Polkadot libraries include the packaged bytes from `@polkadot/wasm-crypto-wasm` 7.5.4. The wallet's lockfile pins the dependency. See [Polkadot WASM source](https://github.com/polkadot-js/wasm). |

The extension’s content security policy allows packaged JavaScript and WebAssembly to run. Its script and worker sources are restricted to the extension origin. The ZIP contains third-party notices and `silt-wxt-inventory.json`, which lists the SHA-256 hashes of the packaged files. [Wallet source and build instructions](https://github.com/project-silt/wallet/blob/main/SILT.md)
