import { Button } from "@ui/components/Button"
import { Mnemonic } from "@ui/domains/Mnemonic/Mnemonic"
import { Verify } from "@ui/domains/Mnemonic/Verify"
import { useLoginCheck } from "@ui/hooks/useLoginCheck"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Navigate } from "react-router-dom"

import { OnboardDialog } from "../components/OnboardDialog"
import { useOnboard } from "../context"
import { OnboardLayout } from "../OnboardLayout"

/** The first account's words, then the check that the user has them. The account already exists. */
export const RecoveryPhrasePage = () => {
  const { t } = useTranslation()
  const { created, completeOnboarding, leave } = useOnboard()
  const { isLoggedIn } = useLoginCheck()
  const [isRevealed, setIsRevealed] = useState(false)
  const [isVerifying, setIsVerifying] = useState(false)

  // once the wallet locks, the words need the password again: Settings, Recovery Phrases
  useEffect(() => {
    if (created && !isLoggedIn) leave("/portfolio")
  }, [created, isLoggedIn, leave])

  const handleReveal = useCallback(() => setIsRevealed(true), [])
  const handleLater = useCallback(() => completeOnboarding(false), [completeOnboarding])
  const handleVerified = useCallback(() => completeOnboarding(true), [completeOnboarding])

  if (!created) return <Navigate to="/" replace />
  if (!isLoggedIn) return null

  return (
    <OnboardLayout>
      <OnboardDialog
        className="w-180"
        title={isVerifying ? t("Verify recovery words") : t("Your recovery words")}
      >
        {isVerifying ? (
          <Verify
            mnemonic={created.mnemonic}
            onBack={() => setIsVerifying(false)}
            onComplete={handleVerified}
            onSkip={handleLater}
          />
        ) : (
          <div className="flex flex-col gap-12">
            <p>
              {t(
                "Your account is ready. These 24 words are the only way to get it back if you lose this computer. Write them down and keep them somewhere safe."
              )}
            </p>
            <Mnemonic mnemonic={created.mnemonic} onReveal={handleReveal} />
            <div className="flex flex-col gap-6">
              <Button
                primary
                fullWidth
                disabled={!isRevealed}
                onClick={() => setIsVerifying(true)}
                data-testid="onboarding-verify-button"
              >
                {t("Verify recovery words")}
              </Button>
              <button
                type="button"
                className="cursor-pointer self-center font-bold text-grey-300 text-sm hover:text-body"
                onClick={handleLater}
                data-testid="onboarding-backup-later-button"
              >
                {t("Back up later")}
              </button>
            </div>
          </div>
        )}
      </OnboardDialog>
    </OnboardLayout>
  )
}
