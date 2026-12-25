import { api } from "@ui/api"
import { notify } from "@ui/components/Notifications"
import { useMnemonicUnlock } from "@ui/domains/Mnemonic/MnemonicUnlock"
import { Verify as VerifyBase } from "@ui/domains/Mnemonic/Verify"
import { useTranslation } from "react-i18next"

import { Stages, useMnemonicBackupModal } from "../context"

export const Verify = () => {
  const { t } = useTranslation()
  const { setStage, close } = useMnemonicBackupModal()
  const { mnemonic, mnemonicId } = useMnemonicUnlock()

  if (!mnemonic) return null
  return (
    <VerifyBase
      mnemonic={mnemonic}
      onBack={() => {
        setStage(Stages.Show)
      }}
      onComplete={async () => {
        // the words were put back in order: that is the backup, so stop reminding
        try {
          if (!mnemonicId) throw new Error(t("These recovery words weren't found"))
          await api.mnemonicConfirm(mnemonicId, true)
          setStage(Stages.Complete)
        } catch (err) {
          notify({
            type: "error",
            title: t("Failed to change status"),
            subtitle: (err as Error)?.message ?? "",
          })
        }
      }}
      onSkip={close}
    />
  )
}
