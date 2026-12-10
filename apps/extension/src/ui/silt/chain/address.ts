// SPDX-License-Identifier: GPL-3.0-or-later
// Addresses a user can pay (plan task D3): an SS58 account, or a Silt receiving address
// `silt_…` (61 characters for a classical hashed account, 104 for ML-DSA-65 or Falcon; see
// silt/npos silt/PR3397-COMPARE.md section 2). A receiving address names the account's key type
// and checksums it; the transfer itself always goes to the SS58 account it stands for.

/** The parts of bittensor-core this needs (decodeReceivingAddress is in the Dec 10 build). */
export type AddressCore = {
  ss58Decode(address: string): Uint8Array
  decodeReceivingAddress?: (address: string) => Uint8Array
  Keypair: {
    fromHashedDescriptor(
      descriptor: Uint8Array,
      ss58Format?: number
    ): {
      ss58Address: string
      free?: () => void
    }
  }
}

export type Payee = {
  /** The SS58 account the transfer goes to. */
  account: string
  /** The `silt_…` address the user entered, if that's what they entered. */
  receiving?: string
}

const FOREIGN = /^(tao_|bth1_|bth2_)/i

/** Resolve what the user typed or pasted. Throws a plain-English message. */
export function resolvePayee(core: AddressCore, input: string): Payee {
  const text = input.trim()
  if (!text) throw new Error("Enter an address")
  if (/\s/.test(text)) throw new Error("An address has no spaces in it.")
  if (FOREIGN.test(text))
    throw new Error(
      "That is a Bittensor address, not a Silt one. Silt addresses start with 5 or silt_."
    )
  if (/^silt_/i.test(text)) {
    if (!text.startsWith("silt_"))
      throw new Error("A Silt receiving address starts with silt_ in small letters.")
    if (!core.decodeReceivingAddress)
      throw new Error("This version of Silt Wallet can't read silt_ addresses. Update the wallet.")
    let descriptor: Uint8Array
    try {
      descriptor = core.decodeReceivingAddress(text)
    } catch {
      throw new Error("That silt_ address is mistyped: its checksum doesn't match.")
    }
    const view = core.Keypair.fromHashedDescriptor(descriptor, 42)
    try {
      return { account: view.ss58Address, receiving: text }
    } finally {
      view.free?.()
    }
  }
  try {
    core.ss58Decode(text)
  } catch {
    throw new Error("That is not a Silt address.")
  }
  return { account: text }
}
