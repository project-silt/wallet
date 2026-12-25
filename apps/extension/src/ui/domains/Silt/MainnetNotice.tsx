import { Button } from "@ui/components/Button"
import { SignAlertMessage } from "@ui/domains/Sign/SignAlertMessage"
import { useConnection, useMainnetState, useNetwork, useNetworkChoice } from "@ui/silt/hooks"
import { dismissMainnetNotice, mainnetLive, presetOf, writeNetwork } from "@ui/silt/settings"
import { IS_POPUP } from "@ui/util/constants"
import type { FC, ReactNode } from "react"
import { useTranslation } from "react-i18next"

const Notice: FC<{ title?: ReactNode; children: ReactNode; buttons?: ReactNode }> = ({
  title,
  children,
  buttons,
}) => (
  <div data-testid="mainnet-notice" className="shrink-0">
    <SignAlertMessage type="error" iconSize="lg" textClassName={IS_POPUP ? "text-sm" : "text-base"}>
      {title && <div className="font-bold">{title}</div>}
      <p>{children}</p>
      {buttons && <div className="mt-5 grid grid-cols-2 gap-4">{buttons}</div>}
    </SignAlertMessage>
  </div>
)

const BUTTON = "h-16 rounded-full text-xs"

/**
 * Only a restart of mainnet is news. The wallet says nothing about mainnet starting: until the
 * chain answers it is "Connecting to Silt…", the same as any outage (Lee, 4.4).
 */
export const useIsMainnetNews = () => {
  const network = useNetwork()
  const choice = useNetworkChoice()
  const found = useMainnetState()
  const connection = useConnection()
  if (!network || !choice) return false
  if (!mainnetLive(choice.accepted)) return network.id === "mainnet" && found?.state === "refused"
  return (
    !!choice.accepted?.restarted &&
    !choice.accepted.noticed &&
    !(network.id === "mainnet" && connection.state !== "connected")
  )
}

/** What the wallet says about the network: the testnet, a refused server, or a restart. */
export const MainnetNotice = () => {
  const { t } = useTranslation()
  const network = useNetwork()
  const choice = useNetworkChoice()
  const found = useMainnetState()
  const connection = useConnection()
  if (!network || !choice) return null

  if (network.id === "testnet")
    return <Notice>{t("This is the testnet: its SILT has no value.")}</Notice>

  if (!mainnetLive(choice.accepted)) {
    if (network.id === "mainnet" && found?.state === "refused")
      return (
        <Notice title={t("This isn't Silt mainnet")}>
          {t(
            "The server at rpc.siltnetwork.org failed a check: {{reason}}. The wallet won't use it.",
            { reason: found.reason }
          )}
        </Notice>
      )
    return null
  }

  // "You're on it" only while that's true; the connection message says what is wrong otherwise.
  if (
    !choice.accepted?.restarted ||
    choice.accepted.noticed ||
    (network.id === "mainnet" && connection.state !== "connected")
  )
    return null

  if (network.id === "mainnet")
    return (
      <Notice
        title={t("Silt mainnet was restarted")}
        buttons={
          <Button primary small className={BUTTON} onClick={dismissMainnetNotice}>
            {t("OK")}
          </Button>
        }
      >
        {t("You're on the new chain. Check your balance before you send.")}
      </Notice>
    )

  return (
    <Notice
      title={t("Silt mainnet was restarted")}
      buttons={
        <>
          <Button small className={BUTTON} onClick={dismissMainnetNotice}>
            {t("Stay")}
          </Button>
          <Button
            primary
            small
            className={BUTTON}
            onClick={() => writeNetwork(presetOf("mainnet")).then(dismissMainnetNotice)}
          >
            {t("Switch")}
          </Button>
        </>
      }
    >
      {t("You chose another network.")}
    </Notice>
  )
}
