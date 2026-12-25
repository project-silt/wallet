# Silt Wallet

Silt Wallet is a browser wallet for Silt and nothing else. It holds SILT and subnet alpha, shows free and staked alpha per subnet, stakes SILT by nominating validators, stakes alpha, trades on Silt's native order book, and signs for siltapp.io. Every account signs with ML-DSA-65, a post-quantum signature scheme.

## What it does

- **Accounts.** Create an account (24-word recovery phrase, ML-DSA-65), import one, or watch any address. The import screen shows the full address before you import it. A mining account from the first Silt chain has its own link there, and takes its recovery phrase or its encrypted backup file. Show a recovery phrase behind your password. The import screen warns: “If you've used this phrase on any other chain (Bittensor, Polkadot, an exchange), create a new one for Silt instead.” An address book keeps named addresses to send to.
- **Portfolio.** SILT (free, and held by staking or open offers), and alpha per subnet split into staked and free. Alpha is valued at the order book's last trade price, read from the chain. There are no third-party price feeds.
- **Send and receive.** Send SILT or free alpha. Receive with a QR code.
- **Stake SILT.** Nominate up to 16 validators, add to your stake and unstake. Nominators are never slashed and unstake at once; SILT unstaked during an era earns nothing for that era. Rewards are paid per era, and unpaid ones can be paid out from the wallet.
- **Stake alpha.** Stake free alpha to a subnet validator or unstake it back to free. Neither trades.
- **Trade.** Silt's order book for each subnet, in the Swap screen and on each subnet's page. An order that fills now stops 5% past the best price unless you choose to go further; a limit order waits on the book. Part of an order can stay on the book as an open order with a refundable deposit: the result says so, and you can cancel it. There are no pools. The book's design credits Stellar's DEX.
- **Subnets.** A dashboard of every subnet, and registration of a new one at the current price.
- **Plain-word previews.** Before you sign, the wallet decodes the exact bytes it will sign and says what they do ("Place buy order: 120 SN12 at 0.05 SILT each, max 6 SILT"). It doesn't sign calls it can't describe.
- **siltapp.io.** siltapp asks the wallet to sign; it never holds keys. You choose which accounts a site sees, review every request in the wallet, and disconnect sites in Settings → Connected sites. Only siltapp.io and testnet.siltapp.io can ask; a developer build also lets pages on your own computer ask. The API is in [WALLET-DAPP-API.md](WALLET-DAPP-API.md).
- **Activity.** What this wallet sent, and whether it went through.
- **One wallet for both networks.** Before Silt mainnet starts, the wallet is on the testnet. It moves to mainnet by itself once the chain matches the genesis hash signed with the Silt release key and passes every other check (`apps/extension/src/ui/silt/chain/mainnet.ts`).
- **Fees.** Paid in SILT only. Every review shows the most the fee can be and warns when the account doesn't hold enough SILT.

**Mining accounts from the first Silt chain.** They keep their address and balance and sign with their own key (the runtime's legacy ML-DSA-65 signer, profile 11, context `silt-v2/legacy-mldsa65/v1`). Only accounts that mainnet's first block carried over can sign this way. The wallet checks the account's record on chain, and refuses to receive on or pay to one that has none.

## Install

Firefox 140 or newer, or Chrome 121 or newer (also Brave). Build it (below), then in Chrome or Brave open **Extensions**, turn on **Developer mode**, choose **Load unpacked** and pick `apps/extension/dist/chrome-mv3`. Setup opens in a tab: choose a password, then create, import or watch an account. Until Silt mainnet starts, the wallet uses the Silt testnet with no setup. **Settings → Network** also takes a local or custom node. If the wallet can't reach its node, every screen that needs the chain says so, with the reason, and it reconnects on its own.

## Build

Node.js 24 or newer and pnpm 11.6.0:

```sh
pnpm install --frozen-lockfile
node scripts/build-silt.mjs
```

The build writes `apps/extension/dist/chrome-mv3` and a SHA-256 inventory of every file (`silt-wxt-inventory.json`). Type-check with `pnpm --filter extension typecheck`; run the Silt tests with `pnpm --filter extension test:silt`.

To rebuild the Firefox package from its sources zip, run this after the install. The result, `apps/extension/dist/firefox-mv3`, has the same files as the package:

```sh
cd apps/extension
BUILD_TYPE=silt-release npx wxt build -b firefox
```

Release packages (Chrome and Firefox zips, the sources zip, `SHA256SUMS`, `release.json`) come from a clean tree with `node scripts/release-silt.mjs`, into `release/<version>/`.

## How it is built

| Part | Where | Notes |
| --- | --- | --- |
| Extension shell, vault, password, auto-lock | `apps/extension/src/core`, `packages/keyring` | From Talisman v3.7.1. Keys are encrypted at rest and never leave the background worker. |
| Signer | `apps/extension/src/core/silt/keys.ts` | bittensor-core (WebAssembly), ML-DSA-65 registration-free profile (`MlDsa65Fixed`, HashedAccounts profile 5). |
| Signer and backups of mining accounts (first Silt chain) | `apps/extension/src/core/silt/legacy.ts` | `@noble/post-quantum` ML-DSA-65. |
| Chain client | `apps/extension/src/ui/silt/chain` | JSON-RPC over WebSocket; SCALE and metadata through bittensor-core. Reads `System.Account`, `SubtensorModule.FreeAlpha`, `StakeInfoRuntimeApi`, `OrderBookRuntimeApi`, `Staking`, `Session`. `describe.ts` turns decoded calls into plain words. |
| Screens | `apps/extension/src/ui/apps`, `apps/extension/src/ui/domains` | Talisman v3.7.1's interface, on Silt's data. |
| Review and signing | `apps/extension/src/ui/silt` | Every screen and site request signs through `useSiltReview.ts` and `submit.ts`. |
| dApp connection | `apps/extension/entrypoints/silt-*.content.ts`, `src/common/siltDapp.ts`, `src/core/domains/dapp` | Content scripts on the allowed sites only; the background checks each site's origin. |
| bittensor-core WebAssembly | `apps/extension/src/vendor/bittensor-core`, `apps/extension/public/bittensor_core_wasm_bg.wasm` | Apache-2.0, built from the Silt Subtensor fork's SDK; see `BUILD.md` there. |

Pages build the exact bytes to sign; only the background holds keys and signs, after you confirm. The full payload (`call ++ extra ++ additional`) is signed, never a hash of it.

## Tested

`rehearsal/` drives the built extension in Chromium with throwaway wallets, on the Silt testnet or a private dev chain: accounts, sending SILT and alpha, staking, trading, subnets, site requests, the phrase and backup file of a mining account, and what happens when a window closes or a connection drops. See `rehearsal/README.md`.

## Source and licence

Silt Wallet is free software under the **GNU General Public License v3.0 or later**. See [LICENSE](LICENSE).

It is based on **[Talisman Wallet v3.7.1](https://github.com/TalismanSociety/talisman/tree/125ff52b45a3be8d57707cf7980b4ac8f08866f5)** (commit `125ff52b`, 30 June 2026), the last Talisman release under GPL-3.0. Later Talisman releases changed licence; nothing here comes from them. Thank you to the Talisman team. Version 4.2 uses Talisman's own interface: its screens, colours, components and staking and subnet dashboards, with Silt's name and logo. We removed Ethereum/EVM, Solana, Polkadot and every other chain, NFTs, cross-chain swaps, fiat on-ramps, price feeds, Ledger and other hardware wallets, WalletConnect, analytics, error reporting and the translations (4.2 is in English). Silt accounts, signing, the chain client, the transaction review and order-book trading are new. [Attribution and notices](SILT-NOTICE) · [Upstream README](UPSTREAM.md)

Bundled third-party code keeps its own licence: bittensor-core (Apache-2.0), `@noble/post-quantum` and the other `@noble`/`@scure` libraries (MIT), and the Inter and Unbounded typefaces (SIL OFL 1.1, `SILT-OFL-1.1` in the build). The build lists every bundled package with its licence text in `THIRD-PARTY-LICENSES.json`.

[Privacy](PRIVACY.md)
