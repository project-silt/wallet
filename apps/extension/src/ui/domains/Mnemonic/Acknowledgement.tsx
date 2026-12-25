import { LockIcon, ShieldIcon, XIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { useTranslation } from "react-i18next"

export const Acknowledgement = ({ onContinueClick }: { onContinueClick: () => void }) => {
  const { t } = useTranslation()

  return (
    <div>
      <div className="mb-4 flex flex-col gap-16">
        <div className="flex flex-col gap-12">
          <div className="flex items-center gap-6">
            <span className="flex h-20 items-center rounded-2xl bg-brand-pink/10 p-6 text-brand-pink">
              <LockIcon className="h-10 w-10" />
            </span>
            <span>
              {t(
                "Protect your recovery words. Anyone who has them can access your wallet and funds."
              )}
            </span>
          </div>
          <div className="flex items-center gap-6">
            <span className="flex h-20 items-center rounded-2xl bg-primary/10 p-6 text-primary-700">
              <ShieldIcon className="h-10 w-10" />
            </span>
            <span>{t("Write down your recovery words and keep them somewhere safe.")}</span>
          </div>
          <div className="flex items-center gap-6">
            <span className="flex h-20 items-center rounded-2xl bg-red-500/10 p-6 text-red-500">
              <XIcon className="h-10 w-10" />
            </span>
            <span>{t("If you lose your recovery words, you lose access to your funds.")}</span>
          </div>
        </div>
        <Button primary onClick={onContinueClick} data-testid="mnemonic-acknowledge-button">
          {t("Acknowledge and continue")}
        </Button>
      </div>
    </div>
  )
}
