// SPDX-License-Identifier: GPL-3.0-or-later
// The genesis hash of Silt mainnet, signed by Lee with the release key on launch morning
// (WALLET-MAINNET-CHECKS.md, agreed with W7). The hosts below aren't trusted: a file counts only
// if its signature is valid over the bytes as fetched, and anything else counts as no file.
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js"
import { RELEASE_KEY } from "./releaseKey"

/** Both files at each: `.json` and `.sig`. The second is GitHub's copy of the website's source. */
export const GENESIS_HOSTS = [
  "https://siltnetwork.org/mainnet-genesis",
  "https://raw.githubusercontent.com/project-silt/project-silt.github.io/main/mainnet-genesis",
]
const SIGNATURE_LENGTH = 3309
const MAX_JSON = 2048
const TIMEOUT = 8_000

export type SignedGenesis = {
  /** a higher one replaces the hash, if a launch had to be redone */
  sequence: number
  genesis: string
  v1Genesis: string
  v1Height: number
  /** v1's hash of its last block */
  v1Block: string
  exportSha256: string
}

/** One line, these nine keys in this order, lower-case hex, a newline at the end. Nothing else. */
const LAYOUT =
  /^\{"format":"silt-mainnet-genesis-v1","sequence":([1-9]\d{0,8}),"chain":"silt-mainnet-v2","genesis_hash":"(0x[0-9a-f]{64})","v1_genesis_hash":"(0x[0-9a-f]{64})","v1_height":([1-9]\d{0,8}),"v1_block_400000_hash":"(0x[0-9a-f]{64})","export_sha256":"([0-9a-f]{64})","raw_spec_sha256":"[0-9a-f]{64}"\}\n$/

const keyBytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

/** The signature first, over the exact bytes; only then is the text read. */
export function readSignedGenesis(
  json: Uint8Array,
  signature: Uint8Array,
  key = RELEASE_KEY
): SignedGenesis | undefined {
  if (json.length > MAX_JSON || signature.length !== SIGNATURE_LENGTH) return undefined
  try {
    if (!ml_dsa65.verify(signature, json, keyBytes(key))) return undefined
    const m = LAYOUT.exec(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(json))
    if (!m) return undefined
    return {
      sequence: Number(m[1]),
      genesis: m[2],
      v1Genesis: m[3],
      v1Height: Number(m[4]),
      v1Block: m[5],
      exportSha256: m[6],
    }
  } catch {
    return undefined
  }
}

/** A file's raw bytes, never from the cache. Stops as soon as it is longer than `limit`. */
async function fetchBytes(url: string, limit: number): Promise<Uint8Array> {
  const res = await fetch(url, {
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!res.ok || !res.body) throw new Error(`${url} answered ${res.status}`)
  const reader = res.body.getReader()
  const out = new Uint8Array(limit)
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return out.slice(0, length)
    if (length + value.length > limit) {
      await reader.cancel().catch(() => {})
      throw new Error(`${url} is too long`)
    }
    out.set(value, length)
    length += value.length
  }
}

/**
 * The valid file with the highest sequence from any host, or undefined if there is none yet. Two
 * valid files that share that sequence but name different chains settle nothing: undefined.
 */
export async function fetchSignedGenesis(
  hosts = GENESIS_HOSTS,
  key = RELEASE_KEY
): Promise<SignedGenesis | undefined> {
  const found = await Promise.all(
    hosts.map(async (host) => {
      try {
        const [json, signature] = await Promise.all([
          fetchBytes(`${host}.json`, MAX_JSON),
          fetchBytes(`${host}.sig`, SIGNATURE_LENGTH),
        ])
        return readSignedGenesis(json, signature, key)
      } catch {
        return undefined
      }
    })
  )
  const valid = found.filter((f) => f !== undefined)
  const top = valid.sort((a, b) => b.sequence - a.sequence)[0]
  if (valid.some((f) => f.sequence === top.sequence && f.genesis !== top.genesis)) return undefined
  return top
}
