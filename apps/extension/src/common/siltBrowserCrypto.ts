// SPDX-License-Identifier: GPL-3.0-or-later
// Silt runs in a secure extension context. The legacy packages importing Node
// crypto here use the browser Web Crypto API for their randomness.
export default globalThis.crypto
