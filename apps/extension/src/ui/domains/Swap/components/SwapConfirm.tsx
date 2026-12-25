import type { TokenId } from "@talismn/chaindata-provider"
import { ArrowDownIcon } from "@talismn/icons"
import { RowScroll } from "@ui/components/RowScroll"
import { WizardModalDialog } from "@ui/components/WizardModalDialog"
import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { NetworkText } from "@ui/domains/Networks/NetworkText"
import { AddressDisplay } from "@ui/domains/SendFunds/AddressDisplay"
import { showAmount, showExact } from "@ui/silt/chain/units"
import { useNetworkById, useNetworks, useToken } from "@ui/state/chaindata"
import type { FC, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useSwapModal } from "../hooks/useSwapModal"
import { useSwap } from "../SwapProvider"
import { SwapConfirmActions, SwapConfirmDetails } from "./SwapConfirmActions"

const CONTAINER_ID = "swap-modal-confirm"

export const SwapConfirm = () => {
  const { t } = useTranslation()
  const { close } = useSwapModal()

  const { order, review, gotoForm } = useSwap()
  const [network] = useNetworks()

  if (!order) return null

  const { trade, draft } = order

  return (
    <WizardModalDialog
      className="h-auto min-h-0 w-full grow border-none"
      title={!trade ? t("Cancel order") : trade.isLimit ? t("Confirm order") : t("Confirm swap")}
      // once it is being signed, its result is what comes next
      onBackClick={review.isSubmitting ? undefined : gotoForm}
      onCloseClick={close}
      contentClassName="relative flex min-h-0 flex-col overflow-hidden! p-0!"
      id={CONTAINER_ID}
    >
      <RowScroll>
        <div className="flex w-full flex-col items-center gap-8 px-12">
          {trade && (
            <div className="flex w-full shrink-0 flex-col gap-2 overflow-hidden pl-6">
              <TokenRow
                tokenId={trade.fromTokenId}
                // it leaves the account: the same amount as in the review below (W7, EX-3)
                amount={showExact(trade.fromAmount, "up")}
                symbol={order.side === "Buy" ? "SILT" : trade.symbol}
              />
              <ArrowDownIcon className="ml-3 text-[20px] opacity-60" />
              <TokenRow
                tokenId={trade.toTokenId}
                amount={showAmount(trade.toAmount)}
                symbol={order.side === "Buy" ? trade.symbol : "SILT"}
                prefix={trade.isLimit ? t("at least") : "≈"}
                suffix={trade.isLimit ? t("if it all fills") : undefined}
              />
            </div>
          )}

          <div className="flex w-full shrink-0 flex-col gap-2 rounded-lg bg-grey-900 px-8 py-6 text-xs">
            <AddressRow label={t("Account")} address={draft.address} networkId={network?.id} />
            <SwapConfirmNetwork />
          </div>

          <SwapConfirmDetails />
        </div>
      </RowScroll>
      <SwapConfirmActions />
    </WizardModalDialog>
  )
}

/** Always part of a review: where it would be signed, and whether that SILT is worth anything. */
export const SwapConfirmNetwork: FC = () => {
  const { t } = useTranslation()
  const { review } = useSwap()

  return (
    <div className="flex min-h-11 items-center justify-between gap-4 text-xs">
      <div className="text-body-secondary">{t("Network")}</div>
      <div className="text-right" data-testid="review-network">
        <NetworkText network={review.network} />
      </div>
    </div>
  )
}

const TokenRow: FC<{
  amount: string
  tokenId: TokenId
  symbol: string
  prefix?: string
  suffix?: string
}> = ({ tokenId, amount, symbol, prefix = "", suffix = "" }) => {
  const token = useToken(tokenId)
  const network = useNetworkById(token?.networkId)

  // the wallet is on another network now: what was reviewed stays readable
  if (!token || !network)
    return (
      <div className="font-bold text-body text-sm">
        {prefix} {amount} {symbol} {suffix}
      </div>
    )

  return (
    <div className="flex w-full items-center justify-between gap-8 overflow-hidden">
      <TokenLogo tokenId={tokenId} className="size-16 shrink-0 rounded-full" />
      <div className="flex w-full flex-col gap-1 overflow-hidden">
        <div className="truncate font-bold text-body text-sm">
          {prefix} {amount} {token.symbol} {suffix}
        </div>
        <div className="truncate text-body-secondary text-sm">
          <SubnetTokenName name={token.name || token.symbol} />
        </div>
      </div>
    </div>
  )
}

const AddressRow: FC<{ label: ReactNode; address: string; networkId: string | undefined }> = ({
  label,
  address,
  networkId,
}) => (
  <div className="flex h-11 items-center justify-between gap-4">
    <div className="text-body-secondary">{label}</div>
    <AddressDisplay
      address={address}
      networkId={networkId}
      className="text-xs"
      accountIconClassName="text-md!"
    />
  </div>
)
