// SPDX-License-Identifier: GPL-3.0-or-later
// Which form of an address the wallet shows (Lee, 4.4): the silt_ form wherever one can be known,
// the 5… form only where none exists. A silt_ form is known from a descriptor that hashes to the
// account, and from nothing else:
//   1. the wallet's own accounts (their public descriptor, from the keyring),
//   2. a silt_ address the user typed for it (Send, address book),
//   3. the chain's key record for it (HashedAccounts.MlDsaAccounts), written once it has signed.
// It falls back to 5… for: an account from before December 2026 (its record is profile 11),
// an account that never signed and whose silt_ form the wallet wasn't given, a key record that
// doesn't hash to the account, an address of another kind (0x…), and while the chain can't be read.
import { encodeAddressSs58 } from "@talismn/crypto"
import { fromHex, type SiltClient, toHex } from "./client"
import { decodeSiltAddress, descriptorAccountId, encodeSiltAddress } from "./siltAddress"

/** A Silt account in its 5… form (SS58, prefix 42): the only kind that can have a silt_ form. */
const SS58_42 = /^5[1-9A-HJ-NP-Za-km-z]{47}$/
export const mayHaveSiltForm = (address: string) => SS58_42.test(address)

/** What the chain's key record says of an account's silt_ form. */
export type SiltForm = {
  /** the account's silt_ address, where the chain holds its key */
  silt?: string
  /** the key record doesn't belong to this account: only the full 5… address is shown */
  isMismatch?: boolean
}

/** Whose silt_ address this is, worked out from the key the chain holds for the account. */
export function siltOf(account: string, record: string | null | undefined): SiltForm {
  if (!record) return {}
  const descriptor = fromHex(record).slice(0, 66)
  // an account from before December 2026 has no silt_ address
  if (descriptor[0] === 2 && descriptor[1] === 11) return {}
  try {
    const silt = encodeSiltAddress(descriptor)
    if (encodeAddressSs58(descriptorAccountId(decodeSiltAddress(silt)), 42) === account)
      return { silt }
  } catch {}
  return { isMismatch: true }
}

const BATCH = 60

/**
 * The silt_ form of each account, read from the chain's key records in one call per 60. Null: the
 * chain holds none for it (or one of another account). Throws if the chain can't be read.
 */
export async function readSiltForms(
  client: Pick<SiltClient, "runtime" | "call">,
  accounts: string[]
): Promise<Record<string, string | null>> {
  const list = [...new Set(accounts)].filter(mayHaveSiltForm)
  const out: Record<string, string | null> = {}
  if (!list.length) return out
  const rt = await client.runtime()
  for (let i = 0; i < list.length; i += BATCH) {
    const part = list.slice(i, i + BATCH)
    const keys = part.map((a) =>
      toHex(rt.storageKey("HashedAccounts", "MlDsaAccounts", [a])).toLowerCase()
    )
    const [set] = await client.call<{ changes: [string, string | null][] }[]>(
      "state_queryStorageAt",
      [keys]
    )
    const values = new Map((set?.changes ?? []).map(([k, v]) => [k.toLowerCase(), v]))
    part.forEach((a, j) => {
      out[a] = siltOf(a, values.get(keys[j])).silt ?? null
    })
  }
  return out
}
