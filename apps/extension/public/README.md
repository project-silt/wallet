# Silt Wallet

A Silt-only browser wallet: SILT and subnet alpha, staking (nominating validators), the order book and auto-buy. Accounts sign with ML-DSA-65. Based on Talisman Wallet v3.7.1 (GPL-3.0-or-later).

## Network and permissions

The wallet connects only to the Silt node you set in **Settings → Network**, and reads account history from the Silt history API (`https://rpc.siltnetwork.org/history/v1`). The manifest grants `storage` for local wallet state and `alarms` for auto-lock, and host access to the history API and to nodes on this computer. It injects nothing into websites.

## WebAssembly in this package

| Module | Source and purpose |
| --- | --- |
| `bittensor_core_wasm_bg.wasm` | bittensor-core (Apache-2.0), built from the Silt Subtensor fork's SDK. Signs with ML-DSA-65 and encodes Silt transactions. Source patch and build steps: `apps/extension/src/vendor/bittensor-core/BUILD.md` in the wallet repository. |

The content security policy allows only packaged scripts and WebAssembly. `silt-wxt-inventory.json` lists the SHA-256 of every packaged file. [Source](https://github.com/project-silt/wallet)
