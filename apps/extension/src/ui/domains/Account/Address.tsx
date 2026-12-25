import { encodeAnyAddress } from "@talismn/crypto"
import { WithTooltip } from "@ui/components/WithTooltip"
import { useNetworkByGenesisHash } from "@ui/state/chaindata"
import { useShownAddress } from "@ui/state/siltAddresses"
import { cn } from "@ui/util/cn"
import { shortenAddress } from "@ui/util/shortenAddress"
import { type FC, useMemo } from "react"

type AddressProps = {
  address?: string
  genesisHash?: `0x${string}` | null
  startCharCount?: number
  endCharCount?: number
  as?: "span" | "div"
  className?: string
  noTooltip?: boolean
  noShorten?: boolean
}

export const Address: FC<AddressProps> = ({
  address,
  genesisHash,
  startCharCount = 4,
  endCharCount = 4,
  as: Component = "span",
  className,
  noTooltip,
  noShorten,
}) => {
  // if we're not in a popup, no need to wrap
  const noWrap = useMemo(() => !document.getElementById("main"), [])

  const chain = useNetworkByGenesisHash(genesisHash)

  const known = useShownAddress(address)

  const full = useMemo(
    () => (known && chain ? encodeAnyAddress(known, { ss58Format: chain.prefix }) : known),
    [known, chain]
  )
  const formatted = useMemo(() => {
    const addressWithPrefix = full
    if (noShorten) return addressWithPrefix
    if (!addressWithPrefix) return addressWithPrefix
    return shortenAddress(addressWithPrefix, startCharCount, endCharCount)
  }, [full, noShorten, startCharCount, endCharCount])
  if (!formatted) return null

  const display = (
    <span
      className={cn(
        // don't wrap shortenedAddresses onto two lines when low on space
        // e.g. `0x00…0000` -> `0x00…\n0000`
        !noShorten && "whitespace-nowrap"
      )}
    >
      {formatted}
    </span>
  )

  if (noTooltip) return <Component className={className}>{display}</Component>
  return (
    <WithTooltip as={Component} className={className} tooltip={full} noWrap={noWrap}>
      {display}
    </WithTooltip>
  )
}
