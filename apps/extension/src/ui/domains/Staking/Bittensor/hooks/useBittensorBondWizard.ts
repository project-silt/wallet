import type { Address } from "@core/types/base"
import { BalanceFormatter } from "@talismn/balances"
import { type DotNetworkId, subDTaoTokenId, subNativeTokenId } from "@talismn/chaindata-provider"
import { useAlphaPositions } from "@ui/domains/Staking/hooks/bittensor/useAlphaPositions"
import { useCombinedBittensorValidatorsData } from "@ui/domains/Staking/hooks/bittensor/useCombinedBittensorValidatorsData"
import { useGetBittensorColdkeyLock } from "@ui/domains/Staking/hooks/bittensor/useGetBittensorColdkeyLock"
import { useGetBittensorMinStake } from "@ui/domains/Staking/hooks/bittensor/useGetBittensorMinStake"
import { useDebouncedState } from "@ui/hooks/useDebouncedState"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { stakeAlpha, unstakeAlpha } from "@ui/silt/chain/calls"
import { signingUnit } from "@ui/silt/chain/units"
import { type SiltDraft, useSiltReview } from "@ui/silt/useSiltReview"
import { useAccountByAddress } from "@ui/state/accounts"
import { BITTENSOR_NETWORK_ID } from "@ui/state/bittensor"
import { useToken } from "@ui/state/chaindata"
import { useTokenRates } from "@ui/state/tokenRates"
import { provideContext } from "@ui/util/provideContext"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { BehaviorSubject } from "rxjs"
import { mayPickValidator } from "../../shared/mayPickValidator"
import { sortValidatorOptions } from "../utils/validatorSorting"
import {
  type BittensorStakingPosition,
  useBittensorStakingPositions,
} from "./useBittensorStakingPositions"

export type WizardStep =
  | "form"
  | "review"
  | "follow-up"
  | "select-delegate"
  | "select-subnet"
  | "select-position"
export type StakeDirection = "bond" | "unbond"

type WizardState = {
  step: WizardStep
  networkId: DotNetworkId
  address: Address | null
  hotkey: string | null
  netuid: number | null
  /** alpha, in grains */
  amountIn: bigint | null
  stakeDirection: StakeDirection
  /** what is on the review step: nothing that loads later changes it */
  reviewed: SiltDraft | null
  /** the person chose a validator, or unselected one: the wallet doesn't pick again (W7, F-4) */
  hotkeyChosen?: boolean
}

export type BittensorStakingWizardOpenOptions = {
  stakeDirection: StakeDirection
  networkId: DotNetworkId
  netuid?: number
  address?: Address
  hotkey?: string
}

const DEFAULT_STATE: WizardState = {
  step: "form",
  address: null,
  networkId: BITTENSOR_NETWORK_ID,
  hotkey: null,
  netuid: null,
  amountIn: null,
  stakeDirection: "bond",
  reviewed: null,
}

const wizardOpenState$ = new BehaviorSubject(DEFAULT_STATE)

export const useResetBittensorBondWizard = () => {
  const reset = useCallback((init: BittensorStakingWizardOpenOptions) => {
    const step =
      init.stakeDirection === "bond" && typeof init.netuid !== "number" ? "select-subnet" : "form"
    wizardOpenState$.next(Object.assign({}, DEFAULT_STATE, init, { step }))
  }, [])

  return reset
}

const useBittensorBondWizardProvider = () => {
  const { t } = useTranslation()

  const [
    { networkId, address, netuid, hotkey, hotkeyChosen, step, amountIn, stakeDirection, reviewed },
    setWizardState,
  ] = useState(() => wizardOpenState$.getValue())

  const account = useAccountByAddress(address)
  const nativeToken = useToken(subNativeTokenId(networkId), "substrate-native")
  const dtaoToken = useToken(
    useMemo(() => subDTaoTokenId(networkId, netuid ?? 0), [networkId, netuid]),
    "substrate-dtao"
  )
  const tokenRates = useTokenRates(dtaoToken?.id)
  const accountPicker = useOpenClose()

  // undefined until the chain answered, and while it can't be read
  const holdings = useAlphaPositions(address)
  const holding = useMemo(() => {
    if (!address || holdings.isError || !holdings.data) return undefined
    const position = holdings.data[0]?.positions.find((p) => p.netuid === netuid)
    return { free: position?.free ?? 0n, staked: position?.staked ?? [] }
  }, [address, holdings.data, holdings.isError, netuid])
  const lock = useGetBittensorColdkeyLock({
    address,
    netuid: stakeDirection === "unbond" ? netuid : null,
  })
  const locked = lock.isError ? undefined : lock.data

  const totalStakedPlancks = useMemo(
    () => holding && (holding.staked.find((s) => s.hotkey === hotkey)?.amount ?? 0n),
    [holding, hotkey]
  )

  // for this position: min(position stake, subnet-wide available to unstake)
  const availablePlancks = useMemo(() => {
    if (!holding) return undefined
    if (stakeDirection === "bond") return holding.free
    if (totalStakedPlancks === undefined || locked === undefined) return undefined
    const stakedTotal = holding.staked.reduce((sum, s) => sum + s.amount, 0n)
    const subnetAvailable = stakedTotal > locked ? stakedTotal - locked : 0n
    return totalStakedPlancks < subnetAvailable ? totalStakedPlancks : subnetAvailable
  }, [holding, locked, stakeDirection, totalStakedPlancks])

  const { data: minStake, isError: isMinStakeError } = useGetBittensorMinStake()

  const isAvailableError = holdings.isError || (stakeDirection === "unbond" && lock.isError)

  const amountAlpha = useMemo(
    () =>
      typeof amountIn === "bigint"
        ? new BalanceFormatter(amountIn, dtaoToken?.decimals, tokenRates)
        : null,
    [amountIn, dtaoToken?.decimals, tokenRates]
  )

  // Start on a validator you already stake with, else on the one with the most stake.
  const { combinedValidatorsData } = useCombinedBittensorValidatorsData(netuid)
  useEffect(() => {
    if (!holding || !mayPickValidator({ stakeDirection, hotkey, hotkeyChosen, holding: true }))
      return
    const best =
      holding.staked.concat().sort((a, b) => (a.amount > b.amount ? -1 : 1))[0]?.hotkey ??
      // one without stake is the user's own choice
      sortValidatorOptions(combinedValidatorsData, "totalStaked").find((v) => v.totalStaked > 0n)
        ?.hotkey
    if (best)
      setWizardState((prev) =>
        mayPickValidator({ ...prev, holding: true }) ? { ...prev, hotkey: best } : prev
      )
  }, [combinedValidatorsData, holding, hotkey, hotkeyChosen, stakeDirection])

  const setAddress = useCallback(
    (address: Address) => setWizardState((prev) => ({ ...prev, address })),
    []
  )

  const setHotkey = useCallback(
    (hotkey: string) => setWizardState((prev) => ({ ...prev, hotkey, hotkeyChosen: true })),
    []
  )

  const setNetuid = useCallback(
    (netuid: number) =>
      setWizardState((prev) =>
        prev.netuid === netuid
          ? prev
          : { ...prev, netuid, amountIn: null, hotkey: null, hotkeyChosen: false }
      ),
    []
  )

  const setPlancks = useCallback(
    (plancks: bigint | null) => setWizardState((prev) => ({ ...prev, amountIn: plancks })),
    []
  )

  const inputErrorMessage = useMemo(() => {
    if (isAvailableError)
      return t("Your subnet tokens couldn't be read, so the amount can't be checked. Trying again.")
    if (amountIn === null || availablePlancks === undefined) return null
    if (amountIn > availablePlancks)
      return stakeDirection === "unbond" && locked && amountIn <= (totalStakedPlancks ?? 0n)
        ? t("Exceeds unlocked stake: {{amount}} {{symbol}} is locked", {
            amount: new BalanceFormatter(locked, dtaoToken?.decimals).tokens,
            symbol: dtaoToken?.symbol,
          })
        : t("Insufficient balance")
    // all of a position can be unstaked, however small
    const isWhole = stakeDirection === "unbond" && amountIn === totalStakedPlancks
    if (minStake && amountIn > 0n && amountIn < minStake && !isWhole)
      return t("The network takes no less than {{amount}} {{symbol}}", {
        amount: new BalanceFormatter(minStake, dtaoToken?.decimals).tokens,
        symbol: dtaoToken?.symbol,
      })
    return null
  }, [
    amountIn,
    availablePlancks,
    dtaoToken?.decimals,
    dtaoToken?.symbol,
    isAvailableError,
    locked,
    minStake,
    stakeDirection,
    t,
    totalStakedPlancks,
  ])

  const formDraft = useMemo((): SiltDraft | undefined => {
    if (!address || !hotkey || typeof netuid !== "number" || !dtaoToken) return undefined
    if (!amountIn || availablePlancks === undefined || inputErrorMessage) return undefined
    const amount = new BalanceFormatter(amountIn, dtaoToken.decimals).tokens
    return stakeDirection === "bond"
      ? {
          address,
          call: stakeAlpha(hotkey, netuid, amountIn),
          summary: `Stake ${amount} ${signingUnit(netuid, dtaoToken.symbol)}`,
        }
      : {
          address,
          call: unstakeAlpha(hotkey, netuid, amountIn),
          summary: `Unstake ${amount} ${signingUnit(netuid, dtaoToken.symbol)}`,
        }
  }, [
    address,
    amountIn,
    availablePlancks,
    dtaoToken,
    hotkey,
    inputErrorMessage,
    netuid,
    stakeDirection,
  ])

  // prepared while typing too, for its fee: not on every key
  const [settledDraft, setSettledDraft] = useDebouncedState<SiltDraft | undefined>(undefined, 400)
  useEffect(() => setSettledDraft(formDraft), [formDraft, setSettledDraft])
  const isSettled = formDraft === settledDraft

  const review = useSiltReview(reviewed ?? (isSettled ? formDraft : undefined))

  const setStep = useCallback(
    (step: WizardStep) => {
      setWizardState((prev) => {
        if (prev.step === "form" && step === "review")
          return formDraft ? { ...prev, step, reviewed: formDraft } : prev

        // what was reviewed stays while it is signed, sent and followed
        const isReviewed = step === "review" || step === "follow-up"
        return { ...prev, step, reviewed: isReviewed ? prev.reviewed : null }
      })
    },
    [formDraft]
  )

  const setPosition = useCallback((position: BittensorStakingPosition) => {
    setWizardState((prev) => ({
      ...prev,
      step: "form",
      networkId: position.token.networkId,
      hotkey: position.hotkey,
      netuid: position.netuid,
      address: position.account.address,
      amountIn: null,
    }))
  }, [])

  // positions are used only when unstaking
  const { positions } = useBittensorStakingPositions(networkId)
  const position = useMemo(() => {
    return positions.find(
      (p) => p.netuid === netuid && p.hotkey === hotkey && p.account.address === address
    )
  }, [positions, netuid, hotkey, address])

  useEffect(() => {
    // if unstaking and no position selected, open position select step
    if (stakeDirection === "unbond" && step === "form" && !(address && hotkey))
      setStep("select-position")
  }, [address, hotkey, setStep, stakeDirection, step])

  return {
    account,
    nativeToken,
    dtaoToken,
    tokenRates,
    networkId,
    hotkey,
    netuid,
    amountIn,
    amountAlpha,
    accountPicker,
    step,
    availablePlancks,
    isAvailableError,
    inputErrorMessage,
    // the chain still refuses less than its minimum, so this stops nothing
    inputNote: isMinStakeError ? t("The network's smallest amount couldn't be read") : null,
    stakeDirection,
    position,
    isFormValid: !!formDraft,
    review,
    setAddress,
    setNetuid,
    setHotkey,
    setPlancks,
    setStep,
    setPosition,
  }
}

export const [BittensorBondWizardProvider, useBittensorBondWizard] = provideContext(
  useBittensorBondWizardProvider
)
