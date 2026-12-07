# Build and verify Silt Wallet

The same account holds SILT and subnet alpha. Its 24 recovery words restore the account on another installation. The browser password unlocks the vault on this device. Owners of command-line wallets can add a watch-only address without moving their signing key. [Using the wallet](https://project-silt.github.io/docs/browser-wallet.html)

## Build for a network

Install Node.js 24 and pnpm 11.6.0. Run `pnpm install --frozen-lockfile` from the wallet repository root. To build for a node on this computer, run `node scripts/build-silt.mjs`. The unpacked extension is in `apps/extension/dist/chrome-mv3`. In the chain workspace, `node scripts/build-silt.mjs --output ../../dist/silt-wallet` from this wallet directory rebuilds the local extension in `dist/silt-wallet`.

The mainnet build pins both the genesis hash and the observer’s ML-DSA-65 certificate. Build from the reviewed release checkout. The public certificate is in this repository.

```sh
export SILT_MAINNET_RPC=https://rpc.siltnetwork.org/
export SILT_MAINNET_GENESIS=0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b
export SILT_MAINNET_RPC_CERT="$PWD/transport/deploy/rpc-mainnet-public.pem"
node scripts/build-silt.mjs --output ./dist/silt-mainnet-wallet
```

The extension opens a WebSocket to `/pq-rpc` and establishes a second TLS 1.3 connection all the way to the observer. That connection requires the release certificate and X25519MLKEM768 key exchange for balances, indexed history and signed submissions. A certificate mismatch stops the request. Replacing the observer certificate requires a wallet update. Mainnet users need no connector. For a local node, build a separate local wallet without the three release variables.

## Install and recover

1. In Chrome or Brave, open **Extensions**, enable **Developer mode** and select **Load unpacked**. Choose the output directory containing the wallet’s `manifest.json`.
2. Choose **Get Started** and set a browser vault password. To follow a mining wallet, select **Watch a Silt address** and paste its public receiving address. To create an account, select **Create a Silt account**, write down the 24 recovery words privately and complete the word check.
3. Open **Receive** to copy the Silt address. The mainnet distribution verifies the pinned genesis automatically. A local build lets you choose a loopback node under **Silt Network → Advanced**.
4. To verify a backup, install the wallet in a separate browser profile. Choose **Restore a recovery phrase** and check that the entire address matches before funding it.

The individual account menu exports an encrypted Silt JSON backup. To import it, select **Choose backup file** and enter the password you chose at export. For a mining account created in siltcli, select **Watch a Silt address** on either the account setup or backup import screen, then paste the public receiving address. The CLI holds its key. A Bittensor account holder can create a Silt account and register its public address with the subnet they participate in.

Unpacked extensions update manually. Verify the replacement wallet first, rebuild or extract it to the same directory, then select **Reload** on the existing extension card. Back up recovery material before removing the extension or deleting the browser profile.

Chrome Web Store installs receive updates after the publisher uploads a higher-numbered release to the same listing, Google approves it and the release is published. Pushing source to GitHub alone does not trigger this process. The mainnet build requires desktop Chrome 131 or later for its connection to the wallet endpoint. [Updating a Chrome Web Store item](https://developer.chrome.com/docs/webstore/update/)

## Choose where staking rewards go

On a network with configurable staking payouts, open **Staking**, choose **SILT** and select a validator. Under **Future SILT staking rewards**, choose **Keep in free balance** to have the network pay SILT into that balance or **Automatically add to my stake** to compound. Review and sign once. The chain applies the choice even when the wallet is closed.

To change an existing position, choose **Change reward destination** in the same tab. The choice applies to the account's chain staking rewards. If a purchase plan is active, its share is reserved first. Subnet alpha keeps its own staking rules.

## Test the release build

The installed-browser test creates a temporary profile, walks through password setup, restores an account and checks that a watch-only account cannot sign. Set `SILT_CHROMIUM` to the executable of a Chromium browser that permits unpacked extensions.

```sh
pnpm test
node playwright/silt-wallet.mjs
node playwright/silt-only-ux.mjs ./dist/silt-mainnet-wallet
node playwright/silt-click-audit.mjs ./dist/silt-mainnet-wallet
```

Run the browser suites together with `pnpm test:silt:ux ./dist/silt-mainnet-wallet`. They install the unpacked build in disposable Chromium profiles. The edge-case suite checks narrow screens, long balances and names, stale account links, and returning to unfinished tasks. Set `SILT_AUDIT_OUTPUT` to a new directory to save screenshots, per-check results and the suite summary. Optional scenarios appear as skipped when their fixtures are absent. Set `SILT_PREVIOUS_EXTENSION` to the previous unpacked release for a mixed-account upgrade. Set `SILT_CLASSICAL_EXTENSION` to an older build with classical-key import to check migration of a historical address.

To verify an incoming payment end to end, set `SILT_PUBLIC_TRANSFER_ID` to the ID of a recent direct transfer in the recipient’s history and run `silt-only-ux.mjs`. The test watches the public receiving address in a fresh profile and compares the amount, sender, inclusion status and transaction ID shown in the wallet with the mainnet receipt.

For finalized transaction tests, also set `SILT_CHAIN_ROOT` to the matching Silt chain checkout and `SILT_WALLET_BIN` to the native `silt-wallet` executable. Have Docker running and build the operator image named in the chain’s Docker guide. Set `SILT_EXTENSION` when testing a nondefault build directory and `SILT_WALLET_RECEIPT` to a new file path to save the results. The fixture runs a temporary node with disposable accounts. [Browser test](playwright/silt-wallet.mjs) · [Operator image](https://github.com/project-silt/silt/blob/main/packages/silt-testnet/docker/README.md) · [Check an HTTPS wallet endpoint](https://github.com/project-silt/silt/blob/main/packages/silt-testnet/TRANSPORT-SECURITY.md)

## Review the release contents

Every build writes `silt-wxt-inventory.json` with the SHA-256 of each packaged file. Publish the distribution’s own hash in the signed release manifest. Ship the license, dependency notices and corresponding source alongside the distribution. The ML-DSA-65 signing module can be rebuilt from its Rust source. [Signing module](crypto/README.md) · [Release verification](https://github.com/project-silt/silt/blob/main/packages/silt-testnet/RELEASE-MANIFEST.md)

For a GitHub wallet release, write the changelog and upload the signed ZIP, its `.sha256` and `.sha256.sig` companions, and `release-public.pem` to the draft before publishing. The **Wallet release notes** workflow verifies the public files against the founding key, writes the verification commands, and marks the newest stable release **Latest**. Use **Run workflow** for a read-only preview of an existing published tag. Publish from GitHub or an authenticated maintainer CLI. Releases created by another workflow’s built-in `GITHUB_TOKEN` do not trigger downstream release workflows.


Review both the production and build dependency trees before publication. Execute these commands in order. The registry audit exits with code 1 when it reports advisories. Inspect both JSON reports before proceeding.

```sh
review_dir="$(mktemp -d)"
pnpm audit --prod --json > "$review_dir/production.json"
pnpm audit --json > "$review_dir/full.json"
SILT_BUNDLE_AUDIT_DIR="$review_dir/modules" \
  node scripts/build-silt.mjs --output "$review_dir/wallet"
node scripts/check-silt-dependencies.mjs "$review_dir/production.json" \
  "$review_dir/full.json" "$review_dir/modules" "$review_dir/wallet"
```

The Silt-only interface no longer uses DOMPurify. The build checks that it is absent from the compiled JavaScript and package notices. To repeat this check on a release ZIP, check out its source tag, install the locked build dependencies and run the following command against the extracted directory containing `manifest.json`.

```sh
node scripts/check-silt-sanitizer.mjs /path/to/extracted-wallet --expect-absent
```

The checker compares advisory IDs, affected versions and the modules actually packaged. It also checks the JavaScript license inventory, extension permissions and file hashes. Two entries in the dependency lock have specific reviewed dispositions. The browser uses the JavaScript implementation of `bigint-buffer`. The native addon and affected `elliptic` signing code are absent from the bundle. A changed advisory, version or unexpected bundled module requires a new review. [Dependency review](SILT-DEPENDENCIES.json)
