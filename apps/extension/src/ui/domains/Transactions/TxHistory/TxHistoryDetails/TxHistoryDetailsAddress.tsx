import { getAccountGenesisHash } from "@core/domains/keyring/exports"
import { getBlockExplorerUrls, type NetworkId } from "@talismn/chaindata-provider"
import { encodeAnyAddress } from "@talismn/crypto"
import { CopyIcon, ExternalLinkIcon } from "@talismn/icons"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { Address } from "@ui/domains/Account/Address"
import { FullAddress } from "@ui/domains/Account/FullAddress"
import { useAccountByAddress } from "@ui/state/accounts"
import { useNetworkById } from "@ui/state/chaindata"
import { useShownAddress } from "@ui/state/siltAddresses"
import { cn } from "@ui/util/cn"
import { copyAddress } from "@ui/util/copyAddress"
import { type FC, useCallback, useMemo } from "react"

export const TxHistoryDetailsAddress: FC<{
  address: string
  networkId: NetworkId
  className?: string
  /**
   * Read from siltapp's indexer, not from the wallet's own log: never copied with one click, so a
   * wrong address from the indexer can't end up pasted as a recipient (W7, address poisoning).
   * Only the explorer link is offered.
   */
  fromIndexer?: boolean
}> = ({ address, networkId, className, fromIndexer }) => {
  const account = useAccountByAddress(address)
  const network = useNetworkById(networkId)

  const formatted = useMemo(
    () =>
      address
        ? encodeAnyAddress(address, {
            ss58Format: network?.platform === "polkadot" ? network.prefix : undefined,
          })
        : "",
    [address, network]
  )

  const blockExplorerUrl = useMemo(() => {
    if (!formatted || !network) return null
    const urls = getBlockExplorerUrls(network, { type: "address", address: formatted })
    return urls[0] ?? null
  }, [formatted, network])

  const handleClick = useCallback(() => {
    if (!formatted) return
    if (blockExplorerUrl) window.open(blockExplorerUrl, "_blank", "noopener,noreferrer")
    else if (!fromIndexer) copyAddress(formatted)
  }, [blockExplorerUrl, formatted, fromIndexer])

  const shown = useShownAddress(formatted)

  if (!formatted) return null

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={handleClick}
          disabled={fromIndexer && !blockExplorerUrl}
          data-testid="tx-address"
          className={cn(
            "inline-flex max-w-full items-center gap-2 overflow-hidden align-sub text-body",
            className
          )}
        >
          <AccountIcon
            address={formatted}
            genesisHash={getAccountGenesisHash(account)}
            className="text-md"
          />
          {account ? (
            <div className="overflow-hidden text-ellipsis whitespace-nowrap">{account.name}</div>
          ) : (
            <Address
              noTooltip
              address={formatted}
              startCharCount={8}
              endCharCount={8}
              className="leading-none"
            />
          )}
          {blockExplorerUrl ? (
            <ExternalLinkIcon className="shrink-0 text-base" />
          ) : fromIndexer ? null : (
            <CopyIcon className="shrink-0 text-base" />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <FullAddress address={shown} />
      </TooltipContent>
    </Tooltip>
  )
}
