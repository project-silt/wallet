# Silt Wallet

A Silt-only browser wallet: SILT and subnet alpha, staking (nominating validators) and the order book. Accounts sign with ML-DSA-65. Based on Talisman Wallet v3.7.1 (GPL-3.0-or-later).

## Network and permissions

The wallet connects to the Silt node set in **Settings → Network**: Silt mainnet once it has started, the Silt testnet before that, or your own node. It accepts mainnet only if the chain's genesis hash is signed with the Silt release key; the signed file comes from `siltnetwork.org` or GitHub. It reads market prices and their history from siltapp. The manifest grants `storage` for local wallet state and `alarms` for auto-lock. It has no clipboard permission: Copy the words only copies. The manifest also grants host access to nodes on this computer. A small script runs only on siltapp.io and testnet.siltapp.io, so they can ask the wallet for something.

## WebAssembly in this package

| Module | Source and purpose |
| --- | --- |
| `bittensor_core_wasm_bg.wasm` | bittensor-core (Apache-2.0), built from the Silt Subtensor fork's SDK. Signs with ML-DSA-65 and encodes Silt transactions. Source patch and build steps: `apps/extension/src/vendor/bittensor-core/BUILD.md` in the wallet repository. |

The content security policy allows only packaged scripts and WebAssembly. The SHA-256 of each release package is in `SHA256SUMS`, with the release on GitHub. [Source](https://github.com/project-silt/wallet)
