// SPDX-License-Identifier: GPL-3.0-or-later
// The address the wallet shows for an account: always its 5… Silt address (Lee, Dec 17, 2026,
// ADDRESS-RULE-DEC17.md). Users and exchanges only ever see and use 5… addresses; silt_
// addresses exist in the code (a pasted one is read and converted, ui/silt/chain/recipients.ts)
// but are never shown, not even under Details.
import { shortenAddress } from "@ui/util/shortenAddress"

/** The full 5… address; undefined only without an address. */
export const useShownAddress = (address: string | null | undefined) => address ?? undefined

/** The short form the wallet shows in lists, e.g. 5EPaW…kA3Yo. */
export const useShortAddress = (address: string | null | undefined) =>
  address ? shortenAddress(address) : ""

/** The same, for code that isn't a component. */
export const shownAddress = async (address: string) => address
