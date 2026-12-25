import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { showAmount, showExact } from "@ui/silt/chain/units"
import { useToken } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import type { FC, PropsWithChildren, ReactNode } from "react"

export const SwapConfirmContainer: FC<PropsWithChildren<{ className?: string }>> = ({
  children,
  className,
}) => {
  return (
    <div className={cn(`rounded bg-grey-900 p-8 py-6 text-body-secondary`, className)}>
      {children}
    </div>
  )
}

export const SwapConfirmFieldRow: FC<
  PropsWithChildren<{
    label: ReactNode
    className?: string
  }>
> = ({ label, children, className }) => {
  return (
    <div
      className={cn(
        "flex min-h-12 w-full items-center justify-between gap-4 overflow-x-hidden text-xs",
        className
      )}
    >
      <div className="text-body-secondary">{label}</div>
      <div className="flex items-center gap-[0.3em] truncate text-white">{children}</div>
    </div>
  )
}

/** What leaves the account: the same amount as in the review below it (W7, EX-3). */
export const SwapConfirmAmountInValue: FC<{
  tokenId?: string
  valueIn: bigint
  symbol: string
}> = ({ tokenId, valueIn, symbol }) => (
  <>
    <TokenLogo tokenId={tokenId} className="size-10 shrink-0" />
    {showExact(valueIn, "up")} {symbol}
  </>
)

export const SwapConfirmEstimatedOutputValue: FC<{
  tokenId?: string
  valueOut: bigint
  symbol: string
}> = ({ tokenId, valueOut, symbol }) => {
  const token = useToken(tokenId)
  const isSilt = token?.type === "substrate-native"

  if (!token) return <PlainAmount value={valueOut} symbol={symbol} />

  return (
    <TokensAndFiat
      planck={valueOut}
      tokenId={tokenId}
      noCountUp
      noFiat={isSilt}
      // seen just before signing: 4 decimals, so 0.0049 doesn't read as 0.00 (W7, F-3)
      fixed={4}
      tokensClassName="text-body"
    />
  )
}

/** The wallet is on another network now: what was reviewed stays readable. */
const PlainAmount: FC<{ value: bigint; symbol: string }> = ({ value, symbol }) => (
  <>
    {showAmount(value)} {symbol}
  </>
)
