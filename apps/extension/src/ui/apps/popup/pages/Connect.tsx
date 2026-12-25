import type { Account } from "@core/domains/keyring/exports"
import type { ProviderType } from "@core/domains/sitesAuthorised/types"
import type { KnownRequestIdOnly } from "@core/libs/requests/types"
import { InfoIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { AppPill } from "@ui/components/AppPill"
import { Button } from "@ui/components/Button"
import { Drawer } from "@ui/components/Drawer"
import { notify } from "@ui/components/Notifications"
import { ConnectAccountsContainer } from "@ui/domains/Site/ConnectAccountsContainer"
import { ConnectedAccountsPolkadot } from "@ui/domains/Site/ConnectedAccountsPolkadot"
import { useInjectableAccounts } from "@ui/hooks/useInjectableAccounts"
import { useRequest } from "@ui/state/requests"
import capitalize from "lodash-es/capitalize"
import { type FC, useCallback, useEffect, useMemo, useState } from "react"
import { Trans, useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"
import { PopupContent, PopupFooter, PopupHeader, PopupLayout } from "../Layout/PopupLayout"
import { useNextRequest } from "./useNextRequest"

const NoAccountWarning = ({
  onIgnoreClick,
  onAddAccountClick,
  type,
}: {
  type: ProviderType
  onIgnoreClick: () => void
  onAddAccountClick: () => void
}) => {
  const { t } = useTranslation()
  return (
    <Drawer isOpen anchor="bottom" containerId="main">
      <div className="flex flex-col gap-8 rounded-t-xl bg-grey-800 p-12">
        <div className="w-full text-center">
          <InfoIcon className="inline-block text-3xl text-primary-500" />
        </div>
        <p className="text-center text-body-secondary">
          <Trans
            t={t}
            defaults="This application requires a <br/><strong>{{type}} account</strong> to connect.<br/>Would you like to create or import one?"
            components={{ strong: <strong className="text-body" />, br: <br /> }}
            values={{ type: capitalize(type) }}
          />
        </p>
        <div className="mt-4 grid grid-cols-2 gap-8">
          <Button onClick={onIgnoreClick}>{t("No")}</Button>
          <Button primary onClick={onAddAccountClick}>
            {t("Yes")}
          </Button>
        </div>
      </div>
    </Drawer>
  )
}

type ConnectComponent = FC<{
  siteUrl: string
  connected: string[]
  setConnected: (connected: string[]) => void
  onNoAccountClose: (navigateToAddAccount: boolean) => () => void
}>

export const Connect: FC<{ className?: string }> = ({ className }) => {
  const { t } = useTranslation()
  const { id } = useParams<"id">() as KnownRequestIdOnly<"auth">
  const authRequest = useRequest(id)
  const onDone = useNextRequest(id)
  const [connected, setConnected] = useState<string[]>([])

  // answered, here or by the background: go to the next request
  useEffect(() => {
    if (!authRequest) onDone()
  }, [authRequest, onDone])

  const authorise = useCallback(async () => {
    if (!authRequest) return
    try {
      await api.dappApproveConnect(authRequest.idStr, connected)
    } catch (err) {
      notify({ type: "error", title: t("Failed to connect"), subtitle: (err as Error).message })
    }
  }, [authRequest, connected, t])

  const reject = useCallback(() => {
    if (!authRequest) return
    api
      .dappReject(authRequest.idStr, {
        code: "Rejected",
        message: "The user declined to connect.",
      })
      .catch((err) =>
        notify({ type: "error", title: t("Failed to reject"), subtitle: (err as Error).message })
      )
  }, [authRequest, t])

  useEffect(() => {
    if (authRequest) api.dappShown(authRequest.idStr)
  }, [authRequest])

  const onNoAccountClose = useCallback(
    (navigateToAddAccount: boolean) => () => {
      if (navigateToAddAccount) api.dashboardOpen("/accounts/add")
      reject()
    },
    [reject]
  )

  if (!authRequest) return null

  return (
    <PopupLayout className={className}>
      <PopupHeader>
        <AppPill url={authRequest.url} />
      </PopupHeader>
      <ConnectPolkadot
        siteUrl={authRequest.url}
        connected={connected}
        setConnected={setConnected}
        onNoAccountClose={onNoAccountClose}
      />

      <PopupFooter>
        <div className="grid w-full grid-cols-2 gap-12">
          <Button onClick={reject} data-testid="connection-reject-button">
            {t("Reject")}
          </Button>
          <Button
            primary
            onClick={authorise}
            disabled={connected.length <= 0}
            data-testid="connection-connect-button"
          >
            {t("Connect")} {connected.length > 0 && connected.length}
          </Button>
        </div>
      </PopupFooter>
    </PopupLayout>
  )
}

const ConnectPolkadot: ConnectComponent = ({
  siteUrl,
  connected,
  setConnected,
  onNoAccountClose,
}) => {
  const { t } = useTranslation()

  const accounts = useInjectableAccounts(siteUrl, "polkadot")

  const activeAccounts = useMemo(
    () => accounts.map((acc) => [acc, connected.includes(acc.address)] as [Account, boolean]),
    [accounts, connected]
  )

  return (
    <PopupContent>
      <div className="break-all pt-6 text-center text-body text-sm" data-testid="request-origin">
        {siteUrl}
      </div>
      <h3 className="mt-0 mb-6 pt-10 text-body-secondary text-sm">
        {t("Choose the accounts to connect")}
      </h3>
      <section className="flex flex-col gap-4">
        <ConnectAccountsContainer
          status="disabled"
          connectedAddresses={connected}
          label={t("Silt")}
          infoText={t(
            "The site sees these addresses and account names. It must ask you before every transaction."
          )}
          isSingleProvider
        >
          <ConnectedAccountsPolkadot
            activeAccounts={activeAccounts}
            onUpdateAccounts={setConnected}
          />
        </ConnectAccountsContainer>
        {!accounts.length && (
          <NoAccountWarning
            type={"polkadot"}
            onIgnoreClick={onNoAccountClose(false)}
            onAddAccountClick={onNoAccountClose(true)}
          />
        )}
      </section>
    </PopupContent>
  )
}
