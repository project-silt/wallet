import { Spacer } from "@ui/components/Spacer"
import { useBalancesHydrate } from "@ui/state/balances"
import { useTranslation } from "react-i18next"
import { useSearchParams } from "react-router-dom"

import type { AccountAddPageProps } from "../types"
import { JsonAccountImportProvider } from "./context"
import { ImportJsonAccountsForm } from "./ImportJsonAccountsForm"
import { ImportJsonFileDrop } from "./ImportJsonFileDrop"
import { UnlockJsonFileForm } from "./UnlockJsonFileForm"

export const AccountAddJson = ({ onSuccess }: AccountAddPageProps) => {
  useBalancesHydrate() // preload
  const { t } = useTranslation()
  const [params] = useSearchParams()

  return (
    <JsonAccountImportProvider>
      {params.get("from") === "cli" && (
        <p className="mb-8 text-body-secondary text-sm" data-testid="key-file-note">
          {t("A command-line key file is made into a backup file first, with siltcli.")}
        </p>
      )}
      <ImportJsonFileDrop />
      <Spacer />
      <UnlockJsonFileForm />
      <ImportJsonAccountsForm onSuccess={onSuccess} />
    </JsonAccountImportProvider>
  )
}
