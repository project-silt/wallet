import { Button } from "@ui/components/Button"
import { Checkbox } from "@ui/components/Checkbox"
import { Mnemonic } from "@ui/domains/Mnemonic/Mnemonic"
import { useCallback, useState } from "react"
import { useTranslation } from "react-i18next"

import { Stages, useMnemonicCreateModal } from "./context"
import { MnemonicCreateModalDialog } from "./Dialog"

const MnemonicFormInner = () => {
  const { t } = useTranslation()
  const { mnemonic, setConfirmed, setStage, complete } = useMnemonicCreateModal()
  const [canConfirm, setCanConfirm] = useState(false)

  const handleContinueClick = useCallback(() => {
    if (!mnemonic) return
    setStage(Stages.Verify)
  }, [mnemonic, setStage])

  const handleMnemonicRevealed = useCallback(() => {
    setCanConfirm(true)
  }, [])

  return (
    <div className="flex grow flex-col gap-16">
      <div className="flex flex-col gap-4">
        <Mnemonic mnemonic={mnemonic} onReveal={handleMnemonicRevealed} />
      </div>

      <div className="flex flex-col gap-8">
        <Checkbox
          disabled={!canConfirm}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="gap-8! text-body-secondary text-sm hover:text-body [&>span]:leading-paragraph"
        >
          {t("I have backed up my recovery words, don’t remind me again")}
        </Checkbox>
        <div className="flex flex-col gap-6">
          <Button primary fullWidth disabled={!canConfirm} onClick={handleContinueClick}>
            {t("Verify recovery words")}
          </Button>
          <button
            className="flex h-11 cursor-pointer gap-5 self-center font-bold text-grey-300 text-sm hover:text-body"
            onClick={complete}
            type="button"
            data-testid="mnemonic-skip-verification-button"
          >
            {t("Back up later")}
          </button>
        </div>
      </div>
    </div>
  )
}

export const MnemonicCreateForm = () => {
  const { t } = useTranslation()
  return (
    <MnemonicCreateModalDialog title={t("New recovery words")}>
      <div className={"flex w-full flex-col gap-8"}>
        <div className="text-body-secondary text-sm">
          {t(
            "Your recovery words give access to your wallet and funds. Write them down and keep them somewhere safe."
          )}
        </div>
        <MnemonicFormInner />
      </div>
    </MnemonicCreateModalDialog>
  )
}
