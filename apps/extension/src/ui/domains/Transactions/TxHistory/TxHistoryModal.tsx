import { log } from "@common/log"
import type { WalletTransaction } from "@core/domains/transactions/types"
import { getBlockExplorerLabel, getBlockExplorerUrls } from "@talismn/chaindata-provider"
import { ExternalLinkIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { Modal } from "@ui/components/Modal"
import { ModalDialog } from "@ui/components/ModalDialog"
import { useShownBlock } from "@ui/silt/hooks"
import { useAccountByAddress } from "@ui/state/accounts"
import { useNetworkById } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import { IS_EMBEDDED_POPUP } from "@ui/util/constants"
import { t } from "i18next"
import { type FC, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { ShortTitle } from "../SiltReviewDetails"
import { TxProgress } from "../TxProgress"
import { TxHistoryDetailsAddress } from "./TxHistoryDetails/TxHistoryDetailsAddress"
import { TxHistoryDetailsIdentifier } from "./TxHistoryDetails/TxHistoryDetailsIdentifier"
import { TxHistoryDetailsNetwork } from "./TxHistoryDetails/TxHistoryDetailsNetwork"
import { TxHistoryDetailsTimestamp } from "./TxHistoryDetails/TxHistoryDetailsTimestamp"
import { TxHistoryDetailsTokens } from "./TxHistoryDetails/TxHistoryDetailsTokens"
import { TxHistoryDetailsTxInfo } from "./TxHistoryDetails/TxHistoryDetailsTxInfo"
import { TxHistoryDetailsUrl } from "./TxHistoryDetails/TxHistoryDetailsUrl"
import { WatchOnlyTag } from "./WatchOnlyTag"

type TxHistoryModalProps = {
  tx?: WalletTransaction
  isOpen: boolean
  onClose: () => void
}

export const TxHistoryModal: FC<TxHistoryModalProps> = ({ tx, isOpen, onClose }) => {
  // cache the tx so we continue displaying it while modal fades out
  const [cachedTx, setCachedTx] = useState(() => tx)
  useEffect(() => {
    if (tx) {
      log.log("[tx] TxHistoryModal", tx)
      setCachedTx(tx)
    }
  }, [tx])

  const displayTx = tx ?? cachedTx

  return (
    <Modal isOpen={isOpen} onDismiss={onClose} containerId="main">
      {!!displayTx && (
        <DialogWrapper tx={displayTx} onClose={onClose}>
          <ModalContent tx={displayTx} onClose={onClose} />
        </DialogWrapper>
      )}
    </Modal>
  )
}

const DialogWrapper: FC<{ tx: WalletTransaction; onClose: () => void; children: ReactNode }> = ({
  tx,
  children,
  onClose,
}) => {
  const { t } = useTranslation()
  return (
    <ModalDialog
      title={t("Transaction details")}
      className={cn("h-150 w-100", tx.status === "pending" && "[&_header]:invisible")}
      onClose={onClose}
    >
      {children}
    </ModalDialog>
  )
}

const ModalContent: FC<{
  tx: WalletTransaction
  onClose: () => void
}> = ({ tx, onClose }) => {
  switch (tx.status) {
    case "pending":
      return (
        <TxProgress hash={getTransactionId(tx)} onClose={onClose} networkIdOrHash={tx.networkId} />
      )
    default:
      return <TxHistoryDetailsContent tx={tx} />
  }
}

const TxHistoryDetailsContent: FC<{ tx: WalletTransaction }> = ({ tx }) => (
  <div className="flex size-full flex-col gap-8 overflow-hidden">
    <div className="grow overflow-y-auto">
      <TxHistoryDetails tx={tx} />
    </div>
    <TxHistoryActions tx={tx} />
  </div>
)

type TxHistoryActionsProps = {
  tx: WalletTransaction
}

const TxHistoryActions: FC<TxHistoryActionsProps> = ({ tx }) => {
  const { t } = useTranslation()
  const network = useNetworkById(tx.networkId)

  const explorerLinks = useMemo(() => {
    if (!network) return []
    return getBlockExplorerUrls(network, { type: "transaction", id: getTransactionId(tx) })
  }, [tx, network])

  const handleExternal = useCallback((url: string) => {
    window.open(url, "_blank")
    if (IS_EMBEDDED_POPUP) window.close()
  }, [])

  const buttonsCount = explorerLinks.length ? 1 : 0

  if (!buttonsCount) return null

  return (
    <div className="grid grid-cols-1">
      {explorerLinks.map((url) => (
        <Button
          primary
          key={url}
          className={cn("h-28", buttonsCount > 1 && "text-sm")}
          small={buttonsCount > 1}
          iconLeft={ExternalLinkIcon}
          onClick={() => handleExternal(url)}
        >
          {t("View on {{label}}", { label: getBlockExplorerLabel(url) })}
        </Button>
      ))}
    </div>
  )
}

type TxHistoryDetailsProps = {
  tx: WalletTransaction
}

const TxHistoryDetails: FC<TxHistoryDetailsProps> = ({ tx }) => {
  const network = useNetworkById(tx.networkId)
  const account = useAccountByAddress(tx.account)
  // chain height + SiltHeightOffset, as Siltapp shows it (BH-5); the indexer gives the raw height
  const block = useShownBlock(tx.blockNumber, tx.networkId)

  return (
    <div className="flex w-full flex-col gap-4 overflow-hidden">
      <TxHistoryDetailsRow title={t("Network")}>
        <TxHistoryDetailsNetwork networkId={tx.networkId} />
      </TxHistoryDetailsRow>
      {tx.siteUrl && (
        <TxHistoryDetailsRow title={t("Source")}>
          <TxHistoryDetailsUrl url={tx.siteUrl} />
        </TxHistoryDetailsRow>
      )}
      <TxHistoryDetailsRow title={tx.indexed ? t("Account") : t("From")}>
        <TxHistoryDetailsAddress networkId={tx.networkId} address={tx.account} />
        <WatchOnlyTag account={account} className="ml-2" />
      </TxHistoryDetailsRow>
      <TxHistoryDetailsRow title={tx.indexed ? t("Time") : t("Submitted at")}>
        <TxHistoryDetailsTimestamp timestamp={tx.timestamp} />
      </TxHistoryDetailsRow>
      {block !== undefined && (
        <TxHistoryDetailsRow title={t("Block number")}>
          <span data-testid="block-number">{block}</span>
        </TxHistoryDetailsRow>
      )}
      {!!tx.txInfo && (
        <TxHistoryDetailsRow
          title={tx.txInfo.type === "silt-change" ? t("Amounts") : t("In-wallet transaction")}
        >
          <TxHistoryDetailsTxInfo tx={tx} />
        </TxHistoryDetailsRow>
      )}
      {!!tx.label && (
        <TxHistoryDetailsRow title={t("Details")}>
          <ShortTitle text={tx.label} />
        </TxHistoryDetailsRow>
      )}
      {!!tx.note && <TxHistoryDetailsRow title={t("Note")}>{tx.note}</TxHistoryDetailsRow>}
      {!!tx.error && <TxHistoryDetailsRow title={t("Error")}>{tx.error}</TxHistoryDetailsRow>}
      {!!tx.fee && !!network && (
        <TxHistoryDetailsRow title={t("Fee")}>
          <TxHistoryDetailsTokens value={tx.fee} tokenId={network.nativeTokenId} />
        </TxHistoryDetailsRow>
      )}
      <TxHistoryDetailsRow title={t("Transaction hash")}>
        <TxHistoryDetailsIdentifier tx={tx} />
      </TxHistoryDetailsRow>
    </div>
  )
}

const TxHistoryDetailsRow: FC<{ title: ReactNode; extra?: ReactNode; children: ReactNode }> = ({
  title,
  extra,
  children,
}) => {
  return (
    <div className="flex shrink-0 flex-col gap-2">
      <div className="flex w-full justify-between text-body-secondary">
        <div>{title}</div>
        <div>{extra}</div>
      </div>
      <div className="text-body">{children}</div>
    </div>
  )
}

const getTransactionId = (tx: WalletTransaction) => tx.hash
