import { VerificationComplete } from "@ui/domains/Mnemonic/VerificationComplete"
import { useTranslation } from "react-i18next"

import { useMnemonicCreateModal } from "./context"
import { MnemonicCreateModalDialog } from "./Dialog"

export const Complete = () => {
  const { t } = useTranslation()
  const { complete } = useMnemonicCreateModal()

  return (
    <MnemonicCreateModalDialog title={t("Verification complete")}>
      <VerificationComplete onComplete={complete} />
    </MnemonicCreateModalDialog>
  )
}
