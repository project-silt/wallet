// SPDX-License-Identifier: GPL-3.0-or-later
// The network in use, SILT and one token per subnet, in the shape Talisman's screens read.
import {
  type Network as ChainNetwork,
  parseTokenId,
  type SubDTaoToken,
  type SubNativeToken,
  subDTaoTokenId,
  subNativeTokenId,
  type TokenId,
} from "@talismn/chaindata-provider"
import type { Subnet } from "./chain/reads"
import { DECIMALS, subnetLabel } from "./chain/units"
import type { Network } from "./settings"

const LOGO = "/silt.svg"

export const SILT = "SILT"

/**
 * SILT has no outside price, and it is the currency here: where Talisman shows a token's price or
 * value, a SILT amount shows nothing instead of itself again.
 */
export const isSilt = (tokenId: TokenId | null | undefined) =>
  !!tokenId && parseTokenId(tokenId).type === "substrate-native"

export const toNetwork = (n: Network, genesisHash: `0x${string}`): ChainNetwork => ({
  id: n.id,
  platform: "polkadot",
  name: n.name,
  logo: LOGO,
  isDefault: true,
  isTestnet: n.id !== "mainnet",
  genesisHash,
  nativeTokenId: subNativeTokenId(n.id),
  nativeCurrency: { decimals: DECIMALS, symbol: SILT, name: "Silt network", logo: LOGO },
  blockExplorerUrls: n.explorer ? [n.explorer] : [],
  rpcs: n.endpoint ? [n.endpoint] : [],
  prefix: 42,
  topology: { type: "standalone" },
})

export const nativeToken = (network: ChainNetwork): SubNativeToken => ({
  id: subNativeTokenId(network.id),
  networkId: network.id,
  platform: "polkadot",
  type: "substrate-native",
  symbol: SILT,
  name: "Silt network",
  decimals: DECIMALS,
  logo: LOGO,
  isDefault: true,
})

/** The subnet's first letter on a colour made from its number: subnets store no logo on chain. */
export const subnetLogo = ({ netuid, ticker, name }: Subnet) => {
  const letter = (ticker || name).match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? "S"
  // the golden angle keeps neighbouring numbers far apart in colour
  const hue = Math.round((netuid * 137.508) % 360)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="hsl(${hue},55%,38%)"/><text x="32" y="33" fill="#fff" font-family="Inter,Arial,sans-serif" font-size="34" font-weight="600" text-anchor="middle" dominant-baseline="central">${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export const alphaToken = (network: ChainNetwork, subnet: Subnet): SubDTaoToken => ({
  id: subDTaoTokenId(network.id, subnet.netuid),
  networkId: network.id,
  platform: "polkadot",
  type: "substrate-dtao",
  netuid: subnet.netuid,
  symbol: subnet.symbol,
  name: subnetLabel(subnet.netuid, subnet.ticker ?? subnet.name),
  logo: subnetLogo(subnet),
  subnetName: subnet.name,
  decimals: DECIMALS,
  isDefault: true,
  isTransferable: true,
})
