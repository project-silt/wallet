import { ChevronDownIcon } from "@talismn/icons"
import { PillButton } from "@ui/components/PillButton"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { useStakeToHint } from "@ui/domains/Swap/components/SwapOrderDetails"
import { useSwap } from "@ui/domains/Swap/SwapProvider"
import { useToken } from "@ui/state/chaindata"
import { useCallback } from "react"
import { useTaoDashboardSubnetPickerModal } from "../TaoDashboardSubnetPickerModal"
import { SelectValidatorPill } from "./SelectValidatorPill"
import { SwapOutputEstimate, subnetLine } from "./SwapTabShared"

export const SwapBuyOutput = () => (
  <div className="flex w-full flex-col gap-5 overflow-hidden">
    <div className="flex w-full flex-col gap-6 overflow-hidden rounded bg-black p-6">
      <div className="flex h-20 w-full items-center justify-between gap-6 overflow-hidden text-sm">
        <div className="grow truncate">
          <SwapOutputEstimate />
        </div>
        <TokenOutPickerButton />
      </div>
    </div>
    <div className="flex w-full items-center justify-end">
      <TokenOutValidatorPill />
    </div>
    <StakeToHint />
  </div>
)

const StakeToHint = () => {
  const hint = useStakeToHint()
  return <div className="text-right text-body-secondary text-xs">{hint}</div>
}

const TokenOutValidatorPill = () => {
  const { netuid, stakeTo, setStakeTo } = useSwap()

  if (netuid === undefined) return null

  return <SelectValidatorPill netuid={netuid} hotkey={stakeTo || null} onSelect={setStakeTo} />
}

const TokenOutPickerButton = () => {
  const { toTokenId } = useSwap()
  const token = useToken(toTokenId, "substrate-dtao")
  const { open } = useTaoDashboardSubnetPickerModal()

  const handleClick = useCallback(() => {
    if (!token) return
    open({ netuid: token.netuid })
  }, [token, open])

  if (!token) return null

  return (
    <PillButton onClick={handleClick} className="bg-transparent">
      <div className="flex items-center gap-4">
        <TokenLogo className="text-xl" tokenId={token.id} />
        <div className="flex flex-col items-start gap-1">
          <div className="text-base text-body">{token.symbol}</div>
          <div className="text-body-secondary text-xs">{subnetLine(token)}</div>
        </div>
        <ChevronDownIcon className="size-[16px]" />
      </div>
    </PillButton>
  )
}
