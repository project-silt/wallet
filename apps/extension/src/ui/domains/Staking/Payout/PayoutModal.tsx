import { Modal } from "@ui/components/Modal"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { SapiSendButton } from "@ui/domains/Transactions/SapiSendButton"
import { useAccountByAddress } from "@ui/state/accounts"
import { useSiltNetwork } from "@ui/state/bittensor"
import { useNetworkById } from "@ui/state/chaindata"
import { Suspense } from "react"
import { useTranslation } from "react-i18next"
import { TokenLogo } from "../../Asset/TokenLogo"
import { TokensAndFiat } from "../../Asset/TokensAndFiat"
import { BittensorStakingModalHeader } from "../Bittensor/components/BittensorModalHeader"
import { ModalContent, STAKING_MODAL_CONTENT_CONTAINER_ID } from "../shared/ModalContent"
import { StakingAccountDisplay } from "../shared/StakingAccountDisplay"
import { StakingRewardsToRow } from "../shared/StakingRewardsTo"
import { usePayoutModal } from "./usePayoutModal"
import { usePayoutInfo } from "./useUnpaidRewards"

const ModalHeader = () => {
  const { t } = useTranslation()
  const { close } = usePayoutModal()

  return <BittensorStakingModalHeader title={t("Pay out rewards")} onCloseModal={close} withClose />
}

const ModalBody = () => {
  const { t } = useTranslation()
  const { address, close } = usePayoutModal()
  const network = useNetworkById(useSiltNetwork().id, "polkadot")
  const tokenId = network?.nativeTokenId
  const account = useAccountByAddress(address)
  const { data, error } = usePayoutInfo(address)

  if (!account) return null

  return (
    <div className="flex min-h-0 w-full grow flex-col" data-fits>
      <SapiSendButton
        containerId={STAKING_MODAL_CONTENT_CONTAINER_ID}
        label={t("Pay out")}
        loading={!data}
        payload={data?.payload}
        onClose={close}
        problem={
          error
            ? t("Can't read your rewards right now, so nothing can be paid out: {{error}}", {
                error: error.message,
              })
            : undefined
        }
      >
        <h2 className="pb-10 text-center font-bold text-lg">{t("You are paying out rewards")}</h2>
        <div className="flex w-full flex-col rounded bg-grey-900 p-8 text-body-secondary">
          <div className="flex items-center justify-between gap-8 pb-2">
            <div className="whitespace-nowrap">{t("Your share")}</div>
            <div className="flex items-center gap-4 overflow-hidden">
              <TokenLogo tokenId={tokenId} className="shrink-0 text-lg" />
              {data && (
                <TokensAndFiat
                  isBalance
                  tokenId={tokenId}
                  planck={data.amount}
                  noCountUp
                  tokensClassName="text-body"
                  fiatClassName="text-body-secondary"
                />
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-8 pt-2">
            <div className="whitespace-nowrap">{t("Account")}</div>
            <div className="flex items-center gap-4 overflow-hidden">
              <StakingAccountDisplay address={account.address} chainId={network?.id} />
            </div>
          </div>
          <StakingRewardsToRow address={account.address} className="pt-4" />
          {!!data && (
            <p className="pt-8 text-xs leading-paragraph">
              {data.waiting > 0
                ? t("{{count}} more rewards can be paid out after these.", { count: data.waiting })
                : data.count
                  ? t("These are all the rewards waiting for this account.")
                  : t("There are no rewards to pay out.")}
            </p>
          )}
        </div>
      </SapiSendButton>
    </div>
  )
}

export const PayoutModal = () => {
  const { isOpen, close } = usePayoutModal()

  return (
    <Modal containerId="main" isOpen={isOpen} onDismiss={close}>
      <Suspense fallback={<SuspenseTracker name="PayoutModal" />}>
        <ModalContent ModalHeader={ModalHeader} ModalBody={ModalBody} />
      </Suspense>
    </Modal>
  )
}
