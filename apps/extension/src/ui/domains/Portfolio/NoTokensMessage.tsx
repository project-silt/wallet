import { CopyIcon } from "@talismn/icons"
import { PillButton } from "@ui/components/PillButton"
import { useCallback } from "react"
import { useTranslation } from "react-i18next"

import { useCopyAddressModal } from "../CopyAddress"
import { usePortfolioNavigation } from "./usePortfolioNavigation"

type NoTokensMessageProps = {
  symbol: string
}

export const NoTokensMessage = ({ symbol }: NoTokensMessageProps) => {
  const { t } = useTranslation()
  const { selectedAccount, selectedFolder } = usePortfolioNavigation()
  const { open } = useCopyAddressModal()

  const handleCopy = useCallback(() => {
    open({ address: selectedAccount?.address, qr: true })
  }, [selectedAccount?.address, open])

  return (
    <div className="flex flex-col items-center justify-center rounded bg-field py-36 text-body-secondary">
      <div>
        {selectedAccount
          ? t("You don't have any {{symbol}} in this account", { symbol })
          : selectedFolder
            ? t("You don't have any {{symbol}} in this folder", { symbol })
            : t("You don't have any {{symbol}} in Silt Wallet", { symbol })}
      </div>
      <div className="mt-12 flex justify-center gap-4">
        <PillButton size="sm" icon={CopyIcon} onClick={handleCopy}>
          {t("Copy address")}
        </PillButton>
      </div>
    </div>
  )
}
