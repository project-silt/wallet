# Wallet rehearsal

Drives the built extension in Chromium (Playwright) against a private Silt v2 dev node, with throwaway wallets only, and screenshots every screen.

Needs: Docker, the `siltcli-devnode-runner:1` image, a Silt v2 dev `node-subtensor` build, the siltcli v2 SDK (its role tests create subnets, hotkeys and stake), a Chromium for Testing binary, and the bittensor-core Node build (`wasm-pack --target nodejs`, see `src/vendor/bittensor-core/BUILD.md`).

```sh
node scripts/build-silt.mjs
cd rehearsal
SILT_DEVNODE_DIR=… SILTCLI_SDK=… SILT_CORE_NODE=… ./fresh.sh   # fresh chain on 127.0.0.1:39944, seeded order book
SILT_CORE_NODE=… CHROMIUM=… node shots.ts                       # screenshots go to rehearsal/screenshots (or $OUT)
docker rm -f silt-wallet-v2-devnode
```

| Script | Does |
| --- | --- |
| `fresh.sh` | starts the dev node with temporary state, turns on HashedAccounts, runs the siltcli role tests, seeds bids and asks on subnet 2 |
| `shots.ts` (needs `fresh.sh`'s seeded subnet 2, not yet ported to the NPoS chain) | setup, create account, network, funding from //Alice, buy, limit sell, cancel, unstake, stake, send SILT and alpha, legacy and watch accounts, activity, settings, lock and unlock; fails on any page error |
| `npos.sh` | starts a short-lived Silt v2 NPoS dev chain (`silt-npos-single`) on 127.0.0.1:29981 from W1's rc4 build (`silt-a13-bin-rc4` volume); only while no heavy Rust build runs |
| `staking.ts` | D11 on that chain: bond and nominate, rewards and payout, instant unstake, no auto-buy tab, and a siltapp-style order through the dApp API to final |
| `v1-move.ts` | the Silt Wallet 3 → 4 move: the welcome screen's Silt Wallet 3 option with a real 3.x phrase and a real 3.x backup file (exported by Silt Wallet 3.7.9), same address and balance, the Start earning card dismissed, then staking through it (pre-filled amount, validator ticked, two-step review) |
| `trade.ts` | the order book and alpha on a chain with asks (the testnet after its first epoch): buy by taking the best asks (filled in full), a resting limit sell and its cancel, alpha unstake and restake, an alpha send; `FUNDER_SEED`, optional `NETUID` and `SPEND` |
| `network.ts` | 4.0.3: a new wallet is on the testnet with no setup; mainnet can't be picked before launch; an unreachable node shows "Not connected" (reason, Try again, Network settings) on Portfolio, Trade, Stake and Send, with no spinner or "SNundefined"; a wallet saved on 4.0.2's empty mainnet entry moves to the testnet |
| `addresses.ts` | 4.1 address rules (ADDRESS-WORDING.md) on a live chain: a new account's Receive shows its silt_ address (checked against bittensor-core) with "Also works: 5…"; a fresh account's silt_ address goes straight to review and is paid; Bittensor, Polkadot-format, EVM and silt_-typo addresses refused with their own message; a known 5… address marked "✓ Silt account" and straight to review; an unknown 5… address stops on the red screen (Enter goes back, Continue needs the tick box), then signs and lands once confirmed. Spends FUND SILT from FUNDER_SEED |
| `stake-live.ts` | 4.1 staking on a live chain: stake with one signature, then unstake everything with one, each read back from the chain. Moves FUND SILT from FUNDER_SEED |
| `trade-live.ts` | 4.1 trading on a live chain: buy and sell now, rest a limit order and cancel it, the 5% price cap, the registration page, and screenshots of every page |
| `mainnet-switch.ts` | launch day, with the browser standing in for both servers: waiting for the signed genesis hash, refusing a wrong chain, moving by itself, and a restarted mainnet |
| `mainnet.ts` | the mainnet checks against the live servers; reads only |
| `test-build.ts` | a copy of the build that trusts a test key for the signed genesis hash, for rehearsals |
| `h5-files.ts`, `h5.ts` | the H5 rehearsal: its signed files read by the shipping wallet (refused) and by a test copy; then the whole wallet against the H5 server |
| `clipboard.ts` | "Copy the words": the warning, and the clipboard cleared after 60 seconds only if it still holds the phrase |
| `store-shots.ts` | the five 1280×800 store screenshots, from the testnet |
| `wallet.ts` | shared: open the built extension and make a throwaway wallet |
| `legacy-live.ts` | the wallet's Silt v1 signer on that chain: spends from the public v1 test account, an old-domain signature is refused, and so is an sr25519 signer (Custom 28) |
| `dapp.ts` | the dApp connection from a test page: connect, accounts, network, every refusal code, a decoded review, InsufficientFee, revoke |
| `devtx.ts`, `enable.ts`, `seed.ts`, `state.ts` | dev-only helpers: //Alice signing as a fixed ML-DSA-65 key (its public dev seed; the chain refuses sr25519), a read-only check that post-quantum accounts are on and classical signers off, chain state dump |
| `v1-move42.ts` | 4.2: a Silt v1 phrase (both accounts looked up, the one in use proposed), the 3.x backup file (`V1_BACKUP`, `V1_BACKUP_PASSWORD` for a real one), a wrong password, a damaged file |
| `v1-send42.ts` | 4.2: the public v1 test account sends SILT on a dev chain that carried it over, added as a custom node |
| `netchange42.ts` | 4.2: the network changes during a review, and right after Confirm, on every screen that signs; `BROKEN=1` a node that can't be checked, `OTHER=ws://…` another chain |
| `activity44.ts` | 4.4 Activity: a new wallet on the testnet, the indexer's answer replaced by recorded rows (with a staking reward and a failed send) and two entries in the wallet's own log; checks received, sent, swap, reward and failed entries, a pending send, and a send merged with its indexed entry, in the popup and full screen. Sends nothing |
| `limits436.ts` | 4.3.6: on a given runtime (`CODE_SHA256`, `SPEC`), how many payouts fit in one transaction, 2 payouts in a block, and Send Max on a private chain (`ONLY=payouts` reads only). The wallet's 2 is at the edge on spec 507: rerun this before any release that follows a change to payout weight or block limits |
| `staker42.ts` | starts a throwaway testnet staker, so that a payout can be shown once its era has ended |
| `subnets42.ts` | 4.2: alpha staking, a first stake on a hotkey without any, the dashboard (offline too) and a registration the account can't pay for; gives its funds back (`account42.ts`, or `giveback42.ts` after a stopped run) |
| `register42.ts` | 4.2: registers one subnet for real (REGISTER=yes burns the price), or looks at one again (NETUID) |
| `devmode44.ts` | 4.4: subnet developer mode. Off by default: no "Register a subnet" on the subnets page and no Subnet tools; on: Settings → Subnet tools registers a subnet (form only), lists hotkeys, looks one up with its weights, and shows a subnet's emissions split, each checked against the chain. Reads only, never funded. The other scripts that register (`register-local`, `register-window`, `register42`, `subnets42`, `progress42`, `netchange42`, `polish44`, `trade-live`) open the form there through `openRegisterSubnet` in `wallet.ts` |
| `progress42.ts` | 4.2: the failed, unread, unknown and expired results, in a build of its own from `wxt.stub.config.ts` that never signs |
