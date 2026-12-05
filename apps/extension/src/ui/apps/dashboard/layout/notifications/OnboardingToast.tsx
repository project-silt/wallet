import { IS_FIREFOX } from "@common/constants"
import { ExtensionButtonIcon, PinIcon } from "@talismn/icons"
import { notifyCustom } from "@ui/components/Notifications"
import { useEffect, useMemo } from "react"
import { Trans, useTranslation } from "react-i18next"
import { useLocation, useSearchParams } from "react-router-dom"

// without this singleton, if the full page loader appears the hook and associated notification may trigger twice
const CACHE = {
  notified: false,
}

export const OnboardingToast = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const { state } = useLocation()
  const { t } = useTranslation()
  const wallet = chrome.runtime.getManifest().name

  // OnboardNotification can only be a ReactNode, not a ReactComponent
  // (this is to conform to the react-toastify `ToastContent` interface)
  // so we have to build it here since we need the `t` reference, which comes from a hook
  const OnboardNotification = useMemo(
    () => (
      <div className="flex items-center gap-8 p-4">
        <div>
          <img src="/favicon.svg" width="34" height="34" alt="" />
        </div>
        <div className="grow leading-12" data-testid="onboarding-toast-animated">
          {t("Pin {{wallet}} for easy access", { wallet })}
          <br />
          <Trans
            t={t}
            defaults="Click <ExtensionButtonIcon /> then <PinIcon /> to pin {{wallet}}"
            values={{ wallet }}
            components={{
              ExtensionButtonIcon: <ExtensionButtonIcon className="inline-block align-baseline" />,
              PinIcon: <PinIcon className="inline-block" />,
            }}
          />
        </div>
      </div>
    ),
    [t, wallet]
  )

  useEffect(() => {
    if (!searchParams.has("onboarded") || IS_FIREFOX) return

    // The portfolio may already be showing an account or action by the time this mounts.
    const remaining = new URLSearchParams(searchParams)
    remaining.delete("onboarded")
    setSearchParams(remaining, { replace: true, state })

    if (CACHE.notified) return
    CACHE.notified = true
    notifyCustom(OnboardNotification, {
      autoClose: 8000,
      position: "bottom-right",
      closeButton: true,
      closeOnClick: true,
    })
  }, [searchParams, setSearchParams, state, OnboardNotification])

  return null
}
