// SPDX-License-Identifier: GPL-3.0-or-later
// Whether an earlier (v1) account can be used (audit WA-1). Its key works on mainnet only if the
// new chain's first block carried the account over, and no record can be added later. SILT sent
// to any other one can never be moved. Every screen that shows such an address to receive on, or
// imports one, asks here. "ok" is only ever said for mainnet, and only after the chain said so.
import type { Account } from "@talismn/keyring"
import { useQueries } from "@tanstack/react-query"
import { type LegacySigning, legacySigning } from "./chain/reads"
import { getClient, useNetwork } from "./hooks"
import { isMainnet, type Network, readNetwork } from "./settings"

export type EarlierUse =
  /** mainnet carried it over: it works like any other account */
  | { state: "ok" }
  /** mainnet didn't: it can never sign there */
  | { state: "lost" }
  /** on mainnet, but the chain couldn't be asked */
  | { state: "unchecked" }
  /** the wallet is on another network, which says nothing about mainnet */
  | { state: "elsewhere"; network: string; signsHere?: boolean }

export const isEarlier = (account: Account | null | undefined): boolean =>
  account?.type === "keypair" && account.curve !== "silt-mldsa65"

export function earlierUse(
  network: { name: string; isMainnet: boolean },
  signing: LegacySigning | undefined
): EarlierUse {
  if (network.isMainnet)
    return { state: signing === "ready" ? "ok" : signing === "not-migrated" ? "lost" : "unchecked" }
  return {
    state: "elsewhere",
    network: network.name,
    signsHere: signing === undefined || signing === "disabled" ? undefined : signing === "ready",
  }
}

const TIMEOUT = 8_000

/** Asks the chain in use. Never throws: what can't be read is never "ok". */
export async function lookUpEarlier(address: string, network?: Network): Promise<EarlierUse> {
  const on = network ?? (await readNetwork())
  // mainnet before its checks: there is no chain to ask yet, and "ok" is never guessed
  if (on.pending) return { state: "unchecked" }
  const live = on.id === "mainnet" || (!!on.genesis && (await isMainnet(on.genesis)))
  let timer: ReturnType<typeof setTimeout> | undefined
  const signing = await Promise.race([
    getClient(on).then((client) => legacySigning(client, address)),
    new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), TIMEOUT)
    }),
  ])
    .catch(() => undefined)
    .finally(() => clearTimeout(timer))
  return earlierUse({ name: on.name, isMainnet: live }, signing)
}

/** The same for screens, by address. Missing: still being asked. */
export function useEarlierUse(addresses: string[]): Record<string, EarlierUse | undefined> {
  const network = useNetwork()
  const results = useQueries({
    queries: addresses.map((address) => ({
      queryKey: ["earlierUse", network?.endpoint, network?.genesis, address],
      enabled: !!network,
      queryFn: () => lookUpEarlier(address, network),
      // carried over or not is settled for good; anything else is asked again
      refetchInterval: (q: { state: { data?: EarlierUse } }) =>
        q.state.data?.state === "ok" || q.state.data?.state === "lost" ? false : 10_000,
    })),
  })
  return Object.fromEntries(addresses.map((a, i) => [a, results[i]?.data]))
}

/** Whether its address may be shown to receive on. Not before it is known, on mainnet. */
export const mayReceive = (use: EarlierUse | undefined): boolean =>
  use?.state === "ok" || use?.state === "elsewhere"

/** What to tell the user, in plain words. Undefined: nothing to say. */
export function earlierText(use: EarlierUse | undefined): string | undefined {
  switch (use?.state) {
    case "lost":
      return "This mining account had no SILT when the first Silt chain ended, so it can't be used on Silt mainnet. SILT sent to it can never be moved again."
    case "unchecked":
      return "The wallet can't check yet whether this account can be used on Silt mainnet. Don't send anything to it until it has checked."
    case "elsewhere":
      return `${
        use.signsHere === false ? `This account can't be used on ${use.network}. ` : ""
      }Whether it can be used on Silt mainnet can't be checked yet. The wallet checks it once it is connected to mainnet.`
    default:
      return undefined
  }
}
