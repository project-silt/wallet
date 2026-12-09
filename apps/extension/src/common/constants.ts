// SPDX-License-Identifier: GPL-3.0-or-later
const PORT_SUFFIX = process.env.BUILD !== "production" ? `-${process.env.BUILD}` : ""
export const PORT_EXTENSION = `silt-wallet-extension${PORT_SUFFIX}`
export const DEBUG = process.env.BUILD === "dev" || process.env.DEBUG === "true"
export const TEST = process.env.NODE_ENV === "test"
export const IS_FIREFOX = typeof navigator !== "undefined" && /Firefox/i.test(navigator.userAgent)
