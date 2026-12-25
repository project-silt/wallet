// SPDX-License-Identifier: GPL-3.0-or-later
// Silt v2 post-quantum accounts: ML-DSA-65 through the HashedAccounts pallet.
//
// Silt Wallet uses the registration-free ML-DSA-65 profile (bittensor-core
// CryptoType.MlDsa65Fixed, HashedAccounts profile 5). Its address can receive at once and it
// signs every transaction at generation 0 with the same key. The rotating profile 4 would need
// an on-chain registration (and a sponsor's deposit) before first use.
import { loadSiltCore } from "@common/siltCore"

export async function v2Address(mnemonic: string): Promise<string> {
  const { Keypair, CryptoType } = await loadSiltCore()
  const kp = Keypair.fromMnemonic(mnemonic, CryptoType.MlDsa65Fixed)
  try {
    return kp.ss58Address
  } finally {
    kp.free()
  }
}

/** Returns the 5367-byte ML-DSA authorization envelope the extrinsic encoder expects. */
/**
 * The account's 66-byte HashedAccounts descriptor (version, profile, key commitment). It is
 * public: the silt_ address carries it, and the chain account is derived from it.
 */
export async function v2Descriptor(mnemonic: string): Promise<Uint8Array> {
  const { Keypair, CryptoType } = await loadSiltCore()
  const kp = Keypair.fromMnemonic(mnemonic, CryptoType.MlDsa65Fixed)
  try {
    return kp.hashedDescriptor
  } finally {
    kp.free()
  }
}

export async function v2Sign(
  mnemonic: string,
  payload: Uint8Array,
  generation: bigint
): Promise<Uint8Array> {
  if (generation !== 0n) throw new Error("Silt Wallet accounts sign at generation 0")
  const { Keypair, CryptoType } = await loadSiltCore()
  const kp = Keypair.fromMnemonic(mnemonic, CryptoType.MlDsa65Fixed)
  try {
    return kp.signHashed(payload)
  } finally {
    kp.free()
  }
}

export async function generateV2Mnemonic(): Promise<string> {
  const { Keypair } = await loadSiltCore()
  return Keypair.generateMnemonic(24)
}
