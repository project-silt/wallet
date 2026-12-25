import type { Token } from "@talismn/chaindata-provider"
import { LockIcon } from "@talismn/icons"
import { isSilt } from "@ui/silt/tokens"
import { cn } from "@ui/util/cn"
import type BigNumber from "bignumber.js"
import type { ReactNode } from "react"
import { Fiat } from "../Asset/Fiat"
import { Tokens } from "../Asset/Tokens"

type StatisticsProps = {
  title: ReactNode
  tokens?: BigNumber
  fiat: number | null
  className?: string
  token?: Token
  locked?: boolean
  showTokens?: boolean
  showCurrencyToggle?: boolean
  align: "left" | "right"
  /** decimals, the same as the numbers beside it */
  fixed?: number
}

const TokensAndFiat = ({
  tokenAmount,
  fiat,
  token,
  currencyDisplay,
  className,
  fixed,
}: {
  fixed?: number
  tokenAmount?: BigNumber
  fiat: number | null
  token?: Token
  currencyDisplay?: Intl.NumberFormatOptions["currencyDisplay"]
  className?: string
}) => (
  <div className={cn("flex flex-col gap-2 whitespace-nowrap", className)}>
    <div className="textbase text-white">
      <Tokens
        amount={tokenAmount ?? "0"}
        isBalance
        fixed={fixed}
        decimals={token?.decimals}
        symbol={token?.symbol}
      />
    </div>
    {!isSilt(token?.id) && (
      <div className="text-body-secondary text-sm">
        {fiat === null ? (
          "–"
        ) : (
          <Fiat amount={fiat} isBalance isEstimate currencyDisplay={currencyDisplay} />
        )}
      </div>
    )}
  </div>
)

const FiatOnly = ({
  fiat,
  currencyDisplay,
}: {
  fiat: number | null
  currencyDisplay?: Intl.NumberFormatOptions["currencyDisplay"]
}) => (
  <div className="textbase text-white">
    {fiat === null ? "–" : <Fiat amount={fiat} isBalance currencyDisplay={currencyDisplay} />}
  </div>
)

export const Statistics = ({
  title,
  tokens,
  fiat,
  className,
  token,
  locked,
  showTokens,
  showCurrencyToggle,
  align,
  fixed,
}: StatisticsProps) => {
  return (
    <div
      className={cn(
        "flex h-25 w-59 flex-col gap-4 rounded bg-black-secondary p-8",
        align === "right" ? "items-end" : "items-start",
        className
      )}
    >
      <div className="flex items-center gap-2 text-body-secondary text-sm">
        {locked && <LockIcon />}
        {title}
      </div>
      <div className="flex items-center gap-2">
        {showTokens ? (
          <TokensAndFiat
            tokenAmount={tokens}
            fiat={fiat}
            token={token}
            fixed={fixed}
            currencyDisplay={showCurrencyToggle ? "code" : undefined}
            className={align === "right" ? "items-end" : "items-start"}
          />
        ) : (
          <FiatOnly fiat={fiat} currencyDisplay={showCurrencyToggle ? "code" : undefined} />
        )}
      </div>
    </div>
  )
}
