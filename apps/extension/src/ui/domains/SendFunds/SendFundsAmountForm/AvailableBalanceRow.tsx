import { isSilt } from "@ui/silt/tokens"
import { cn } from "@ui/util/cn"
import { useTranslation } from "react-i18next"

import { Fiat } from "../../Asset/Fiat"
import { Tokens } from "../../Asset/Tokens"
import { useSendFunds } from "../useSendFunds"
import { Container } from "./Container"

export const AvailableBalanceRow = () => {
  const { t } = useTranslation()
  const { balance, token, hotkey, maxAmount } = useSendFunds()

  // staked tokens: what of this stake can be sent, above any lock (4.4.3)
  if (hotkey)
    return (
      <Container className="space-y-4 px-8 py-4">
        <div className="flex w-full items-center justify-between">
          <div>{t("Staked, can be sent")}</div>
          {maxAmount && token && (
            <Tokens
              className="text-body"
              amount={maxAmount.tokens}
              decimals={token.decimals}
              symbol={token.symbol}
              noCountUp
              isBalance
            />
          )}
        </div>
      </Container>
    )

  return (
    <Container className="space-y-4 px-8 py-4">
      <div className="flex w-full items-center justify-between">
        <div>{t("Available balance")}</div>
        {balance && token && (
          <div
            className={cn(
              "flex items-center gap-2",
              balance?.status === "cache" && "animate-pulse"
            )}
          >
            <Tokens
              className="text-body"
              amount={balance.transferable.tokens}
              decimals={token?.decimals}
              symbol={token?.symbol}
              noCountUp
              isBalance
            />
            {!isSilt(token.id) && (
              <span>
                (<Fiat isEstimate amount={balance.transferable} noCountUp isBalance />)
              </span>
            )}
          </div>
        )}
      </div>
    </Container>
  )
}
