// SPDX-License-Identifier: GPL-3.0-or-later
const PORT_SUFFIX = process.env.BUILD !== "production" ? `-${process.env.BUILD}` : ""
export const PORT_EXTENSION = `silt-wallet-extension${PORT_SUFFIX}`
export const DEBUG = process.env.BUILD === "dev" || process.env.DEBUG === "true"
export const TEST = process.env.NODE_ENV === "test"
export const IS_FIREFOX = typeof navigator !== "undefined" && /Firefox/i.test(navigator.userAgent)

export const RELEASE_NOTES_URL = "https://github.com/project-silt/wallet/releases"
export const SUPPORT_URL = "https://github.com/project-silt/wallet/issues"
// siltapp's in-app faucet (Lee, Dec 19)
export const FAUCET_URL = "https://testnet.siltapp.io/portal-next/#/faucet"
export const PRIVACY_POLICY_URL = "https://github.com/project-silt/wallet/blob/main/PRIVACY.md"

// Images
export const UNKNOWN_TOKEN_URL = "/images/unknown-token.svg"
export const UNKNOWN_NETWORK_URL = "/images/unknown-network.svg"
