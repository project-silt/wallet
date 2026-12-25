// SPDX-License-Identifier: GPL-3.0-or-later
// Recognising Silt mainnet (WALLET-MAINNET-CHECKS.md, agreed with W7 on Dec 11 2026). Its genesis
// hash exists only on launch morning, so no version ships with it: the server must be on the
// chain Lee signed (signedGenesis.ts), and that chain must continue Silt v1 from block 400,000.
import { fromHex, type SiltClient, toHex } from "./client"
import type { SignedGenesis } from "./signedGenesis"

export const V1_GENESIS = "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b"
/** The last v1 block: v2 continues from it. */
export const SWITCH_HEIGHT = 400_000
const MIN_SPEC = 503

/** The raw genesis key written by silt/migration/genesis.py `predecessor_record`. */
const PREDECESSOR_KEY = toHex(new TextEncoder().encode("silt:v2:predecessor"))
const PREDECESSOR_LENGTH = 165

export type MainnetCheck =
  /** v1 still answers, or v2 has no finalized block yet */
  | { state: "not-started" }
  /** another chain answers, and there is no signed genesis hash to compare it with yet */
  | { state: "waiting" }
  | { state: "live"; signed: SignedGenesis }
  /** it isn't the signed chain, or it fails a check */
  | { state: "refused"; reason: string }

/** (format u8, old genesis [32], height u32 LE, block hash, state root, export and params SHA-256) */
export function readPredecessor(raw: string | null) {
  const b = raw ? fromHex(raw) : new Uint8Array()
  if (b.length !== PREDECESSOR_LENGTH || b[0] !== 1) return undefined
  return {
    oldGenesis: toHex(b.slice(1, 33)),
    height: new DataView(b.buffer, b.byteOffset).getUint32(33, true),
    blockHash: toHex(b.slice(37, 69)),
    exportSha256: toHex(b.slice(101, 133)).slice(2),
  }
}

const ERA = 42_000_000n
/** SILT minted by blocks 1 to `height`, in grains: the runtime's `issued_through` (halving.rs). */
export function issuedThrough(height: bigint): bigint {
  let left = height
  let reward = 250_000_000n
  let total = 0n
  while (left > 0n && reward > 0n) {
    const blocks = left < ERA ? left : ERA
    total += blocks * reward
    left -= blocks
    reward >>= 1n
  }
  return total
}

const same = (a: unknown, b: string) => String(a).toLowerCase() === b.toLowerCase()

/**
 * Check the chain behind `client` against the signed file, if there is one yet. `notThese` are
 * genesis hashes of other Silt networks.
 */
export async function checkMainnet(
  client: Pick<SiltClient, "call" | "runtime" | "storage">,
  o: { signed: SignedGenesis | undefined; notThese: string[] }
): Promise<MainnetCheck> {
  const no = (reason: string): MainnetCheck => ({ state: "refused", reason })
  const genesis = await client.call<string>("chain_getBlockHash", [0])
  if (!/^0x[0-9a-f]{64}$/i.test(String(genesis))) return no("no genesis hash")
  if (same(genesis, V1_GENESIS)) return { state: "not-started" }
  if (o.notThese.some((g) => same(genesis, g))) return no("it's another Silt network")
  const { signed } = o
  if (!signed) return { state: "waiting" }
  if (!same(genesis, signed.genesis)) return no("its genesis hash isn't the signed one")
  if (!same(signed.v1Genesis, V1_GENESIS) || signed.v1Height !== SWITCH_HEIGHT)
    return no("the signed file doesn't name the first Silt chain")

  const [name, type, props, version] = await Promise.all([
    client.call<string>("system_chain"),
    client.call<string>("system_chainType"),
    client.call<Record<string, unknown>>("system_properties"),
    client.call<{ specName: string; specVersion: number }>("state_getRuntimeVersion"),
  ])
  if (name !== "Silt" || type !== "Live") return no(`its name is ${String(name).slice(0, 40)}`)
  if (props?.tokenSymbol !== "SILT" || props.tokenDecimals !== 9 || props.ss58Format !== 42)
    return no("its token isn't SILT")
  if (version?.specName !== "node-subtensor" || !(version.specVersion >= MIN_SPEC))
    return no(`its runtime is ${String(version?.specName).slice(0, 40)} ${version?.specVersion}`)

  const head = await client.call<string>("chain_getFinalizedHead")
  const header = await client.call<{ number: string }>("chain_getHeader", [head])
  const height = Number.parseInt(header.number, 16)
  if (!(height >= 1)) return { state: "not-started" }

  // Read at the finalized head: a pruned node can't serve block 0, and no call changes these.
  const record = readPredecessor(
    await client.call<string | null>("state_getStorage", [PREDECESSOR_KEY, head])
  )
  if (!record || !same(record.oldGenesis, V1_GENESIS) || record.height !== SWITCH_HEIGHT)
    return no("it doesn't continue the first Silt chain")
  if (!same(record.blockHash, signed.v1Block) || record.exportSha256 !== signed.exportSha256)
    return no("it continues from another copy of the first Silt chain")

  const rt = await client.runtime()
  const u64 = async (item: string) => {
    const raw = await client.call<string | null>("state_getStorage", [
      toHex(rt.storageKey("SubtensorModule", item, [])),
      head,
    ])
    const b = raw ? fromHex(raw) : new Uint8Array()
    return b.length === 8 ? new DataView(b.buffer).getBigUint64(0, true) : undefined
  }
  const start = BigInt(SWITCH_HEIGHT)
  if ((await u64("SiltHeightOffset")) !== start)
    return no("its block numbers don't continue from the first Silt chain")
  // 100,000 SILT at block 400,000, plus what the blocks since then may have minted. A range: the
  // runtime promises only the ceiling (audit SG-3).
  const minted = await u64("SiltMinted")
  if (
    minted === undefined ||
    minted < issuedThrough(start) ||
    minted > issuedThrough(start + BigInt(height))
  )
    return no("its supply doesn't continue from 100,000 SILT")

  // Post-quantum accounts only: the pallet exists (storageKey throws otherwise) and is on.
  try {
    rt.storagePrefix("HashedAccounts", "MlDsaAccounts")
  } catch {
    return no("it has no post-quantum accounts")
  }
  if ((await client.storage<boolean>("AdminUtils", "HashedAccountsEnabled")) !== true)
    return no("post-quantum accounts are off")
  return { state: "live", signed }
}
