import type { ProviderType } from "@core/domains/sitesAuthorised/types"
import { Accordion, AccordionIcon } from "@ui/components/Accordion"
import { Button } from "@ui/components/Button"
import { Favicon } from "@ui/components/Favicon"
import { Modal } from "@ui/components/Modal"
import { ModalDialog } from "@ui/components/ModalDialog"
import { Toggle } from "@ui/components/Toggle"
import useAuthorisedSiteById from "@ui/hooks/useAuthorisedSiteById"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { useSubnetDeveloperMode } from "@ui/silt/useSubnetTools"
import { type FC, useCallback, useState } from "react"
import { Trans, useTranslation } from "react-i18next"
import { AuthorisedSiteAccount } from "./AuthorisedSiteAccount"

const Title: FC<{ name: string; domain: string }> = ({ name, domain }) => (
  <div className="flex items-center gap-3 text-base">
    <Favicon url={domain} className="text-[1.25rem]" />
    <div className="ml-2">{name || domain}</div>
  </div>
)

const ConfirmForgetDialog: FC<{
  siteLabel: string
  onConfirm: () => void
  onCancel: () => void
}> = ({ siteLabel, onConfirm, onCancel }) => {
  const { t } = useTranslation()

  return (
    <div className="text-body-secondary text-sm">
      <p className="text-sm">
        <Trans
          t={t}
          defaults="Confirm to forget <Highlight>{{siteLabel}}</Highlight>."
          components={{ Highlight: <span className="text-body" /> }}
          values={{ siteLabel }}
        />
      </p>
      <p className="mt-4 text-sm">
        {t("You can always reconnect to this site by visiting it in the future.")}
      </p>
      <div className="mt-8 grid grid-cols-2 gap-8">
        <Button type="button" onClick={onCancel}>
          {t("Cancel")}
        </Button>
        <Button primary onClick={onConfirm}>
          {t("Forget site")}
        </Button>
      </div>
    </div>
  )
}

const Rule = () => <div className="mx-[1em] inline-block h-[1em] w-0.5 bg-current"></div>

export const AuthorizedSite: FC<{
  id: string
  provider: ProviderType
}> = ({ id, provider }) => {
  const { t } = useTranslation()
  const {
    origin,
    connected,
    availableAddresses,
    toggleAll,
    toggleOne,
    forget,
    advanced,
    setAdvanced,
  } = useAuthorisedSiteById(id, provider)
  const subnetMode = useSubnetDeveloperMode()
  const [showForget, setShowForget] = useState(false)
  const hideForget = useCallback(() => setShowForget(false), [])
  const confirmForget = useCallback(() => {
    forget()
    setShowForget(false)
  }, [forget])

  const { toggle, isOpen } = useOpenClose()

  return (
    <div>
      <button
        type="button"
        className="flex h-24 w-full items-center gap-3 rounded-sm bg-grey-850 px-8 text-left text-body-secondary hover:bg-grey-800 hover:text-body"
        onClick={toggle}
      >
        <div className="text-body">
          <Title name={origin} domain={id} />
        </div>
        <div className="grow text-body-secondary">{origin === "" ? "" : id}</div>
        <div className="mr-3 shrink-0 text-right text-primary">
          {t("{{connectedCount}} of {{totalCount}}", {
            connectedCount: connected?.length ?? 0,
            totalCount: availableAddresses?.length ?? 0,
          })}
        </div>
        <div className="text-lg">
          <AccordionIcon isOpen={isOpen} />
        </div>
      </button>
      <Accordion isOpen={isOpen}>
        <div className="mt-4 flex w-full flex-col gap-2 px-8">
          <div className="text-right text-grey-500 text-xs">
            <button type="button" className="hover:text-body" onClick={() => setShowForget(true)}>
              {t("Forget site")}
            </button>
            <Rule />
            <button type="button" className="hover:text-body" onClick={() => toggleAll(false)}>
              {t("Disconnect all")}
            </button>
            <Rule />
            <button type="button" className="hover:text-body" onClick={() => toggleAll(true)}>
              {t("Connect all")}
            </button>
          </div>
          {subnetMode && (
            <div
              className="my-2 flex items-center gap-4 rounded-sm bg-grey-850 p-4 text-left text-sm"
              data-testid="site-developer-calls"
            >
              <div className="grow">
                <div className="text-body">{t("Allow developer calls")}</div>
                <div className="text-body-secondary text-xs">
                  {t(
                    "Testnet only. This site may ask Silt Wallet to sign calls that have no screen of their own. You still review every value before anything is signed. Turning Subnet developer mode off turns this off too."
                  )}
                </div>
              </div>
              <Toggle
                checked={advanced === true}
                onChange={(e) => setAdvanced(e.target.checked)}
                aria-label={t("Allow developer calls")}
              />
            </div>
          )}
          {availableAddresses.map((address) => (
            <AuthorisedSiteAccount
              key={address}
              address={address}
              isConnected={connected.includes(address)}
              onChange={() => toggleOne(address)}
            />
          ))}
        </div>
      </Accordion>
      <Modal isOpen={showForget} onDismiss={hideForget}>
        <ModalDialog title={t("Forget site")} onClose={hideForget}>
          <ConfirmForgetDialog
            siteLabel={origin ?? id}
            onConfirm={confirmForget}
            onCancel={hideForget}
          />
        </ModalDialog>
      </Modal>
    </div>
  )
}
