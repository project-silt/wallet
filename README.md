# Silt Wallet v2

Silt Wallet is a browser wallet for Silt and nothing else. It holds SILT and subnet alpha, shows free and staked alpha per subnet, stakes and unstakes, trades on Silt's native order book, and bonds consensus seats. Every account signs with ML-DSA-65, a post-quantum signature scheme.

Version 2 (package version 4.0) targets the Silt v2 chain, the Subtensor-based chain that starts at block 400,001. Silt Wallet 3.x targeted the proof-of-work chain.

## What it does

- **Accounts.** Create a Silt v2 account (24-word recovery phrase, ML-DSA-65). Import a v2 phrase, a legacy Silt Wallet 3.x / siltcli v1 phrase, or a 3.x encrypted backup file. Watch any address. Show a recovery phrase or export a 3.x backup behind your password.
- **Portfolio.** SILT (free and held), and alpha per subnet split into staked and free. Alpha is valued at the order book's last trade price, read from the chain. There are no third-party price feeds.
- **Send and receive.** Send SILT or free alpha. Receive with a QR code.
- **Stake.** Stake free alpha to a validator or unstake it back to free. Neither trades.
- **Trade.** Silt's order book for each subnet: depth, last price, limit orders, "take best offers", your open orders and cancel. Buys are staked by default. There are no pools and no swaps. The book's design credits Stellar's DEX.
- **Seat.** Bond a consensus seat (10 SILT, permanent) using the seat key and proof of possession your validator node prints, then follow its status.
- **Activity.** Transactions sent from this wallet, plus an account's mainnet history (to block 400,000) from the Silt history API, with links to siltapp.io.
- **Fees.** Paid in SILT only. Every review shows the most the fee can be and warns when the account doesn't hold enough SILT.

**Legacy accounts.** A Silt Wallet 3.x account keeps its address and balance on Silt v2 and signs with its v1 key (the Silt v2 runtime's legacy ML-DSA-65 signer, profile 11, context `silt-v2/legacy-mldsa65/v1`). Only accounts the v2 genesis carried over can sign this way; the wallet checks the account's legacy record on chain before asking for a signature.

## Install

Build it (below), then in Chrome or Brave open **Extensions**, turn on **Developer mode**, choose **Load unpacked** and pick `apps/extension/dist/chrome-mv3`. Setup opens in a tab: choose a password, then create, import or watch an account. In **Settings → Network**, enter a Silt v2 node. The public v2 node is published with the signed v2 genesis; pin that genesis hash so the wallet refuses any other chain.

## Build

Node.js 24 or newer and pnpm 11.6.0:

```sh
pnpm install --frozen-lockfile
node scripts/build-silt.mjs
```

The build writes `apps/extension/dist/chrome-mv3` and a SHA-256 inventory of every file (`silt-wxt-inventory.json`). Type-check with `pnpm --filter extension typecheck`.

## How it is built

| Part | Where | Notes |
| --- | --- | --- |
| Extension shell, vault, password, auto-lock | `apps/extension/src/core`, `packages/keyring` | From Talisman v3.7.1. Keys are encrypted at rest and never leave the background worker. |
| Silt v2 signer | `apps/extension/src/core/silt/keys.ts` | bittensor-core (WebAssembly), ML-DSA-65 registration-free profile (`MlDsa65Fixed`, HashedAccounts profile 5). |
| Legacy signer and 3.x backups | `apps/extension/src/core/silt/legacy.ts` | `@noble/post-quantum` ML-DSA-65; same addresses as Silt Wallet 3.x. |
| Chain client | `apps/extension/src/ui/silt/chain` | JSON-RPC over WebSocket; SCALE and metadata through bittensor-core. Reads `System.Account`, `SubtensorModule.FreeAlpha`, `StakeInfoRuntimeApi`, `OrderBookRuntimeApi`, `Seats`. |
| Screens | `apps/extension/src/ui/silt` | One React app for the popup, the full-tab dashboard and setup. |
| bittensor-core WebAssembly | `apps/extension/src/vendor/bittensor-core`, `apps/extension/public/bittensor_core_wasm_bg.wasm` | Apache-2.0, built from the Silt Subtensor fork's SDK; see `BUILD.md` there. |

Pages build the exact bytes to sign; only the background holds keys and signs, after you confirm. The full payload (`call ++ extra ++ additional`) is signed, never a hash of it.

## Tested

`rehearsal/` drives the built extension in Chromium against a private Silt v2 dev node with throwaway wallets: setup, funding, buying alpha on the book, a resting limit order and its cancel, unstake, stake, sending SILT and alpha, bonding a seat with a node-generated key, importing a legacy phrase, watching an address, locking and unlocking. Every transaction lands in a block. See `rehearsal/README.md`.

## Source and licence

Silt Wallet is free software under the **GNU General Public License v3.0 or later**. See [LICENSE](LICENSE).

It is based on **[Talisman Wallet v3.7.1](https://github.com/TalismanSociety/talisman/tree/125ff52b45a3be8d57707cf7980b4ac8f08866f5)** (commit `125ff52b`, 30 June 2026), the last Talisman release under GPL-3.0. Later Talisman releases changed licence; nothing here comes from them. Thank you to the Talisman team. We kept Talisman's extension shell, encrypted vault and password handling. We removed Ethereum/EVM, Solana, Polkadot and every other chain, NFTs, cross-chain swaps, price feeds, Ledger and other hardware wallets, dapp connections, analytics and error reporting. Silt accounts, signing, staking, the order book and seats are new. [Attribution and notices](SILT-NOTICE) · [Upstream README](UPSTREAM.md)

Bundled third-party code keeps its own licence: bittensor-core (Apache-2.0), `@noble/post-quantum` and the other `@noble`/`@scure` libraries (MIT), and the Inter typeface (SIL OFL 1.1). The build lists every bundled package in `THIRD-PARTY-LICENSES.json`.

[Privacy](PRIVACY.md)
