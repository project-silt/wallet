import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { Address } from "@ui/domains/Account/Address"
import { FullAddress } from "@ui/domains/Account/FullAddress"
import { useAccountByAddress } from "@ui/state/accounts"
import { useShownAddress } from "@ui/state/siltAddresses"
import type { FC } from "react"

export const AccountNameOrAddress: FC<{ address: string }> = ({ address }) => {
  const account = useAccountByAddress(address)

  const shown = useShownAddress(address)

  if (account) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span>{account.name}</span>
        </TooltipTrigger>
        <TooltipContent>
          <FullAddress address={shown} />
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <Address
      className="text-body-secondary"
      startCharCount={6}
      endCharCount={6}
      address={address}
    />
  )
}
