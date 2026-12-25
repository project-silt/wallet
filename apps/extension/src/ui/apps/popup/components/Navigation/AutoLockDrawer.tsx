import { ChevronLeftIcon } from "@talismn/icons"
import { Drawer } from "@ui/components/Drawer"
import { ExclusiveButtonsList } from "@ui/components/ExclusiveButtonsList"
import { IconButton } from "@ui/components/IconButton"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { useGlobalOpenClose } from "@ui/hooks/useGlobalOpenClose"
import { useSetting } from "@ui/state/settings"
import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"

export const useAutoLockDrawerOpenClose = () => useGlobalOpenClose("auto-lock-drawer")

const AutoLockEditor = () => {
  const { t } = useTranslation()
  const { close } = useAutoLockDrawerOpenClose()
  const [autoLockTimeout, setAutoLockTimeout] = useSetting("autoLockMinutes")

  const options = useMemo(
    () => [
      { value: 0, label: t("Disabled") },
      { value: 1, label: t("{{count}} minute", { count: 1 }) },
      { value: 5, label: t("{{count}} minutes", { count: 5 }) },
      { value: 15, label: t("{{count}} minutes", { count: 15 }) },
      { value: 30, label: t("{{count}} minutes", { count: 30 }) },
      { value: 60, label: t("{{count}} minutes", { count: 60 }) },
    ],
    [t]
  )

  const handleChange = useCallback(
    (value: number) => {
      setAutoLockTimeout(value)
      close()
    },
    [close, setAutoLockTimeout]
  )

  return <ExclusiveButtonsList options={options} value={autoLockTimeout} onChange={handleChange} />
}

const AutoLockDrawerContent = () => {
  const { t } = useTranslation()
  const { close } = useAutoLockDrawerOpenClose()

  return (
    <div className="flex h-150 w-100 flex-col gap-10 bg-black pt-10 text-body-secondary">
      <div className="flex items-center gap-3 px-8 font-bold text-base text-white">
        <IconButton onClick={close}>
          <ChevronLeftIcon />
        </IconButton>
        <div>{t("Auto-lock timer")}</div>
      </div>

      <div className="px-8">
        <p className="text-xs">{t("Lock Silt Wallet when you haven't used it for this long")}</p>
      </div>
      <ScrollContainer className="grow" innerClassName="px-8 pb-8">
        <AutoLockEditor />
      </ScrollContainer>
    </div>
  )
}

export const AutoLockDrawer = () => {
  const { isOpen } = useAutoLockDrawerOpenClose()

  return (
    // opened from the quick Settings panel: above its dimming layer (z-20) and the nav (z-30)
    <Drawer anchor="right" isOpen={isOpen} containerId="main" className="z-40">
      <AutoLockDrawerContent />
    </Drawer>
  )
}
