import type { Network } from "./chaindata"

export type BlockExplorerQuery =
  | { type: "address" | "account"; address: string }
  | { type: "transaction"; id: string }
  | { type: "block"; id: string | number | bigint }

/** siltapp's own pages: #account/…, #tx/… and #block/… */
export const getBlockExplorerUrls = (network: Network, query: BlockExplorerQuery): string[] =>
  network.blockExplorerUrls.map((explorerUrl) => {
    const url = new URL(explorerUrl)
    url.hash =
      "address" in query
        ? `account/${query.address}`
        : `${query.type === "block" ? "block" : "tx"}/${query.id}`
    return url.toString()
  })

export const getBlockExplorerLabel = (blockExplorerUrl: string): string =>
  new URL(blockExplorerUrl).hostname
