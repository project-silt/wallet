// SPDX-License-Identifier: GPL-3.0-or-later
// Register a subnet: the price now, and when the next registration is allowed. From rc11 the
// chain takes one registration per 28,800 blocks across the whole network.

import { log } from "@common/log"
import { subNativeTokenId } from "@talismn/chaindata-provider"
import {
  MnemonicCreateModal,
  MnemonicCreateModalProvider,
  useMnemonicCreateModal,
} from "@ui/apps/dashboard/routes/Settings/Mnemonics/MnemonicCreateModal"
import { Button } from "@ui/components/Button"
import { RowScroll } from "@ui/components/RowScroll"
import { BittensorStakingModalHeader } from "@ui/domains/Staking/Bittensor/components/BittensorModalHeader"
import { BittensorModalLayout } from "@ui/domains/Staking/Bittensor/components/BittensorModalLayout"
import { SiltReviewButton } from "@ui/domains/Staking/Bittensor/components/SiltReviewButton"
import { SiltReviewDetails } from "@ui/domains/Staking/Bittensor/components/SiltReviewDetails"
import { SiltTxProgress } from "@ui/domains/Staking/Bittensor/components/SiltTxProgress"
import { BondAccountPicker } from "@ui/domains/Staking/Bond/BondAccountPicker"
import { BondAccountPillButton } from "@ui/domains/Staking/Bond/BondAccountPillButton"
import { STAKING_MODAL_CONTENT_CONTAINER_ID } from "@ui/domains/Staking/shared/ModalContent"
import { addSiltAccount } from "@ui/silt/addAccount"
import { feeShortfall } from "@ui/silt/chain/tx"
import { showAmount } from "@ui/silt/chain/units"
import { FaucetLink } from "@ui/silt/faucet"
import { useBalance, useChainInfo, useRegistration } from "@ui/silt/hooks"
import { HOTKEY_TEXT, hotkeyName, hotkeyProblem } from "@ui/silt/hotkey"
import { registrationTime, type SiltDraft, useSiltReview } from "@ui/silt/useSiltReview"
import { useAccounts } from "@ui/state/accounts"
import { useToken } from "@ui/state/chaindata"
import { type FC, type ReactNode, useCallback, useState } from "react"
import { useTranslation } from "react-i18next"

import { BITTENSOR_NETWORK_ID } from "../subnets/constants"
import { registeredNetuid, SubnetStartNotice } from "./SubnetStartNotice"

export const RegisterSubnetForm: FC<{ onClose: () => void }> = ({ onClose }) => (
  <MnemonicCreateModalProvider>
    <RegisterSubnetFormInner onClose={onClose} />
    <MnemonicCreateModal />
  </MnemonicCreateModalProvider>
)

const RegisterSubnetFormInner: FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation()
  const accounts = useAccounts("owned")
  const allAccounts = useAccounts()
  const silt = useToken(subNativeTokenId(BITTENSOR_NETWORK_ID), "substrate-native")
  const registration = useRegistration()
  const info = useChainInfo()

  const [picked, setPicked] = useState<{ payer?: string; hotkey?: string }>({})
  const [picking, setPicking] = useState<"payer" | "hotkey">()
  const [isReviewing, setIsReviewing] = useState(false)
  const [isSent, setIsSent] = useState(false)
  /** what is on the review step: a price that falls meanwhile doesn't change it */
  const [reviewed, setReviewed] = useState<SiltDraft>()

  const address = picked.payer ?? accounts[0]?.address
  // never defaults to the paying account: it starts empty (Lee, Dec 18 2026)
  const hotkey = picked.hotkey
  const sameKey = hotkeyProblem(address, hotkey)
  const { generateMnemonic } = useMnemonicCreateModal()
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string>()

  /** A new account made only to be the hotkey, with its own recovery words, selected here. */
  const handleCreateHotkey = useCallback(async () => {
    setCreateError(undefined)
    const words = await generateMnemonic()
    if (words === null) return // the user cancelled
    setIsCreating(true)
    try {
      const name = hotkeyName(allAccounts.map((a) => a.name ?? ""))
      const created = await addSiltAccount({ ...words, name, curve: "silt-mldsa65" })
      setPicked((prev) => ({ ...prev, hotkey: created }))
    } catch (err) {
      log.error("Failed to create the hotkey account", err)
      setCreateError((err as Error)?.message ?? String(err))
    } finally {
      setIsCreating(false)
    }
  }, [allAccounts, generateMnemonic])
  const price = registration.isError ? undefined : registration.data
  const when = registrationTime(price?.nextBlock, info.data?.best)
  // also while the current block isn't known yet: too early, the chain refuses it and keeps the fee
  const isEarly = price?.nextBlock !== undefined && when !== "now"

  // A hint about the price alone. The review counts the fee too and is what stops it.
  const { data: balance } = useBalance(address)
  const short = price && balance ? feeShortfall(balance.free, 0n, price.cost) : 0n

  const review = useSiltReview(reviewed)

  const handleReview = useCallback(() => {
    if (!address || !hotkey || !price || hotkeyProblem(address, hotkey)) return
    setReviewed({
      address,
      call: { pallet: "SubtensorModule", name: "register_network", params: { hotkey } },
      summary: "Register a subnet",
      spendSilt: price.cost,
    })
    setIsReviewing(true)
  }, [address, hotkey, price])

  const handleBack = useCallback(() => {
    setIsReviewing(false)
    setReviewed(undefined)
    review.startAgain()
  }, [review])

  const handleSent = useCallback(() => setIsSent(true), [])

  const handleStartAgain = useCallback(() => {
    handleBack()
    setIsSent(false)
  }, [handleBack])

  if (isSent)
    return (
      <div className="flex min-h-0 w-full grow flex-col overflow-y-auto p-12 pt-16">
        <SiltTxProgress
          result={review.result}
          networkId={BITTENSOR_NETWORK_ID}
          onClose={onClose}
          onStartAgain={handleStartAgain}
          successNotice={
            <SubnetStartNotice netuid={registeredNetuid(review.result)} isRegistered />
          }
        />
      </div>
    )

  if (isReviewing)
    return (
      <BittensorModalLayout
        header={
          <BittensorStakingModalHeader
            title={t("Confirm registration")}
            withClose
            onCloseModal={onClose}
            onBackClick={review.isSubmitting ? undefined : handleBack}
          />
        }
        className="min-h-0 grow"
        contentClassName="flex min-h-0 w-full flex-col"
      >
        <RowScroll className="px-12">
          <SiltReviewDetails
            review={review}
            nativeTokenId={silt?.id}
            networkId={BITTENSOR_NETWORK_ID}
          />
          <div className="pt-6 text-body-secondary">
            <SubnetStartNotice key={review.network?.name} />
          </div>
        </RowScroll>
        {/* never scrolls away: it also says why the review can't be signed any more */}
        <div className="shrink-0 p-12 pt-6" data-fits>
          <SiltReviewButton review={review} label={t("Register")} onSent={handleSent} />
        </div>
      </BittensorModalLayout>
    )

  return (
    <BittensorModalLayout
      header={
        <BittensorStakingModalHeader
          title={t("Register a subnet")}
          withClose
          onCloseModal={onClose}
        />
      }
      className="min-h-0 grow"
      contentClassName="text-body-secondary flex min-h-0 w-full flex-col gap-6 p-12 pt-0 overflow-y-auto"
    >
      <div className="text-sm leading-paragraph">
        {t(
          "A subnet gets its own token and market. It is permanent. The SILT you pay is burned and never refunded."
        )}
      </div>

      <div
        className="flex flex-col gap-4 rounded bg-grey-900 p-4 text-xs leading-paragraph"
        data-testid="registration"
      >
        {registration.isError ? (
          <div className="text-alert-warn">{t("The price couldn't be read. Trying again.")}</div>
        ) : !price ? (
          <div className="animate-pulse">{t("Reading the price")}</div>
        ) : (
          <>
            <Row label={t("Price now")}>
              {/* a cost seen before signing: rounded up, never understated (W7, F-3) */}
              <span>{showAmount(price.cost, "up")} SILT</span>
            </Row>
            {price.floor !== undefined && (
              <Row label={t("Lowest price")}>
                <span>{showAmount(price.floor, "up")} SILT</span>
              </Row>
            )}
            {when && (
              <Row label={t("Next one allowed")}>
                <span
                  className={isEarly ? "text-alert-warn" : undefined}
                  data-testid={isEarly ? "registration-early" : undefined}
                >
                  {when}
                </span>
              </Row>
            )}
          </>
        )}
      </div>

      <div className="text-xs leading-paragraph">
        {t("The price doubles when a subnet is registered, then falls block by block.")}
        {!!price?.cooldown &&
          ` ${t("The network takes one registration about every {{hours}} hours, from anyone.", {
            hours: Math.round((price.cooldown * 3) / 3600),
          })}`}
      </div>

      <div className="flex flex-col gap-4 rounded bg-grey-900 p-4 text-xs leading-paragraph">
        <Row label={t("Account")}>
          <BondAccountPillButton address={address} onClick={() => setPicking("payer")} />
        </Row>
        <Row label={t("Owner hotkey")}>
          <span data-testid="register-hotkey">
            <BondAccountPillButton address={hotkey} onClick={() => setPicking("hotkey")} />
          </span>
        </Row>
        <div data-testid="register-hotkey-help">{t(HOTKEY_TEXT.help)}</div>
        <div>
          <Button
            small
            onClick={handleCreateHotkey}
            processing={isCreating}
            disabled={isCreating}
            data-testid="register-create-hotkey"
          >
            {t(HOTKEY_TEXT.create)}
          </Button>
        </div>
        {sameKey && (
          <div className="text-alert-warn" data-testid="register-hotkey-same">
            {t(sameKey)}
          </div>
        )}
        {createError && <div className="text-alert-warn">{createError}</div>}
      </div>

      <div className="grow" />
      {!accounts.length && (
        <div className="text-alert-warn text-sm">
          {t("Registering needs an account that can sign. Add one first.")}
        </div>
      )}
      {short > 0n && (
        <div className="text-alert-warn text-sm" data-testid="registration-short">
          {t("You need {{amount}} SILT more to register now.", { amount: showAmount(short, "up") })}
          <FaucetLink address={address} className="ml-4" />
        </div>
      )}
      {isEarly && !when && (
        <div className="text-alert-warn text-sm" data-testid="registration-early">
          {t("Checking when the next registration opens…")}
        </div>
      )}
      {!hotkey && !!address && (
        <div className="text-sm" data-testid="register-hotkey-missing">
          {t(HOTKEY_TEXT.choose)}
        </div>
      )}
      <Button
        data-fits
        primary
        fullWidth
        disabled={!price || isEarly || !address || !hotkey || !!sameKey}
        onClick={handleReview}
      >
        {t("Review")}
      </Button>

      <BondAccountPicker
        containerId={STAKING_MODAL_CONTENT_CONTAINER_ID}
        isOpen={!!picking}
        // a hotkey pays nothing, so one with no SILT can be picked
        allowZeroBalance={picking === "hotkey"}
        account={
          accounts.find((a) => a.address === (picking === "hotkey" ? hotkey : address)) ?? null
        }
        token={silt}
        onBackClick={() => setPicking(undefined)}
        onCloseClick={onClose}
        onAddressSelected={(selected) =>
          picking && setPicked((prev) => ({ ...prev, [picking]: selected }))
        }
      />
    </BittensorModalLayout>
  )
}

const Row: FC<{ label: ReactNode; children: ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-8">
    <div className="whitespace-nowrap">{label}</div>
    <div className="truncate text-body">{children}</div>
  </div>
)
