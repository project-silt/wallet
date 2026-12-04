# Silt Wallet

Silt Wallet is a Chromium extension for receiving SILT and subnet alpha, nominating chain validators, staking alpha and trading on Silt’s order book. The popup and full-page dashboard share an encrypted vault. Accounts use ML-DSA-65 signatures. You can also watch a public address while its signing key stays in siltcli.

## Install

For mainnet, use the wallet named in Silt’s signed release manifest and verify its hash before installing. In Chrome or Brave, open **Extensions**, enable **Developer mode**, and choose **Load unpacked**. Select the directory that directly contains `manifest.json`. The wallet opens its welcome page so you can create a vault and back up your 24 recovery words. [Wallet user guide](https://project-silt.github.io/docs/browser-wallet.html) · [Verify a Silt release](https://github.com/project-silt/silt/blob/main/packages/silt-testnet/RELEASE-MANIFEST.md)

## Build

Use Node.js 24 and pnpm 11.6.0. From the repository root run

```sh
pnpm install --frozen-lockfile
node scripts/build-silt.mjs
```

Load `apps/extension/dist/chrome-mv3` into the browser. This build connects to local nodes. To produce a mainnet wallet, pin the public HTTPS endpoint and the genesis hash from the signed chain release before building. [Network configuration and verification](SILT.md)

## Source and license

The wallet uses Talisman’s extension, account vault and dashboard under GPL-3.0-or-later. The source and notices accompany the wallet. [License](LICENSE) · [Upstream attribution](SILT-NOTICE) · [Signing module](crypto/README.md)
