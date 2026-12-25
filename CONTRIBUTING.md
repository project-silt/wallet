# Contributing to Silt Wallet

Open an issue or pull request at https://github.com/project-silt/wallet. Keep changes Silt-only: the wallet supports one chain on purpose.

Before a pull request: `npx tsc --noEmit -p apps/extension`, `node scripts/build-silt.mjs`, and, for anything that signs or reads the chain, the rehearsal in `rehearsal/` against a dev node. Use test wallets only; never put real recovery phrases, keys or backups in issues, logs or tests.

Contributions are licensed under GPL-3.0-or-later, the licence of this repository.
