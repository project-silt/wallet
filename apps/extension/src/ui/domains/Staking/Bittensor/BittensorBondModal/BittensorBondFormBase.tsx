import { Button } from "@ui/components/Button"
import { PillButton } from "@ui/components/PillButton"
import { useInputAutoWidth } from "@ui/hooks/useInputAutoWidth"
import { AmountTextMessage } from "@ui/silt/AmountTextMessage"
import { parseAmount } from "@ui/silt/chain/units"
import { FaucetLink } from "@ui/silt/faucet"
import { useSelectedCurrency } from "@ui/state/settings"
import { cn } from "@ui/util/cn"
import {
  type ChangeEventHandler,
  type FC,
  type PropsWithChildren,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"

import { useTranslation } from "react-i18next"

import { Fiat } from "../../../Asset/Fiat"
import { TokenLogo } from "../../../Asset/TokenLogo"
import { BondAccountPicker } from "../../Bond/BondAccountPicker"
import { STAKING_MODAL_CONTENT_CONTAINER_ID } from "../../shared/ModalContent"
import { StakingFeeEstimate } from "./../../shared/StakingFeeEstimate"
import { BittensorAssetAccountSummary } from "../components/BittensorAssetAccountSummary"
import { BittensorStakingModalHeader } from "../components/BittensorModalHeader"
import { BittensorModalLayout } from "../components/BittensorModalLayout"
import { useBittensorBondModal } from "../hooks/useBittensorBondModal"
import { useBittensorBondWizard } from "./../hooks/useBittensorBondWizard"
import { BittensorAvailableToUnstake } from "./BittensorAvailableToUnstake"
import { BittensorDelegatorNameButton } from "./BittensorDelegatorNameButton"

const DisplayContainer: FC<PropsWithChildren> = ({ children }) => {
  return <div className="max-w-66 truncate text-body-secondary text-sm">{children}</div>
}

const FiatDisplay = () => {
  const currency = useSelectedCurrency()
  const { tokenRates, amountAlpha } = useBittensorBondWizard()

  if (!tokenRates) return null

  return (
    <DisplayContainer>
      <Fiat isEstimate amount={amountAlpha?.fiat(currency) ?? 0} noCountUp />
    </DisplayContainer>
  )
}

const TokenInput = () => {
  const { dtaoToken, amountAlpha, setPlancks } = useBittensorBondWizard()

  const formattedValue = amountAlpha?.tokens ?? ""

  const [value, setValue] = useState(formattedValue)
  const refSkipSync = useRef(false)

  useEffect(() => {
    if (refSkipSync.current) {
      refSkipSync.current = false
      return
    }
    setValue(formattedValue)
  }, [formattedValue])

  const handleChange: ChangeEventHandler<HTMLInputElement> = useCallback(
    (e) => {
      refSkipSync.current = true
      const nextValue = e.target.value
      setValue(nextValue)

      if (!nextValue) return setPlancks(null)

      try {
        setPlancks(parseAmount(nextValue))
      } catch {
        // not an amount: kept as typed, and the message below says why (BH-2)
        setPlancks(null)
      }
    },
    [setPlancks]
  )

  const refTokensInput = useRef<HTMLInputElement>(null)

  // auto focus if empty
  const refInitialized = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    if (refInitialized.current) return
    refInitialized.current = true
    if (!amountAlpha) refTokensInput.current?.focus()
  }, [amountAlpha, refTokensInput])

  // resize input to keep content centered
  useInputAutoWidth(refTokensInput)

  return (
    <div className="flex w-full max-w-100 flex-col items-center gap-2">
      <div className={"flex w-full max-w-100 flex-nowrap items-center justify-center gap-4"}>
        <input
          key="tokenInput"
          ref={refTokensInput}
          type="text"
          inputMode="decimal"
          placeholder="0"
          step="any"
          value={value}
          className={
            "peer inline-block w-fit min-w-0 text-ellipsis bg-transparent text-body text-xl"
          }
          onChange={handleChange}
        />
        <div className="flex shrink-0 items-center gap-2 font-normal text-base text-body">
          <TokenLogo className="text-lg" tokenId={dtaoToken?.id} />
          <div>{dtaoToken?.symbol}</div>
        </div>
      </div>
      <AmountTextMessage text={value} decimals={dtaoToken?.decimals} />
    </div>
  )
}

const AmountEdit = () => {
  const { t } = useTranslation()
  const {
    dtaoToken,
    tokenRates,
    inputErrorMessage,
    inputNote,
    availablePlancks,
    setPlancks,
    account,
    amountIn,
    stakeDirection,
  } = useBittensorBondWizard()
  // staking more SILT than the account has: on the testnet, the faucet (4.4.3)
  const isShort =
    stakeDirection === "bond" &&
    typeof amountIn === "bigint" &&
    availablePlancks !== undefined &&
    amountIn > availablePlancks

  const onSetMaxClick = useCallback(() => {
    if (!availablePlancks) return
    setPlancks(availablePlancks)
  }, [availablePlancks, setPlancks])

  return (
    <div className="flex w-full grow flex-col justify-center gap-4">
      {!!dtaoToken && (
        <>
          <div className="h-16">{/* mirrors the height of error message reserved space */}</div>
          <div className="flex flex-col font-bold text-xl">
            <TokenInput />
          </div>
          <div className={cn("flex max-w-full items-center justify-center gap-4")}>
            {tokenRates && <FiatDisplay />}
            <PillButton
              onClick={onSetMaxClick}
              disabled={!availablePlancks}
              size="xs"
              className={cn("h-11 rounded-sm px-4! py-0!")}
            >
              {t("Max")}
            </PillButton>
          </div>
          <div className="h-16">
            <div className="line-clamp-2 text-center text-brand-orange text-xs">
              {inputErrorMessage ?? inputNote}
              {isShort && <FaucetLink address={account?.address} className="ml-2 text-xs" />}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

const FeeEstimate = () => {
  const { nativeToken, review } = useBittensorBondWizard()

  return (
    <StakingFeeEstimate
      plancks={review.fee}
      tokenId={nativeToken?.id}
      isLoading={review.isLoading}
      error={review.error}
    />
  )
}

type BittensorBondFormBaseProps = {
  BondTypeDetails: React.ComponentType
}

export const BittensorBondFormBase = ({ BondTypeDetails }: BittensorBondFormBaseProps) => {
  const { t } = useTranslation()
  const {
    account,
    accountPicker,
    dtaoToken,
    hotkey,
    stakeDirection,
    netuid,
    isFormValid,
    setStep,
    setAddress,
  } = useBittensorBondWizard()
  const { close } = useBittensorBondModal()

  const handleSelectAccount = useCallback(
    (address: string) => {
      setAddress(address)
      accountPicker.close()
    },
    [accountPicker, setAddress]
  )

  return (
    <BittensorModalLayout
      header={
        <BittensorStakingModalHeader
          title={stakeDirection === "bond" ? t("Staking") : t("Unstake")}
          withClose
          onCloseModal={close}
        />
      }
      contentClassName="text-body-secondary flex size-full flex-col gap-4 p-12 pt-0"
    >
      <BittensorAssetAccountSummary
        token={dtaoToken}
        accountAddress={account?.address}
        onAccountClick={() => {
          stakeDirection === "bond" ? accountPicker.open() : setStep("select-position")
        }}
        assetLabel={t("Asset")}
        accountLabel={t("Account")}
      />
      <AmountEdit />
      <div className="flex flex-col gap-4 rounded bg-grey-900 px-8 py-4 text-xs leading-paragraph">
        <div className="flex items-center justify-between">
          <div className="whitespace-nowrap">
            {stakeDirection === "bond" ? t("Available balance") : t("Available to unstake")}
          </div>
          <BittensorAvailableToUnstake />
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded bg-grey-900 px-8 py-4 text-xs leading-paragraph">
        <BondTypeDetails />
        <div className="flex flex-col-reverse gap-8">
          <div className="flex items-center justify-between gap-6">
            <div className="whitespace-nowrap">{t("Validator")}</div>
            <div className="truncate text-body">
              <BittensorDelegatorNameButton hotkey={hotkey} isDisabled={!netuid} />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-8">
          <div className="whitespace-nowrap">{t("Network fee")}</div>
          <div className="overflow-hidden">
            <FeeEstimate />
          </div>
        </div>
      </div>

      <Button
        primary
        fullWidth
        className="mt-6"
        disabled={!isFormValid}
        onClick={() => setStep("review")}
      >
        {t("Review")}
      </Button>

      <BondAccountPicker
        containerId={STAKING_MODAL_CONTENT_CONTAINER_ID}
        isOpen={accountPicker.isOpen}
        account={account}
        token={dtaoToken}
        onBackClick={accountPicker.close}
        onCloseClick={close}
        onAddressSelected={handleSelectAccount}
      />
    </BittensorModalLayout>
  )
}
