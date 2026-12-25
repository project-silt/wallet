import { ChevronDownIcon, SettingsIcon } from "@talismn/icons"
import { PillButton } from "@ui/components/PillButton"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { AccountDisplay } from "@ui/domains/Earn/shared/AccountDisplay"
import { BittensorValidatorName } from "@ui/domains/Portfolio/AssetDetails/DashboardTokenBalances/BittensorValidatorName"
import { useAmountInput } from "@ui/domains/Swap/components/InputFromAmount"
import { useSwap } from "@ui/domains/Swap/SwapProvider"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"
import { SwapSellPositionPickerModal } from "./SwapSellPositionPickerModal"
import {
  SwapAmountError,
  SwapAmountInput,
  SwapBalance,
  SwapMaxButton,
  subnetLine,
} from "./SwapTabShared"
import { type SellPosition, useSellPositions } from "./useSellPositions"

export const SwapSellInput: FC = () => {
  const { fromTokenId, available } = useSwap()
  const { positions, selected, select, isLoading, isError } = useSellPositions()
  const { errorMessage } = useAmountInput()
  const { isOpen, open, close } = useOpenClose()

  const isPickerDisabled = positions.length === 0

  return (
    <div className="flex w-full flex-col gap-5 overflow-hidden">
      <div
        className={cn(
          "flex w-full flex-col gap-6 overflow-hidden rounded bg-black p-6",
          "border border-transparent",
          errorMessage && "border-alert-error/50!"
        )}
      >
        <div className="flex w-full items-center justify-between gap-6 overflow-hidden">
          <AccountPickerButton position={selected} disabled={isPickerDisabled} onClick={open} />
          {selected && (
            <div className="flex items-center gap-2">
              <SwapBalance amount={available} tokenId={fromTokenId} />
              <SwapMaxButton />
            </div>
          )}
        </div>
        <div className="w-full overflow-hidden">
          <div className="flex h-20 w-full gap-6 overflow-hidden">
            <div className="grow">
              <SwapAmountInput disabled={!selected} className="h-20 w-full text-[14px]" />
            </div>
            <div className="max-w-[40%]">
              <TokenPickerButton position={selected} disabled={isPickerDisabled} onClick={open} />
            </div>
          </div>
          <SwapAmountError />
        </div>

        <SwapSellPositionPickerModal
          isOpen={isOpen}
          onClose={close}
          positions={positions}
          isLoading={isLoading}
          isError={isError}
          selectedId={selected?.id}
          onSelect={select}
        />
      </div>
    </div>
  )
}

/** Where the tokens come from: the position that is sold. */
export const SellPositionPill: FC = () => {
  const { t } = useTranslation()
  const { positions, selected: position, select, isLoading, isError } = useSellPositions()
  const { isOpen, open, close } = useOpenClose()
  if (!position) return null

  return (
    <>
      <PillButton
        className="min-w-0 overflow-hidden rounded bg-grey-800 px-4 py-1.5 font-medium text-body-secondary text-sm hover:bg-grey-700"
        onClick={open}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex min-w-0 whitespace-pre">
            {position.hotkey ? (
              <BittensorValidatorName hotkey={position.hotkey} />
            ) : (
              t("Not staked")
            )}
          </span>
          <SettingsIcon className="shrink-0" />
        </div>
      </PillButton>
      <SwapSellPositionPickerModal
        isOpen={isOpen}
        onClose={close}
        positions={positions}
        isLoading={isLoading}
        isError={isError}
        selectedId={position.id}
        onSelect={select}
      />
    </>
  )
}

const AccountPickerButton: FC<{
  position: SellPosition | undefined
  disabled?: boolean
  onClick: () => void
}> = ({ position, disabled, onClick }) => {
  const { t } = useTranslation()

  return (
    <button
      type="button"
      disabled={disabled}
      className={cn(
        "flex h-14 items-center gap-2 overflow-hidden rounded bg-grey-800 px-4 font-medium text-sm text-white enabled:hover:bg-grey-700 disabled:text-body-disabled",
        position && "pl-2"
      )}
      onClick={onClick}
    >
      {position ? <AccountDisplay address={position.account.address} /> : t("Select position")}
    </button>
  )
}

const TokenPickerButton: FC<{
  position: SellPosition | undefined
  disabled?: boolean
  onClick: () => void
}> = ({ position, disabled, onClick }) => {
  const { t } = useTranslation()

  return (
    <PillButton
      onClick={onClick}
      disabled={disabled}
      className="h-20 w-full overflow-hidden rounded-xs bg-transparent px-2"
    >
      {position ? (
        <div className="flex w-full items-center gap-4 overflow-hidden">
          <TokenLogo className="text-xl" tokenId={position.token.id} />
          <div className="flex flex-col items-start gap-1 overflow-hidden">
            <div className="text-base text-body">{position.token.symbol}</div>
            <div className="max-w-full truncate text-body-secondary text-xs">
              {subnetLine(position.token)}
            </div>
          </div>
          <ChevronDownIcon className="size-[16px] shrink-0" />
        </div>
      ) : (
        <div className="text-body-secondary text-sm">{t("Select position")}</div>
      )}
    </PillButton>
  )
}
