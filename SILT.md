# Silt Wallet

Silt Wallet starts from the complete Talisman v3.7.1 source tree. The extension uses Talisman’s onboarding, password vault, account drawer, popup, and full-page dashboard. Silt adds account recovery, ML-DSA-65 and sr25519 signing, balances, staking, markets, miner rewards and purchase plans. [Pinned upstream release](https://github.com/TalismanSociety/talisman/tree/125ff52b45a3be8d57707cf7980b4ac8f08866f5) · [Fork attribution](SILT-NOTICE)

## Open the installed build

1. Open `brave://extensions` or `chrome://extensions`. Turn on **Developer mode**, choose **Load unpacked**, then select **apps/extension/dist/chrome-mv3** in the wallet checkout.
2. The welcome tab opens automatically on first install. Select **Get Started**, then choose and confirm a password. This password unlocks the vault on this device.
3. We recommend **Create a new account** for holding SILT and subnet alpha. The account signs transactions with quantum-resistant ML-DSA-65. Reveal the 24 recovery words, record them privately in order, and answer the backup check. These words recover the default quantum-resistant Silt account on a new installation.
4. Open the wallet. **Receive** shows the address where you can receive SILT and subnet alpha. Use the toolbar icon for the popup or open the dashboard for a full browser tab.
5. In the Silt portfolio, open the network settings. Choose **Personal localnet** (port 9944) or **Private testnet** (port 19945). On the first connection, compare the genesis hash with your node. Use `./silt-testnet status --json` for the private network. Each endpoint remembers its own verified genesis. The same Silt address can have different balances on each chain. [Five-node testnet walkthrough](https://github.com/project-silt/silt/blob/main/packages/silt-testnet/PRIVATE-NETWORK.md)

If the old wallet is already open, **Load unpacked** installs the full fork alongside it. Choose the folder ending in `apps/extension/dist/chrome-mv3`. Reloading the older preview leaves you in its existing interface. After a rebuild to the same folder, use **Reload** on the full fork’s extension card.

## Unstake to your wallet

Under **Staking**, select SILT to unstake a nomination or a validator self-bond. On a v29 chain with instant exits activated, the signed transaction returns the amount to your spendable SILT. A validator exit must leave enough self-funded validators available. A chain running the earlier rules queues the exit and offers **Collect unlocked SILT** when its requirements are met.

Select a subnet token to unstake alpha. The wallet returns that token to its free balance. You can hold or transfer the alpha there, or sell it separately on the Alpha Market. The unstake can complete with an empty book when its fee is paid in SILT.

## Bring an existing account

- **A Silt recovery phrase** restores the same quantum-resistant account. Choose a password for the new installation.
- **An encrypted Silt wallet backup** can move a supported account from the earlier wallet. Enter the backup’s password to open the file and the new wallet’s password to protect the imported account.
- **A Bittensor recovery phrase** imports an sr25519 signing key. Supply the original derivation path and optional phrase passphrase if you used them. **Receive on Silt** shows the address that owns funds on Silt. Expand **Linked Bittensor identity** to see the original Substrate address. Importing preserves the classical signing key. For future deposits, you can create a separate quantum-resistant Silt account.
- **Watch a Silt address** in Add Account lets you follow a CLI wallet’s public address without transferring a key. Your existing CLI wallet continues to sign for it.

For a Silt signing account, export its encrypted backup from the individual account menu. Talisman’s bulk JSON export covers its polkadot.js-compatible accounts. A raw CLI `wallet.key` and an encrypted Silt wallet JSON are different file formats.

## Build from source

From this directory use the repository’s pinned pnpm version. Node 24 or a compatible newer version, the required browser build dependencies, and network access for the first dependency install are needed. The build generates the Polkadot API descriptors, compiles the WXT extension and records SHA-256 hashes for its unpacked files.

```sh
pnpm install --frozen-lockfile
node scripts/build-silt.mjs
```

The default build connects to local nodes. For a future public testnet build, set both `SILT_TESTNET_RPC` to its exact HTTPS RPC URL and `SILT_TESTNET_GENESIS` to its verified 32-byte genesis hash before building. Use a separate output directory for that release. The build adds one HTTPS origin to the extension permissions and pins its endpoint and genesis in the wallet. In a disposable Brave profile, a test relay forwarded reads from a reserved test hostname to the real private observer. The wallet rejected a different genesis and accepted the pinned chain. A public deployment still needs its own DNS, TLS and availability checks. [Optional profile test](https://github.com/project-silt/silt/blob/main/substrate/localnet/verified-private-v20-wallet-public-profile.json)

## Verify an unpacked installation

The v22 source build shows **SDK v22** in the browser’s extension version name. Runtime v22 reads a funded market in pages. Runtime v20 and v21 keep their original book format. The market guide covers paged browsing, direct cancellation by order ID, and the per-buy execution limits. [Wallet market guide](https://github.com/project-silt/silt/blob/main/docs/browser-wallet.md#read-the-portfolio)

From the wallet repository root, set `SILT_CHROMIUM` to a Chromium executable that supports unpacked extensions. The test uses temporary profiles. For optional chain integration tests set `SILT_CHAIN_ROOT` to the absolute path of a matching Silt chain checkout and `SILT_WALLET_BIN` to a native `silt-wallet` executable to also run finalized transfers on a disposable Docker localnet using the locally built `silt-sdk:subnet-v20` image.

```sh
node playwright/silt-wallet.mjs
```

Recovery words and passwords generated during these tests stay out of the receipts and screenshots. [Browser acceptance test](playwright/silt-wallet.mjs) · [Disposable node fixture](https://github.com/project-silt/silt/blob/main/substrate/localnet/sdk_full_wallet.py)

## Localnet audit

The popup and dashboard discard the previous network’s balances, drafts and unsigned reviews when the active endpoint or genesis changes in another tab. In a three-tab browser test, a delayed private-testnet balance read and a delayed unsigned review both spanned a switch to the personal localnet. Both pages displayed the new chain before the old responses were released. No old review or balance reappeared. The test supplied a funded account read for the unsigned review and sent zero transactions. [Local build evidence](https://github.com/project-silt/silt/blob/main/substrate/localnet/verified-private-v20-wallet-networks.json) · [HTTPS profile evidence](https://github.com/project-silt/silt/blob/main/substrate/localnet/verified-private-v20-wallet-public-profile.json)

The upstream archive supplied 2,617 files. The standalone wallet retains the upstream application sources and omits the upstream organization’s workflow files. The unpacked build records a SHA-256 hash for each distributed file. A fresh Brave profile starts the extension’s own onboarding tab. The account tests cover password changes, encrypted backup recovery, incorrect passwords, damaged backups, both Silt signing schemes and signing-key access.

On a disposable NPoS localnet, the browser sent 0.099 SILT from a newly created quantum-resistant account funded with 0.100 SILT. The recipient received 0.099 and the sender spent 0.001 on the fee. An imported sr25519 development account completed the same transfer. A zero-SILT sender then reviewed a one-grain GAMMA transfer. With an empty bid book, the wallet stopped before signing and the sender’s balances and nonce held steady. With a funded bid the transfer finalized, using 0.01 GAMMA to cover the fee. The watched recipient’s Send button was disabled. The separate native client read these balances at finalized blocks. [Localnet receipt](https://github.com/project-silt/silt/blob/main/substrate/localnet/verified-browser-full-talisman-v20.json)

## Dependency and release verification

The December 2026 review checked the production lock and the full development and build lock. Each scan reports the same two upstream advisories. The build packages only the plain JavaScript implementation of `bigint-buffer`, and disables compilation of its native addon. It excludes both the `elliptic` package and the private copy in ethers v5. The Ledger transaction decoder uses the maintained ethers v6 public-key functions. Silt account keys continue to sign through the existing wallet WASM. A build guard checks the emitted modules on every build. [Release evidence](SILT-DEPENDENCIES.json) · [Native bigint advisory](https://github.com/advisories/GHSA-3gc7-fjrx-p6mg) · [Elliptic advisory](https://github.com/advisories/GHSA-848j-6mx2-7j84)

For a fresh review, use a new output and inventory directory. The npm audit commands return exit code 1 when they report advisories. The review script checks that the registry returned a complete report and rejects every unreviewed advisory, changed affected version, missing entrypoint and changed packaged file.

```sh
review_dir="$(mktemp -d)"
pnpm install --frozen-lockfile
pnpm audit --prod --json > "$review_dir/production.json"
pnpm audit --json > "$review_dir/full.json"
SILT_BUNDLE_AUDIT_DIR="$review_dir/modules" \
  node scripts/build-silt.mjs --output "$review_dir/wallet"
node scripts/check-silt-dependencies.mjs "$review_dir/production.json" \
  "$review_dir/full.json" "$review_dir/modules" "$review_dir/wallet"
```

The full wallet workspace passed 1,528 tests in 149 files. The signer SDK passed its ten interoperability tests. Fresh Brave profiles completed recovery, password checks, both signing schemes, a GAMMA-funded fee, an empty-book refusal, and the HTTPS pinning rehearsal. The historical unpacked release matched every file hash of the tested loopback artifact. [Loopback browser receipt](https://github.com/project-silt/silt/blob/main/substrate/localnet/verified-dependency-review-wallet-local.json) · [HTTPS rehearsal](https://github.com/project-silt/silt/blob/main/substrate/localnet/verified-dependency-review-wallet-https.json)

The installed package includes the GPL license, Silt notices, Rust signing-library notices and a JavaScript package license index. Fourteen npm distributions shipped a declaration without a standalone license file. Their upstream notices and source references accompany the wallet in `SILT-PACKAGE-NOTICES.txt`. Distribute the corresponding wallet fork source, lockfile, build scripts and signer source alongside a released wallet. The public-profile rehearsal uses an example hostname and a local read-only relay. The final testnet build needs the deployed HTTPS endpoint and the independently checked genesis hash.
