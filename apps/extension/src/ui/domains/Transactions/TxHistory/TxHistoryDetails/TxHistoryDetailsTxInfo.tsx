import type { WalletTransaction } from "@core/domains/transactions/types"
import { type NetworkId, parseTokenId } from "@talismn/chaindata-provider"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import type { FC, ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import { TxHistoryDetailsAddress } from "./TxHistoryDetailsAddress"

export const TxHistoryDetailsTxInfo: FC<{
  tx: WalletTransaction
}> = ({ tx }) => {
  const txInfo = tx.txInfo
  if (!txInfo) return null

  switch (txInfo.type) {
    case "transfer":
      return <TransferTxInfo txInfo={txInfo} networkId={tx.networkId} />
    case "bittensor-staking":
      return <BittensorStakingTxInfo txInfo={txInfo} />
    case "silt-change":
      return <SiltChangeTxInfo txInfo={txInfo} networkId={tx.networkId} />
  }
}

/** What an indexed transaction changed in the account, and where a send went. */
const SiltChangeTxInfo: FC<{
  networkId: NetworkId
  txInfo: Extract<WalletTransaction["txInfo"], { type: "silt-change" }>
}> = ({ networkId, txInfo: { changes, to, from } }) => {
  const { t } = useTranslation()
  return (
    <TxInfoCard>
      <div className="flex flex-col gap-2">
        {changes.map(({ tokenId, amount }) => {
          const out = amount.startsWith("-")
          return (
            <div key={tokenId}>
              {out ? t("Out") : t("In")}{" "}
              <TokensAndFiat
                planck={out ? amount.slice(1) : amount}
                tokenId={tokenId}
                withLogo
                noFiat
                className="text-body"
              />
            </div>
          )
        })}
        {!!from && (
          <div>
            {t("From")} <TxHistoryDetailsAddress address={from} networkId={networkId} fromIndexer />
          </div>
        )}
        {!!to && (
          <div>
            {t("To")} <TxHistoryDetailsAddress address={to} networkId={networkId} fromIndexer />
          </div>
        )}
      </div>
    </TxInfoCard>
  )
}

const TxInfoCard: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="scrollable scrollable-700 overflow-x-auto rounded-sm bg-grey-800 p-8 py-4 text-body-secondary leading-paragraph">
    {children}
  </div>
)

const TransferTxInfo: FC<{
  networkId: NetworkId
  txInfo: Extract<WalletTransaction["txInfo"], { type: "transfer" }>
}> = ({ networkId, txInfo: { to, value, tokenId } }) => {
  const { t } = useTranslation()

  return (
    <TxInfoCard>
      <Trans
        t={t}
        defaults="Send <Tokens /> to <Address />"
        components={{
          Tokens: (
            <TokensAndFiat planck={value} tokenId={tokenId} withLogo noFiat className="text-body" />
          ),
          Address: <TxHistoryDetailsAddress address={to} networkId={networkId} />,
        }}
      />
    </TxInfoCard>
  )
}

const BittensorStakingTxInfo: FC<{
  txInfo: Extract<WalletTransaction["txInfo"], { type: "bittensor-staking" }>
}> = ({ txInfo }) => {
  const { t } = useTranslation()
  // Stake: TAO (substrate-native) -> ALPHA, Unstake: ALPHA -> TAO
  const isStake = parseTokenId(txInfo.fromTokenId).type === "substrate-native"

  const components = {
    FromTokens: (
      <TokensAndFiat
        planck={txInfo.fromAmount}
        tokenId={txInfo.fromTokenId}
        withLogo
        noFiat
        className="text-body"
      />
    ),
    ToTokens: (
      <TokensAndFiat
        planck={txInfo.toAmount}
        tokenId={txInfo.toTokenId}
        withLogo
        noFiat
        className="text-body"
      />
    ),
  }

  return (
    <TxInfoCard>
      {isStake ? (
        <Trans t={t} defaults="Stake <FromTokens /> for <ToTokens />" components={components} />
      ) : (
        <Trans t={t} defaults="Unstake <FromTokens /> for <ToTokens />" components={components} />
      )}
    </TxInfoCard>
  )
}
