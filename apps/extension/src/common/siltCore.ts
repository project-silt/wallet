// SPDX-License-Identifier: GPL-3.0-or-later
// Loads bittensor-core (Apache-2.0, built from the Silt Subtensor fork's SDK) as WebAssembly.
// Used by the background for keys and by the wallet pages for SCALE encoding.
import init, * as core from "../vendor/bittensor-core/bittensor_core_wasm.js"

export type SiltCore = typeof core

let ready: Promise<SiltCore> | undefined

export const loadSiltCore = (): Promise<SiltCore> => {
  ready ??= init({
    module_or_path: chrome.runtime.getURL("bittensor_core_wasm_bg.wasm"),
  })
    .then(() => core)
    .catch((error) => {
      ready = undefined
      throw error
    })
  return ready
}
