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
| `legacy-live.ts` | the wallet's Silt v1 signer on that chain: spends from the public v1 test account, an old-domain signature is refused, and so is an sr25519 signer (Custom 28) |
| `dapp.ts` | the dApp connection from a test page: connect, accounts, network, every refusal code, a decoded review, InsufficientFee, revoke |
| `devtx.ts`, `enable.ts`, `seed.ts`, `state.ts` | dev-only helpers: //Alice signing as a fixed ML-DSA-65 key (its public dev seed; the chain refuses sr25519), a read-only check that post-quantum accounts are on and classical signers off, chain state dump |
