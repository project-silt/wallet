import { EyeIcon, EyeOffIcon } from "@talismn/icons"
import { TopActions } from "@ui/apps/popup/components/TopActions"
import { Fiat } from "@ui/domains/Asset/Fiat"
import { usePortfolioAccounts } from "@ui/hooks/usePortfolioAccounts"
import { useSetting } from "@ui/state/settings"
import { cn } from "@ui/util/cn"
import { type MouseEventHandler, useCallback } from "react"
import { useTranslation } from "react-i18next"

type Props = {
  className?: string
  mouseOver: boolean
  disabled?: boolean
}

export const TotalFiatBalance = ({ className, mouseOver, disabled }: Props) => {
  const { t } = useTranslation()
  const { portfolioTotal } = usePortfolioAccounts()

  const [hideBalances, setHideBalances] = useSetting("hideBalances")

  const toggleHideBalance: MouseEventHandler<HTMLButtonElement> = useCallback(
    (event) => {
      event.stopPropagation()
      setHideBalances((prev) => !prev)
    },
    [setHideBalances]
  )

  return (
    <div className={cn("flex flex-col items-start justify-between", className)}>
      <div className="flex flex-col gap-2 font-inter">
        <div className="flex gap-4 text-body text-xs">
          <div className="leading-10 tracking-[0.06px]">{t("Total portfolio")}</div>
          <button
            type="button"
            className={cn(
              "pointer-events-auto text-grey-200 opacity-0 transition-opacity hover:text-body focus:text-body",
              (hideBalances || mouseOver) && "opacity-100"
            )}
            onClick={toggleHideBalance}
          >
            {hideBalances ? <EyeIcon /> : <EyeOffIcon />}
          </button>
        </div>
        <div className="flex w-full max-w-full items-center gap-2">
          <Fiat
            className={cn(
              "overflow-hidden text-ellipsis whitespace-pre pr-10 font-bold font-inter text-xl leading-[2.25rem] tracking-[0.016px]",
              disabled && "text-body-secondary"
            )}
            amount={portfolioTotal}
            isBalance
            currencyDisplay="code"
          />
        </div>
      </div>
      <TopActions disabled={disabled} />
    </div>
  )
}
