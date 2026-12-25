import type { DotNetwork } from "@talismn/chaindata-provider"
import { AccountPill } from "@ui/domains/Account/AccountPill"
import { NetworkLogo } from "@ui/domains/Networks/NetworkLogo"
import { OrderOutlook } from "@ui/domains/Swap/components/OrderOutlook"
import { SiltReviewDetails } from "@ui/domains/Transactions/SiltReviewDetails"
import type { FC } from "react"
import { Trans, useTranslation } from "react-i18next"

import { SignAlertMessage } from "../SignAlertMessage"
import { usePolkadotSigningRequest } from "../SignRequestContext"
import { ViewDetailsSub } from "../ViewDetails/ViewDetailsSub"

export const SubSignBody: FC = () => {
  const { t } = useTranslation()
  const {
    account,
    chain,
    url,
    request,
    review,
    refused,
    paysElsewhere,
    paysNobody,
    setOrdersShown,
    isAdvanced,
  } = usePolkadotSigningRequest()

  return (
    <div className="flex grow animate-fade-in flex-col">
      <h1 className="mb-6 font-bold text-body text-md">
        {refused ? t("Request refused") : t("Approve request")}
      </h1>
      <div className="mb-4 break-all text-sm" data-testid="request-origin">
        <Trans
          t={t}
          components={{ Origin: <span className="text-body" /> }}
          defaults="from <Origin>{{url}}</Origin>"
          values={{ url }}
        />
      </div>
      {refused || !account ? (
        <SignAlertMessage type="error">{refused}</SignAlertMessage>
      ) : (
        <>
          <h2 className="text-base leading-16">
            <Trans
              t={t}
              components={{
                RequestType: <>{t("request")}</>,
                Account: <AccountPill account={account} ss58Format={chain?.prefix ?? undefined} />,
                Extra: <ChainLabel chain={chain} />,
              }}
              defaults="You are approving a <RequestType /> with account <Account /><Extra />"
            />
          </h2>
          <div className="my-8 flex justify-center">
            <ViewDetailsSub />
          </div>
          {isAdvanced && (
            <div data-testid="developer-call">
              <SignAlertMessage className="mb-4" type="error">
                {t(
                  "Developer call, testnet only. Silt Wallet has no screen of its own for it: read every value below. It signs exactly these, as Silt Wallet read them."
                )}
              </SignAlertMessage>
            </div>
          )}
          {request.memo && (
            <SignAlertMessage className="mb-4">
              {t("Note from {{site}}: {{memo}}", { site: new URL(url).host, memo: request.memo })}
            </SignAlertMessage>
          )}
          {paysElsewhere && (
            <SignAlertMessage className="mb-4" type="error">
              {t(
                "This site asks to send all your future staking rewards to an address that isn't one of your accounts. Only approve if you meant to pay your rewards to someone else."
              )}
            </SignAlertMessage>
          )}
          {paysNobody && (
            <SignAlertMessage className="mb-4" type="error">
              {t(
                "This site asks to pay your future staking rewards to nobody. You would earn nothing on your stake."
              )}
            </SignAlertMessage>
          )}
          <SiltReviewDetails review={review} />
          {review.decoded && review.client && !review.result && !review.isReadingOrder && (
            <div className="mt-8 text-left">
              <OrderOutlook
                call={review.decoded}
                offer={review.offer}
                signer={account.address}
                client={review.client}
                onShown={setOrdersShown}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}

const ChainLabel = ({ chain }: { chain: DotNetwork | null }) => {
  const { t } = useTranslation()

  if (!chain) return null

  return (
    <Trans
      t={t}
      components={{
        ChainName: <ChainName chain={chain} />,
      }}
      defaults="on <ChainName />"
    ></Trans>
  )
}

const ChainName = ({ chain }: { chain: DotNetwork }) => {
  return (
    <span className="inline-flex max-w-full items-baseline gap-[0.3em] text-body">
      <span>
        <NetworkLogo
          networkId={chain.id}
          className="inline-block shrink-0 align-middle text-[1.4em]"
        />
      </span>
      <span className="truncate">{chain.name}</span>
    </span>
  )
}
