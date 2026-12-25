import { LoaderIcon } from "@talismn/icons"
import { NetworkText } from "@ui/domains/Networks/NetworkText"
import { ADDRESS_TEXT, isPublicTestKey } from "@ui/silt/chain/recipients"
import { showAmount } from "@ui/silt/chain/units"
import { FaucetLink } from "@ui/silt/faucet"
import type { SiltReview } from "@ui/silt/useSiltReview"
import { useShownAddress } from "@ui/state/siltAddresses"
import { cn } from "@ui/util/cn"
import { formatFee } from "@ui/util/formatBalance"
import { shortenAddress } from "@ui/util/shortenAddress"
import type { FC, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { SignAlertMessage } from "../Sign/SignAlertMessage"
import { useExactValues } from "./useExactValues"

const ADDRESS_RE = /(\b5[1-9A-HJ-NP-Za-km-z]{46,47}\b)/

/**
 * The full 5… address in groups of four, so it can be compared with the one it came from (Lee,
 * Dec 17: only 5… addresses are shown; W7: in full on every review). Copied without the gaps.
 */
export const AddressGroups: FC<{ address: string }> = ({ address }) => {
  const groups = address.match(/.{1,4}/g) ?? []
  return (
    // selected with one click, and copied without the gaps between the groups
    <span
      className="select-all font-mono"
      data-testid="address-groups"
      onCopy={(e) => {
        e.preventDefault()
        e.clipboardData.setData("text/plain", address)
      }}
    >
      {groups.map((group, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed pieces of one address
        <span key={i} className="mr-[0.25em] inline-block">
          {group}
        </span>
      ))}
    </span>
  )
}

const WithAddresses: FC<{ text: string }> = ({ text }) =>
  text.split(ADDRESS_RE).map((part, i) =>
    ADDRESS_RE.test(part) ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: fixed pieces of one line
      <AddressGroups key={i} address={part} />
    ) : (
      part
    )
  )

const ShortAddress: FC<{ address: string }> = ({ address }) => {
  const shown = useShownAddress(address) ?? address
  return <span className="whitespace-nowrap">{shortenAddress(shown)}</span>
}

/** one that is short already isn't broken at its dots */
const SHORT_RE = /(5[A-Za-z0-9]{4}…[A-Za-z0-9]{4,5})/

/** A line of text with its addresses shortened, in the form the wallet shows them. */
export const ShortTitle: FC<{ text: string }> = ({ text }) =>
  text.split(ADDRESS_RE).map((part, i) =>
    ADDRESS_RE.test(part) ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: fixed pieces of one line
      <ShortAddress key={i} address={part} />
    ) : (
      part.split(SHORT_RE).map((piece, j) =>
        SHORT_RE.test(piece) ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: as above
          <span key={`${i}.${j}`} className="whitespace-nowrap">
            {piece}
          </span>
        ) : (
          piece
        )
      )
    )
  )

const Row: FC<{ label: ReactNode; children: ReactNode }> = ({ label, children }) => (
  <div className="flex items-start justify-between gap-8 py-2" data-together>
    <div className="shrink-0">{label}</div>
    <div className="text-right text-body leading-paragraph [overflow-wrap:anywhere]">
      {children}
    </div>
  </div>
)

const Mark: FC<{ review: SiltReview; address: string }> = ({ review, address }) => {
  const standing = review.recipients?.[address]
  // a well-known test key says so, whatever else is known of it (BH-27)
  if (isPublicTestKey(address))
    return (
      <div className="text-alert-error" data-testid="recipient-mark" data-test-key>
        {ADDRESS_TEXT.testKeyMark}
      </div>
    )
  return (
    <div
      className={
        standing === "lost" || standing === "unchecked"
          ? "text-alert-error"
          : standing === "unknown"
            ? "text-alert-warn"
            : "text-alert-success"
      }
      data-testid="recipient-mark"
    >
      {standing === "own"
        ? ADDRESS_TEXT.ownMark
        : standing === "known"
          ? ADDRESS_TEXT.knownMark
          : standing === "lost"
            ? ADDRESS_TEXT.lostMark
            : standing === "unchecked"
              ? ADDRESS_TEXT.uncheckedMark
              : review.unconfirmed.includes(address)
                ? ADDRESS_TEXT.stopTitle
                : "Confirmed by you"}
    </div>
  )
}

/** Why it can't be signed. */
export const SiltReviewProblem: FC<{ review: SiltReview; className?: string }> = ({
  review: { recipients = {}, short, blocked, error, account },
  className,
}) => {
  const { t } = useTranslation()
  return (
    <>
      {blocked && !("?" in recipients) && (
        <SignAlertMessage type="error" className={className}>
          {short > 0n ? (
            <>
              {t(
                "Not enough SILT. Fees are paid in SILT only. Add at least {{amount}} SILT to this account.",
                { amount: showAmount(short, "up") }
              )}{" "}
              {/* testnet only (4.4.3) */}
              <FaucetLink address={account?.address} />
            </>
          ) : (
            blocked
          )}
        </SignAlertMessage>
      )}
      {error && (
        <SignAlertMessage type="error" className={className}>
          {error}
        </SignAlertMessage>
      )}
    </>
  )
}

/**
 * What the prepared transaction does, read back from its own bytes (src/ui/silt/useSiltReview.ts),
 * with every recipient and the network. Nothing here comes from the screen or the site that asked
 * for it. The fee is in SiltReviewCosts, next to the button.
 */
export const SiltReviewDetails: FC<{
  review: SiltReview
  className?: string
  /** false where the screen shows SiltReviewProblem itself, by the button */
  withProblem?: boolean
}> = ({ review, className, withProblem = true }) => {
  const { t } = useTranslation()
  const { recipients = {}, network, blocked, error } = review
  const { shown: description, toggle } = useExactValues(review)
  const inLines = (d: string) => !!description?.lines.some(([, value]) => value.includes(d))

  return (
    <div className={cn("flex w-full flex-col gap-4 text-left", className)}>
      <div
        className="flex w-full flex-col rounded bg-grey-900 p-8 text-body-secondary text-xs"
        data-testid="review-details"
      >
        {description ? (
          <>
            <div className="pb-2 font-bold text-body text-xs leading-paragraph [overflow-wrap:anywhere]">
              <ShortTitle text={description.title} />
            </div>
            {toggle && <div className="pb-2">{toggle}</div>}
            {description.lines.map(([label, value], i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines can repeat, none may be dropped (audit RV-L1)
              <Row key={i} label={label}>
                <WithAddresses text={value} />
                {Object.keys(recipients)
                  .filter((d) => value.includes(d))
                  .map((d) => (
                    <Mark key={d} review={review} address={d} />
                  ))}
              </Row>
            ))}
            {Object.keys(recipients)
              .filter((d) => d !== "?" && !inLines(d))
              .map((d) => (
                <Row key={d} label={t("Pays")}>
                  <AddressGroups address={d} />
                  <Mark review={review} address={d} />
                </Row>
              ))}
          </>
        ) : (
          !error && !blocked && <LoaderIcon className="animate-spin-slow self-center text-lg" />
        )}
        {network && (
          <Row label={t("Network")}>
            <span data-testid="review-network">
              <NetworkText network={network} />
            </span>
          </Row>
        )}
        {description?.notes.map((note, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: as above
          <p key={i} className="pt-4 leading-paragraph">
            {note}
          </p>
        ))}
      </div>
      {recipients && "?" in recipients && (
        <SignAlertMessage type="error">
          <div data-testid="unreadable-recipient">
            <strong>{ADDRESS_TEXT.unreadableTitle}</strong>
            <div>{ADDRESS_TEXT.unreadableBody}</div>
          </div>
        </SignAlertMessage>
      )}
      {withProblem && <SiltReviewProblem review={review} />}
    </div>
  )
}

const CostRow: FC<{ label: string; testId: string; grains: bigint }> = ({
  label,
  testId,
  grains,
}) => {
  const { t } = useTranslation()
  return (
    <div className="flex w-full items-center justify-between">
      <div>{label}</div>
      <div className="text-body" data-testid={testId}>
        {t("up to {{amount}} SILT", { amount: formatFee(grains) })}
      </div>
    </div>
  )
}

/** The most it can cost. It doesn't scroll with the details: it stays in view above the button. */
export const SiltReviewCosts: FC<{
  review: SiltReview
  withTotal?: boolean
  className?: string
  /** an order's refundable deposit, which the total counts */
  deposit?: bigint
}> = ({ review: { fee, description }, withTotal, className, deposit = 0n }) => {
  const { t } = useTranslation()
  if (fee === undefined) return null
  const spend = description?.spendSilt ?? 0n

  return (
    <div
      className={cn(
        "mb-8 flex w-full shrink-0 flex-col gap-2 px-8 text-body-secondary text-xs",
        className
      )}
    >
      <CostRow label={t("Network fee")} testId="review-fee" grains={fee} />
      {deposit > 0n && (
        <CostRow label={t("Refundable deposit")} testId="review-deposit" grains={deposit} />
      )}
      {withTotal && spend > 0n && (
        <CostRow
          label={deposit > 0n ? t("Total with deposit") : t("Total cost")}
          testId="review-total"
          grains={spend + fee}
        />
      )}
    </div>
  )
}
