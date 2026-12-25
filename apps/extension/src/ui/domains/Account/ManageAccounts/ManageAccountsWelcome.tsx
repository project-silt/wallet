import { FolderIcon, XIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { Checkbox } from "@ui/components/Checkbox"
import { Drawer } from "@ui/components/Drawer"
import { IconButton } from "@ui/components/IconButton"
import { Modal } from "@ui/components/Modal"
import { SampleRows } from "@ui/components/SampleRows"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { useAccountsCatalog } from "@ui/state/accounts"
import { useAppState } from "@ui/state/app"
import { IS_POPUP } from "@ui/util/constants"
import { type FC, useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

export const ManageAccountsWelcome = () => {
  const [hideWelcome, setHideWelcome] = useAppState("hideManageAccountsWelcome")
  const { open, close, isOpen } = useOpenClose()

  const catalog = useAccountsCatalog()
  const hasFolders = useMemo(
    () => [...catalog.portfolio, ...catalog.watched].some((a) => a.type === "folder"),
    [catalog]
  )

  const handleClose = useCallback(
    (dontShowAgain: boolean) => {
      if (dontShowAgain) setHideWelcome(true)
      close()
    },
    [close, setHideWelcome]
  )

  useEffect(() => {
    // dont't show the welcome if user already has folders
    if (hasFolders && !hideWelcome) setHideWelcome(true)
    else if (!hideWelcome && !hasFolders) open()
  }, [hasFolders, hideWelcome, open, setHideWelcome])

  return IS_POPUP ? (
    <Drawer anchor={"bottom"} containerId="main" isOpen={isOpen} onDismiss={close}>
      <Content onClose={handleClose} onDismiss={close} />
    </Drawer>
  ) : (
    <Modal isOpen={isOpen} onDismiss={close}>
      <Content onClose={handleClose} onDismiss={close} />
    </Modal>
  )
}

const Content: FC<{
  onClose: (dontShowThisAgain: boolean) => void
  onDismiss: () => void
}> = ({ onClose, onDismiss }) => {
  const { t } = useTranslation()
  const [dontShowThisAgain, setDontShowThisAgain] = useState(false)

  const handleCloseClick = useCallback(() => {
    onClose(dontShowThisAgain)
  }, [dontShowThisAgain, onClose])

  return (
    <div className="flex w-full max-w-185 flex-col gap-8 rounded-t-xl border-grey-850 border-t bg-black p-12">
      <div className="flex w-full justify-between py-4">
        <div className="font-bold text-body text-md">{t("Stay organised with folders")}</div>
        <IconButton onClick={onDismiss}>
          <XIcon />
        </IconButton>
      </div>
      <SampleRows
        rows={[
          {
            icon: <FolderIcon />,
            title: t("Savings"),
            subtitle: t("{{count}} accounts", { count: 2 }),
          },
          {
            icon: <FolderIcon />,
            title: t("Trading"),
            subtitle: t("{{count}} accounts", { count: 3 }),
          },
        ]}
      />
      <p className="text-body-secondary text-sm">
        {t("Group your accounts into folders. A folder shows what its accounts hold together.")}
      </p>
      <div className="text-right">
        <Checkbox
          onChange={(e) => setDontShowThisAgain(e.target.checked)}
          className="flex-row-reverse text-sm"
        >
          {t("Don't show this again")}
        </Checkbox>
      </div>
      <Button primary fullWidth onClick={handleCloseClick}>
        {t("Get started")}
      </Button>
    </div>
  )
}
