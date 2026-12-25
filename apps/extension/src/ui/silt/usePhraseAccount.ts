// SPDX-License-Identifier: GPL-3.0-or-later
import { isValidMnemonic } from "@talismn/crypto"
import type { SiltCurve } from "@talismn/keyring"
import { api } from "@ui/api"
import { useEffect, useState } from "react"
import { type EarlierUse, useEarlierUse } from "./earlierAccount"
import { useAccountOnChain } from "./hooks"

export type PhraseAccount = {
  address: string
  /** grains of SILT (free and reserved) on the network in use; undefined: not read */
  silt?: bigint
  /** whether the chain knows this account; undefined: not read */
  isUsed?: boolean
  isLookingUp: boolean
  /** for a mining account: whether it can be used at all; undefined: not read yet */
  use?: EarlierUse
}

/**
 * The account that 24 words hold. They also hold a mining account, with another address:
 * the import form has its own way in for that one and never asks which is meant (Lee, Dec 13).
 */
export function usePhraseAccount(phrase: string, curve: SiltCurve): PhraseAccount | undefined {
  const isValid = phrase.split(" ").length === 24 && isValidMnemonic(phrase)
  const [found, setFound] = useState<{ phrase: string; curve: SiltCurve; address: string }>()

  useEffect(() => {
    setFound(undefined)
    if (!isValid) return
    let live = true
    api.siltPreviewAccount({ source: "mnemonic", mnemonic: phrase, name: "", curve }).then(
      ({ address }) => live && setFound({ phrase, curve, address }),
      () => {}
    )
    return () => {
      live = false
    }
  }, [phrase, curve, isValid])

  // Never the account of the words typed before.
  const address = found?.phrase === phrase && found.curve === curve ? found.address : undefined
  const { data, isError } = useAccountOnChain(address)
  const isMined = curve === "silt-legacy-mldsa65"
  const use = useEarlierUse(address && isMined ? [address] : [])[address ?? ""]
  // 4.4.3: still looking until an answer or three failed tries, also while the connection to a
  // network just chosen is being made (no "Couldn't be looked up" flash after a switch)
  return address ? { address, ...data, isLookingUp: !data && !isError, use } : undefined
}
