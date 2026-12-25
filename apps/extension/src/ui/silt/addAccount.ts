// SPDX-License-Identifier: GPL-3.0-or-later
import type { SiltCurve } from "@talismn/keyring"
import { api } from "@ui/api"
import { accounts$ } from "@ui/state/accounts"
import { filter, firstValueFrom, map, timeout } from "rxjs"

/** Sets whether the user said this account's phrase is backed up. False: it can't be found. */
export const confirmBackup = async (address: string, confirmed: boolean) => {
  const mnemonicId = await firstValueFrom(
    accounts$.pipe(
      map((accounts) => accounts.find((a) => a.address === address)),
      map((a) => (a?.type === "keypair" ? a.mnemonicId : undefined)),
      filter((id) => !!id),
      timeout(5_000)
    )
  ).catch(() => undefined)
  if (mnemonicId) await api.mnemonicConfirm(mnemonicId, confirmed)
  return !!mnemonicId
}

/** Adds the account a recovery phrase holds. `confirmed`: the user said the phrase is backed up. */
export const addSiltAccount = async (request: {
  name: string
  mnemonic: string
  curve: SiltCurve
  confirmed: boolean
  first?: boolean
}) => {
  const address = await api.siltAddAccount({ source: "mnemonic", ...request })
  const { confirmed } = request
  // a phrase the wallet already had keeps its own mark, so set it here too
  await confirmBackup(address, confirmed)
  return address
}
