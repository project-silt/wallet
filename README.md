# Silt Wallet

[Silt](https://project-silt.github.io/) is a universal incentive layer for work. This Chromium extension connects to its [chain](https://github.com/project-silt/silt). Create a quantum-resistant account, link an existing Bittensor key, or watch a public address. Use the popup or open the full-page wallet to view balances, stake SILT and subnet alpha, and trade on the Alpha Market.

## Build and install

Use Node.js 24 and pnpm 11.6.0. From the root of this repository run:

```sh
pnpm install --frozen-lockfile
node scripts/build-silt.mjs
```

In Chrome or Brave, open Extensions, enable **Developer mode**, choose **Load unpacked**, and select **apps/extension/dist/chrome-mv3**. The default build connects to a local Silt node. Verify the node’s genesis before funding an account. [Build and operator guide](SILT.md) · [Wallet documentation](https://project-silt.github.io/docs/browser-wallet.html) · [Start a Silt node](https://github.com/project-silt/silt/blob/main/docs/launch.md)

The bundled signing module can be rebuilt using the Rust source and locked dependencies in this repository. [Signing module](crypto/README.md)

## Source and licenses

Silt Wallet is based on the Talisman v3.7.1 source tree. It retains the GPL-3.0-or-later license and the notices for the Apache-2.0 Silt components and other dependencies. [License](LICENSE) · [Silt fork and upstream attribution](SILT-NOTICE) · [Upstream project documentation](UPSTREAM.md)
