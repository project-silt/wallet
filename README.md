# Silt Wallet

Silt Wallet is a Chromium extension for receiving SILT and subnet alpha, nominating chain validators, staking alpha and trading on Silt’s order book. The popup and full-page dashboard share an encrypted vault. Accounts use ML-DSA-65 signatures. You can also watch a public address while its signing key stays in siltcli.

The wallet privacy policy explains what stays on your device, what the node receives when you connect, and what a transaction publishes. [Silt Wallet privacy policy](PRIVACY.md)

## Install

For a standalone mainnet wallet, download the ZIP from [Silt Wallet releases](https://github.com/project-silt/wallet/releases) and verify its signed checksum using the release instructions. The original chain bundle has a separate signed manifest. In Chrome or Brave, open **Extensions**, enable **Developer mode**, and choose **Load unpacked**. Select the directory that directly contains `manifest.json`. Choose **Get Started** and set a vault password. You can then watch an address, create a signing account, or restore a browser wallet backup. To watch a CLI mining account, paste its public receiving address. [Wallet user guide](https://project-silt.github.io/docs/browser-wallet.html) · [Verify a Silt release](https://github.com/project-silt/silt/blob/main/packages/silt-testnet/RELEASE-MANIFEST.md)

## Build

Use Node.js 24 and pnpm 11.6.0. From the repository root run

```sh
pnpm install --frozen-lockfile
node scripts/build-silt.mjs
```

Load `apps/extension/dist/chrome-mv3` into the browser. This build connects to local nodes. To produce a mainnet wallet, pin the public HTTPS endpoint and the genesis hash from the signed chain release before building. [Network configuration and verification](SILT.md)

## Source and license

The wallet uses Talisman’s extension, account vault and dashboard under GPL-3.0-or-later. The source and notices accompany the wallet. [License](LICENSE) · [Upstream attribution](SILT-NOTICE) · [Signing module](crypto/README.md)

The upstream developer guide covers the wider extension workspace, translations and test commands. [Talisman developer documentation](https://github.com/TalismanSociety/talisman/blob/125ff52b45a3be8d57707cf7980b4ac8f08866f5/README.md)
