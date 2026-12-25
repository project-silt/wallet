import { ArrowRightCircleIcon, ChevronRightIcon, ExternalLinkIcon, XIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { IconButton } from "@ui/components/IconButton"
import { useCopyAddressModal } from "@ui/domains/CopyAddress"
import { FAUCET_NOTE, FAUCET_TEXT, useFaucet } from "@ui/silt/faucet"
import { useAccounts } from "@ui/state/accounts"
import { useAppState } from "@ui/state/app"
import { useBalanceTotals } from "@ui/state/balanceTotals"
import { closeIfEmbeddedPopup } from "@ui/util/closeIfEmbeddedPopup"
import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import { type FC, type ReactNode, useCallback, useEffect, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate, useSearchParams } from "react-router-dom"

import { GetStartedAddAccountIcon, GetStartedReceiveIcon } from "./icons"
import { useLearnMoreModal } from "./LearnMore"

export const GetStarted = () => {
  const { t } = useTranslation()
  const isShown = useShowGetStarted()
  const {
    hasAccounts,
    onAddAccountClick,
    onReceiveClick,
    onLearnMoreClick,
    onDismissClick,
    onFaucetClick,
    isTestnet,
  } = useGetStarted()

  if (!isShown) return null

  return (
    <div
      className="@container relative flex w-full flex-col gap-8 rounded-sm bg-black-secondary p-8"
      data-testid="section-get-started"
    >
      {hasAccounts && (
        <IconButton
          className="absolute top-6 right-6 text-body-disabled enabled:focus-visible:text-body-secondary enabled:hover:text-body-secondary"
          onClick={onDismissClick}
        >
          <XIcon />
        </IconButton>
      )}

      <div className="flex flex-col gap-2 text-body">
        <div className="font-bold @2xl:text-lg text-md leading-base">
          {/* "Fund your account" and the faucet are for the testnet only (Lee, 4.4) */}
          {hasAccounts
            ? isTestnet
              ? t("Fund your account")
              : t("Receive SILT")
            : t("Get started")}
        </div>
        <div className="@2xl:text-base text-xs leading-paragraph">
          {hasAccounts
            ? isTestnet
              ? t("Testnet SILT is free and has no value")
              : t("Send SILT to this account from another account or an exchange")
            : t("Add an account to get started")}
        </div>
      </div>

      {hasAccounts && isTestnet ? (
        <GetStartedActionButton
          label={t(FAUCET_TEXT)}
          description={t(FAUCET_NOTE)}
          iconRight={<ExternalLinkIcon className="size-10 shrink-0 text-primary" />}
          onClick={onFaucetClick}
        />
      ) : hasAccounts ? (
        <div className="grid grid-cols-3 gap-8">
          <GetStartedActionButton
            label={t("Receive")}
            className="text-sm"
            iconTop={<GetStartedReceiveIcon className="-ml-1 size-10" />}
            onClick={onReceiveClick}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-8">
          <GetStartedActionButton
            label={t("Add account")}
            description={t("Create or import an existing account")}
            iconTop={<GetStartedAddAccountIcon className="-ml-2 size-12" />}
            onClick={onAddAccountClick}
          />
        </div>
      )}

      {hasAccounts && isTestnet ? null : IS_POPUP ? (
        <div className={"grid grid-cols-1 gap-8"}>
          <GetStartedActionButton
            label={t("About")}
            iconTop={<ArrowRightCircleIcon className="-ml-2 size-12" />}
            onClick={onLearnMoreClick}
          />
        </div>
      ) : (
        <div className={"grid grid-cols-1 gap-8"}>
          <GetStartedActionButton
            label={t("About Silt Wallet")}
            description={t("Learn what Silt Wallet can do")}
            className="group"
            iconRight={
              <ChevronRightIcon className="-mr-4 size-12 text-body-inactive group-hover:text-body-secondary" />
            }
            onClick={onLearnMoreClick}
          />
        </div>
      )}
    </div>
  )
}

/** Goes for good once an account has funds, as in Talisman's background. */
export const useShowGetStarted = () => {
  const accounts = useAccounts("owned")
  const watched = useAccounts("watched")
  const totals = useBalanceTotals()
  const [isHidden, setIsHidden] = useAppState("hideGetStarted")
  const isFunded = accounts.some((a) => !!totals[a.address])
  useEffect(() => {
    if (isFunded && !isHidden) setIsHidden(true)
  }, [isFunded, isHidden, setIsHidden])
  // a wallet that only watches opens on what it watches, not on "Get started" (Lee, 4.4); 4.4.2
  // showed it below the watched account once mainnet connected
  if (!accounts.length) return !watched.length
  return !isHidden
}

const useGetStarted = () => {
  const ownedAccounts = useAccounts("owned")
  const hasAccounts = useMemo(() => !!ownedAccounts.length, [ownedAccounts])

  const navigate = useNavigate()
  const { open: onCopyAddressModal } = useCopyAddressModal()
  const { open: openLearnMoreModal } = useLearnMoreModal()

  const [, setIsHidden] = useAppState("hideGetStarted")

  const onAddAccountClick = useCallback(() => {
    if (IS_POPUP) api.dashboardOpen("/accounts/add")
    else navigate("/accounts/add")

    closeIfEmbeddedPopup()
  }, [navigate])

  const { isTestnet, open: openFaucet } = useFaucet()
  const [searchParams] = useSearchParams()
  const selected = searchParams.get("account")
  const onFaucetClick = useCallback(async () => {
    // the faucet's page asks for the address
    const account = ownedAccounts.find((a) => a.address === selected) ?? ownedAccounts[0]
    await openFaucet(account?.address)
  }, [ownedAccounts, selected, openFaucet])

  const onReceiveClick = useCallback(() => {
    onCopyAddressModal()
  }, [onCopyAddressModal])

  const onLearnMoreClick = useCallback(() => {
    if (IS_POPUP) navigate("/learn-more")
    else openLearnMoreModal()
  }, [navigate, openLearnMoreModal])

  const onDismissClick = useCallback(() => {
    setIsHidden(true)
  }, [setIsHidden])

  return {
    hasAccounts,
    onAddAccountClick,
    onReceiveClick,
    onDismissClick,
    onLearnMoreClick,
    onFaucetClick,
    isTestnet,
  }
}

const GetStartedActionButton: FC<{
  label: ReactNode
  description?: ReactNode
  iconTop?: ReactNode
  iconRight?: ReactNode
  className?: string
  small?: boolean
  onClick: () => void
}> = ({ label, description, iconTop, iconRight, className, onClick }) => (
  <button
    type="button"
    className={cn(
      "rounded-sm border border-disabled border-grey-700/40 bg-grey-800 @2xl:px-8 px-6 py-4 text-left @2xl:text-md text-base leading-paragraph hover:bg-grey-750 enabled:focus-visible:bg-grey-750",
      "flex w-full items-center gap-8 overflow-hidden",
      className
    )}
    onClick={onClick}
  >
    <div className="flex grow flex-col gap-4">
      {iconTop}
      <div className="flex w-full flex-col gap-1">
        <div className="truncate font-bold @2xl:text-base text-body text-sm">{label}</div>
        {description && (
          <div className="@2xl:text-sm text-body-secondary text-xs">{description}</div>
        )}
      </div>
    </div>
    {iconRight}
  </button>
)
