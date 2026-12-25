// SPDX-License-Identifier: GPL-3.0-or-later
import { NetworkText } from "@ui/domains/Networks/NetworkText"
import { StakingAccountDisplay } from "@ui/domains/Staking/shared/StakingAccountDisplay"
import { StakingFeeEstimate } from "@ui/domains/Staking/shared/StakingFeeEstimate"
import { ShortTitle } from "@ui/domains/Transactions/SiltReviewDetails"
import { useExactValues } from "@ui/domains/Transactions/useExactValues"
import type { SiltReview } from "@ui/silt/useSiltReview"
import { cn } from "@ui/util/cn"
import type { FC, PropsWithChildren, ReactNode } from "react"
import { useTranslation } from "react-i18next"

/**
 * The review step's card: what the prepared bytes do, in the wallet's own words, and what it costs.
 * Nothing here comes from the form.
 */
export const SiltReviewDetails: FC<{
  review: SiltReview
  nativeTokenId: string | undefined
  networkId: string | undefined
  /** more rows about the same call */
  children?: ReactNode
}> = ({ review, nativeTokenId, networkId, children }) => {
  const { t } = useTranslation()
  const { account, fee, network, error, isLoading } = review
  const { shown: description, toggle } = useExactValues(review)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex w-full flex-col rounded bg-grey-900 p-8 text-body-secondary text-sm">
        {description ? (
          <div className="wrap-anywhere pb-4 text-body" data-testid="review-title">
            <ShortTitle text={description.title} />
          </div>
        ) : (
          <div className="animate-pulse pb-4">{error ? null : t("Reading the request")}</div>
        )}
        {toggle && <div className="pb-4">{toggle}</div>}
        <ReviewRow label={t("Account")}>
          <StakingAccountDisplay address={account?.address} chainId={networkId} />
        </ReviewRow>
        <div className="py-6">
          <hr className="text-grey-800" />
        </div>
        <div className="flex flex-col gap-4 text-xs" data-testid="review-details">
          {description?.lines.map(([label, value], i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines can repeat, none may be dropped (audit RV-L1)
            <ReviewRow key={i} label={label} className="items-start">
              <span className="wrap-anywhere text-right text-body">{value}</span>
            </ReviewRow>
          ))}
          {children}
          <ReviewRow label={t("Network")}>
            <span className="text-body" data-testid="review-network">
              <NetworkText network={network} />
            </span>
          </ReviewRow>
          <ReviewRow label={t("Network fee")}>
            <StakingFeeEstimate
              plancks={fee}
              tokenId={nativeTokenId}
              isLoading={isLoading}
              error={fee === undefined ? error : undefined}
            />
          </ReviewRow>
        </div>
      </div>
      {description?.notes.map((note, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: as above
        <div key={i} className="px-8 text-body-secondary text-xs leading-paragraph">
          {note}
        </div>
      ))}
    </div>
  )
}

const ReviewRow: FC<PropsWithChildren<{ label: ReactNode; className?: string }>> = ({
  label,
  className,
  children,
}) => (
  <div className={cn("flex items-center justify-between gap-8", className)} data-together>
    <div className="whitespace-nowrap">{label}</div>
    <div className="overflow-hidden text-right">{children}</div>
  </div>
)
