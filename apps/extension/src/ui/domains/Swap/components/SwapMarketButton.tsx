import { ChevronRightIcon } from "@talismn/icons"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { marketRateText } from "@ui/silt/chain/units"
import { useTranslation } from "react-i18next"
import { useOpenOrders } from "../hooks/useOpenOrders"
import { useSwap } from "../SwapProvider"
import { SwapMarketModal } from "./SwapMarketModal"

/** Opens the market this trades on: its order book and the account's open orders. */
export const SwapMarketButton = () => {
  const { t } = useTranslation()
  const { open, close, isOpen } = useOpenClose()
  const { netuid, symbol, fromAddress, last } = useSwap()
  const { data: offers } = useOpenOrders(fromAddress)

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="flex h-20 w-full shrink-0 items-center gap-4 rounded bg-grey-900 px-8 text-xs transition-colors hover:bg-grey-800"
        onClick={open}
      >
        <span className="shrink-0 text-body text-sm">
          {netuid === undefined ? t("My open orders") : t("Order book")}
        </span>
        <span className="grow truncate text-right text-body-secondary">
          {offers?.length ? (
            <span className="text-primary">
              {t("Open orders: {{number}}", { number: offers.length })}
            </span>
          ) : netuid === undefined ? null : last.data ? (
            t("Last trade: {{rate}}", { rate: marketRateText(symbol, last.data) })
          ) : last.data === null ? (
            t("No trades yet")
          ) : (
            "–"
          )}
        </span>
        <ChevronRightIcon className="shrink-0 text-base text-body-secondary" />
      </button>
      <SwapMarketModal isOpen={isOpen} onClose={close} />
    </>
  )
}
