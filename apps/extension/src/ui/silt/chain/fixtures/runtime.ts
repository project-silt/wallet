// SPDX-License-Identifier: GPL-3.0-or-later
// Test helper: bittensor-core and the Silt v2 NPoS runtime metadata, loaded in Node.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import * as core from "../../../../vendor/bittensor-core/bittensor_core_wasm.js"

const here = dirname(fileURLToPath(import.meta.url))
let loaded = false

export function nodeCore() {
  if (!loaded) {
    const wasm = readFileSync(join(here, "../../../../../public/bittensor_core_wasm_bg.wasm"))
    core.initSync({ module: wasm })
    loaded = true
  }
  return core
}

/**
 * A runtime as SiltClient builds it: the silt-npos-single dev chain (spec 500) by default, or
 * "testnet-502" for the public testnet's runtime.
 */
export function nposRuntime(name: "npos" | "testnet-502" = "npos") {
  const c = nodeCore()
  const info = JSON.parse(readFileSync(join(here, `${name}-metadata.json`), "utf8"))
  const raw = gunzipSync(readFileSync(join(here, `${name}-metadata.scale.gz`)))
  // Option<OpaqueMetadata>: 0x01, compact length, bytes (see SiltClient.loadRuntime).
  const mode = raw[1] & 3
  const skip = mode === 0 ? 1 : mode === 1 ? 2 : 4
  return new c.Runtime(
    new Uint8Array(raw.subarray(1 + skip)),
    info.specVersion,
    info.transactionVersion,
    42
  )
}
