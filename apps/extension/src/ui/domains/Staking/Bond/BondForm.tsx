import type { Account } from "@core/domains/keyring/exports"
import type { Token } from "@talismn/chaindata-provider"
import { SwapIcon } from "@talismn/icons"
import { tokensToPlanck } from "@talismn/util"
import { Button } from "@ui/components/Button"
import { PillButton } from "@ui/components/PillButton"
import { RowScroll } from "@ui/components/RowScroll"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { useInputAutoWidth } from "@ui/hooks/useInputAutoWidth"
import { AmountTextMessage } from "@ui/silt/AmountTextMessage"
import { isAmountText } from "@ui/silt/amountText"
import { FaucetLink } from "@ui/silt/faucet"
import { isSilt } from "@ui/silt/tokens"
import { useBalance } from "@ui/state/balances"
import { useSelectedCurrency } from "@ui/state/settings"
import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import { CURRENCY_SYMBOL } from "@ui/util/currency"
import {
  type ChangeEventHandler,
  type FC,
  type PropsWithChildren,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { Fiat } from "../../Asset/Fiat"
import { TokenLogo } from "../../Asset/TokenLogo"
import { Tokens } from "../../Asset/Tokens"
import { TokensAndFiat } from "../../Asset/TokensAndFiat"
import { STAKING_MODAL_CONTENT_CONTAINER_ID } from "../shared/ModalContent"
import { StakingFeeEstimate } from "../shared/StakingFeeEstimate"
import { DivertedRewardsNotice, StakingRewardsToRow } from "../shared/StakingRewardsTo"
import { StakingUnbondingPeriod } from "../shared/StakingUnbondingPeriod"
import { StakingValidators } from "../shared/StakingValidators"
import { BondAccountPicker } from "./BondAccountPicker"
import { BondAccountPillButton } from "./BondAccountPillButton"
import { BondValidatorPicker } from "./BondValidatorPicker"
import { useBondModal } from "./hooks/useBondModal"
import { useBondWizard } from "./hooks/useBondWizard"
import { RewardsChoice } from "./RewardsChoice"
import { StakeAmountReturn, StakeReturnRow } from "./StakeReturnNow"

const AssetPill: FC<{ token: Token | null }> = ({ token }) => {
  const { t } = useTranslation()

  if (!token) return null

  return (
    <div className="flex h-16 items-center gap-4 px-4">
      <TokenLogo tokenId={token.id} className="shrink-0 text-lg" />
      <div className="flex items-center gap-2">
        <div className="text-base text-body">{token.symbol}</div>
        <div className="inline-block size-2 rounded-full bg-body-disabled"></div>
        <div className="text-body-secondary text-sm">{t("Staking")}</div>
      </div>
    </div>
  )
}

const AvailableBalance: FC<{ token: Token; account: Account }> = ({ token, account }) => {
  const balance = useBalance(account.address, token.id)

  if (!balance) return null

  return (
    <TokensAndFiat
      isBalance
      tokenId={token?.id}
      planck={balance.transferable.planck}
      className={cn(balance.status !== "live" && "animate-pulse")}
      tokensClassName="text-body"
      fiatClassName="text-body-secondary"
    />
  )
}

const DisplayContainer: FC<PropsWithChildren> = ({ children }) => {
  return <div className="max-w-[264px] truncate text-body-secondary text-sm">{children}</div>
}

const FiatDisplay = () => {
  const currency = useSelectedCurrency()
  const { tokenRates, formatter } = useBondWizard()

  if (!tokenRates) return null

  return (
    <DisplayContainer>
      <Fiat amount={formatter?.fiat(currency) ?? 0} noCountUp />
    </DisplayContainer>
  )
}

const TokenDisplay = () => {
  const { token, formatter } = useBondWizard()

  if (!token) return null

  return (
    <DisplayContainer>
      <Tokens
        amount={formatter?.tokens ?? 0}
        decimals={token.decimals}
        symbol={token.symbol}
        noCountUp
      />
    </DisplayContainer>
  )
}

const TokenInput = () => {
  const { token, formatter, setPlancks } = useBondWizard()

  const formattedValue = useMemo(() => formatter?.tokens ?? "", [formatter?.tokens])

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
      // kept as typed, even when it isn't an amount: the message below says why (BH-2)
      if (token && isAmountText(e.target.value, token.decimals)) {
        try {
          const plancks = tokensToPlanck(e.target.value, token.decimals)
          refSkipSync.current = true
          setValue(e.target.value)
          return setPlancks(BigInt(plancks))
        } catch {
          // invalid input, ignore
        }
      }

      refSkipSync.current = true
      setValue(e.target.value)
      return setPlancks(null)
    },
    [setPlancks, token]
  )

  const refTokensInput = useRef<HTMLInputElement>(null)

  // auto focus if empty
  const refInitialized = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    if (refInitialized.current) return
    refInitialized.current = true
    if (!formatter) refTokensInput.current?.focus()
  }, [formatter, refTokensInput])

  // resize input to keep content centered
  useInputAutoWidth(refTokensInput)

  return (
    <div className="flex w-full max-w-[400px] flex-col items-center gap-2">
      <div className={"flex w-full max-w-[400px] flex-nowrap items-center justify-center gap-4"}>
        <input
          key="tokenInput"
          ref={refTokensInput}
          type="text"
          inputMode="decimal"
          value={value}
          placeholder="0"
          className={
            "peer inline-block w-fit min-w-0 text-ellipsis bg-transparent text-body text-xl"
          }
          onChange={handleChange}
        />
        <div className="flex shrink-0 items-center gap-2 font-normal text-base text-body">
          <TokenLogo className="text-lg" tokenId={token?.id} />
          <div>{token?.symbol}</div>
        </div>
      </div>
      <AmountTextMessage text={value} decimals={token?.decimals} />
    </div>
  )
}

const FiatInput = () => {
  const { token, tokenRates, formatter, setPlancks } = useBondWizard()
  const currency = useSelectedCurrency()

  const formattedValue = useMemo(() => {
    const val = formatter?.fiat(currency) ?? ""
    return val ? String(Number(val.toFixed(2))) : val
  }, [currency, formatter])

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
      if (token && tokenRates?.[currency]?.price && isAmountText(e.target.value, 2)) {
        try {
          const fiat = parseFloat(e.target.value)
          const tokens = (fiat / tokenRates[currency].price).toFixed(Math.ceil(token.decimals / 3))
          const plancks = tokensToPlanck(tokens, token.decimals)
          refSkipSync.current = true
          setValue(e.target.value)
          return setPlancks(BigInt(plancks))
        } catch {
          // invalid input, ignore
        }
      }

      refSkipSync.current = true
      setValue(e.target.value)
      return setPlancks(null)
    },

    [currency, setPlancks, token, tokenRates]
  )

  const refFiatInput = useRef<HTMLInputElement>(null)

  // auto focus if empty
  const refInitialized = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    if (refInitialized.current) return
    refInitialized.current = true
    if (!formatter) refFiatInput.current?.focus()
  }, [formatter, refFiatInput])

  // resize input to keep content centered
  useInputAutoWidth(refFiatInput)

  if (!tokenRates) return null

  return (
    <div className="flex w-full max-w-[400px] flex-col items-center gap-2">
      <div
        // display flex in reverse order to leverage peer css
        className="end flex w-full max-w-[400px] flex-row-reverse flex-nowrap items-center justify-center"
      >
        <input
          key="fiatInput"
          ref={refFiatInput}
          type="text"
          value={value}
          placeholder={"0.00"}
          className="peer inline-block min-w-0 bg-transparent text-body text-xl"
          onChange={handleChange}
        />
        {/* {isEstimatingMaxAmount && <div className="bg-grey-800 h-16 w-48 rounded"></div>} */}
        <div className="block shrink-0">{CURRENCY_SYMBOL}</div>
      </div>
      <AmountTextMessage text={String(value)} decimals={2} />
    </div>
  )
}

const AmountEdit = () => {
  const { t } = useTranslation()
  const {
    token,
    tokenRates,
    displayMode,
    toggleDisplayMode,
    inputErrorMessage,
    maxPlancks,
    setPlancks,
    account,
    formatter,
  } = useBondWizard()
  // more than the account can stake: on the testnet, the faucet (4.4.3)
  const isShort = typeof maxPlancks === "bigint" && !!formatter && formatter.planck > maxPlancks

  const onSetMaxClick = useCallback(() => {
    if (!maxPlancks) return
    setPlancks(maxPlancks)
  }, [maxPlancks, setPlancks])

  return (
    <div className="flex w-full grow flex-col justify-center gap-4">
      {!!token && (
        <>
          <div className="h-16">{/* mirrors the height of error message reserved space */}</div>
          <div className="flex flex-col font-bold text-xl">
            {displayMode === "token" || isSilt(token.id) ? <TokenInput /> : <FiatInput />}
          </div>
          <div className={cn("flex max-w-full items-center justify-center gap-4")}>
            {tokenRates && !isSilt(token.id) && (
              <>
                {displayMode !== "token" ? <TokenDisplay /> : <FiatDisplay />}
                <PillButton
                  onClick={toggleDisplayMode}
                  size="xs"
                  className="h-11 w-11 rounded-full px-0! py-0!"
                >
                  <SwapIcon />
                </PillButton>
              </>
            )}
            <PillButton
              onClick={onSetMaxClick}
              disabled={!maxPlancks}
              size="xs"
              className={cn("h-11 rounded-sm px-4! py-0!")}
            >
              {t("Max")}
            </PillButton>
          </div>
          <div className="h-16">
            <div className="line-clamp-2 text-center text-brand-orange text-xs">
              {inputErrorMessage}
              {isShort && <FaucetLink address={account?.address} className="ml-2 text-xs" />}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

const FeeEstimate = () => {
  const { feeEstimate, feeToken, isLoadingFeeEstimate, errorFeeEstimate, inputErrorMessage } =
    useBondWizard()

  return (
    <StakingFeeEstimate
      plancks={feeEstimate}
      tokenId={feeToken?.id}
      isLoading={isLoadingFeeEstimate}
      // the amount says what is wrong already
      error={inputErrorMessage ? undefined : errorFeeEstimate}
    />
  )
}

export const BondForm = () => {
  const { t } = useTranslation()
  const {
    account,
    accountPicker,
    validatorPicker,
    validator,
    isStaking,
    token,
    payload,
    targets,
    errorFeeEstimate,
    plancks,
    setStep,
    setAddress,
    setValidator,
    setPayee,
  } = useBondWizard()
  const { close } = useBondModal()

  const handleAddressSelected = useCallback(
    (address: string) => {
      setAddress(address)
      accountPicker.close()
    },
    [accountPicker, setAddress]
  )

  const handleValidatorSelected = useCallback(
    (stash: string) => {
      // choosing the selected one again unselects it (Lee, 4.4)
      setValidator(stash === validator ? null : stash)
      validatorPicker.close()
    },
    [setValidator, validatorPicker, validator]
  )

  return (
    // 4.4.3: Return now and the rewards notes make the form taller than the popup's height; on a
    // full page the window grows to fit it (data-fits, windowHeight.ts), up to the page's height
    <div
      className="flex size-full flex-col gap-4 text-body-secondary"
      data-fits={IS_POPUP ? undefined : true}
    >
      <div className="flex flex-col gap-4 rounded bg-grey-900 px-8 py-4 text-sm leading-paragraph">
        <div className="flex h-16 items-center justify-between gap-4">
          <div className="whitespace-nowrap">{t("Asset")}</div>
          <div className="overflow-hidden">
            <AssetPill token={token} />
          </div>
        </div>
        <div className="flex h-16 items-center justify-between gap-4">
          <div className="whitespace-nowrap">{t("Account")}</div>
          <div className="overflow-hidden">
            <Suspense fallback={<SuspenseTracker name="AccountPillButton" />}>
              <BondAccountPillButton address={account?.address} onClick={accountPicker.open} />
            </Suspense>
          </div>
        </div>
      </div>
      <DivertedRewardsNotice
        address={account?.address}
        onSetBack={() => {
          setPayee("Staked")
          setStep("rewards")
        }}
      />
      <AmountEdit />
      {/* a notice above needs room: then these scroll, never the button out of the window */}
      <RowScroll className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 rounded bg-grey-900 px-8 py-4 text-xs leading-paragraph">
          <div className="flex items-center justify-between">
            <div className="whitespace-nowrap">{t("Available balance")}</div>
            <div>
              {!!token && !!account && <AvailableBalance token={token} account={account} />}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded bg-grey-900 px-8 py-4 text-xs leading-paragraph">
          <div className="flex items-center justify-between gap-8">
            <div className="whitespace-nowrap">{t("Validator")}</div>
            <div className="flex min-w-0 text-body">
              {isStaking === false ? (
                <PillButton
                  size="xs"
                  className="h-11 rounded-sm px-4! py-0!"
                  onClick={validatorPicker.open}
                >
                  {validator ? <StakingValidators targets={targets} /> : t("Select validator")}
                </PillButton>
              ) : (
                <StakingValidators targets={errorFeeEstimate ? (targets ?? []) : targets} />
              )}
            </div>
          </div>
          <StakeReturnRow />
          <StakeAmountReturn plancks={plancks} targets={targets} />
          <div className="flex items-center justify-between gap-8">
            <div className="whitespace-nowrap">{t("Unstaking period")}</div>
            <div className="overflow-hidden text-body">
              <StakingUnbondingPeriod address={account?.address} />
            </div>
          </div>
          <StakingRewardsToRow address={account?.address} />
          <RewardsChoice />
          <div className="flex items-center justify-between gap-8">
            <div className="whitespace-nowrap">{t("Network fee")}</div>
            <div className="overflow-hidden">
              <FeeEstimate />
            </div>
          </div>
        </div>
      </RowScroll>

      <Button
        primary
        fullWidth
        className="mt-4 shrink-0"
        disabled={!payload}
        onClick={() => setStep("review")}
      >
        {t("Review")}
      </Button>

      <BondAccountPicker
        containerId={STAKING_MODAL_CONTENT_CONTAINER_ID}
        isOpen={accountPicker.isOpen}
        account={account}
        token={token}
        onBackClick={accountPicker.close}
        onCloseClick={close}
        onAddressSelected={handleAddressSelected}
      />
      <BondValidatorPicker
        containerId={STAKING_MODAL_CONTENT_CONTAINER_ID}
        isOpen={validatorPicker.isOpen}
        selected={validator}
        onBackClick={validatorPicker.close}
        onCloseClick={close}
        onSelected={handleValidatorSelected}
      />
    </div>
  )
}
