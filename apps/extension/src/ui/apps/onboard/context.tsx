import { log } from "@common/log"
import { appStore } from "@core/domains/app/store.app"
import { passwordStore } from "@core/domains/app/store.password"
import { generateMnemonic } from "@talismn/crypto"
import { api } from "@ui/api"
import { addSiltAccount, confirmBackup } from "@ui/silt/addAccount"
import { afterPasswordRoute } from "@ui/silt/importChoice"
import { useIsOnboarded } from "@ui/state/app"
import { provideContext } from "@ui/util/provideContext"
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

/** what the user chose on the Welcome page */
type Method = "new" | "import" | "watch"

type OnboardingWizardData = {
  method?: Method
  password?: string
  passwordConfirm?: string
}

const DEFAULT_DATA: OnboardingWizardData = {}

const useAppOnboardProvider = ({ isResettingWallet = false }: { isResettingWallet?: boolean }) => {
  // data used for account creation
  const [data, setData] = useState<OnboardingWizardData>(DEFAULT_DATA)
  const [stage, setStage] = useState<number>(0)
  const [passwordExists, setPasswordExists] = useState(false)
  const isOnboarded = useIsOnboarded()
  /** the first account, and its words until this page is left */
  const [created, setCreated] = useState<{ address: string; mnemonic: string }>()
  /** this page is adding the account or leaving: it decides where to go next */
  const isBusy = useRef(false)
  const navigate = useNavigate()
  const { t } = useTranslation()

  const updateData = useCallback((fields: Partial<OnboardingWizardData>) => {
    setData((prev) => ({ ...prev, ...fields }))
  }, [])

  const leave = useCallback((route: string) => {
    isBusy.current = true
    location.href = `dashboard.html#${route}`
  }, [])

  // a wallet that is already set up has nothing to do here, also if another tab just did it
  useEffect(() => {
    if (isOnboarded && !isBusy.current) leave("/portfolio")
  }, [isOnboarded, leave])

  const createPassword = useCallback(async (password: string, passwordConfirm: string) => {
    if (!password || !passwordConfirm) throw new Error("Password is not set")

    const result = await api.onboardCreatePassword(password, passwordConfirm)
    if (!result) throw new Error("Failed to set password")
    return result
  }, [])

  const reset = useCallback(() => {
    setData(DEFAULT_DATA)
  }, [])

  /** Once there is a password: the first account and its words, or the import screen. */
  const afterPassword = useCallback(async () => {
    if (data.method === "import") {
      isBusy.current = true
      await appStore.setOnboarded()
      // 4.4.3: straight to the import form, whose top is the choice (no Add account menu)
      leave(afterPasswordRoute("import"))
      return
    }
    // only watching an address: no account of their own yet, they can add one later (Lee, 4.4)
    if (data.method === "watch") {
      isBusy.current = true
      await appStore.setOnboarded()
      leave(afterPasswordRoute("watch"))
      return
    }
    // back from the words to the Welcome page: the account is there already
    if (created) navigate("/recovery-phrase", { replace: true })
    if (isBusy.current) return
    isBusy.current = true
    const mnemonic = generateMnemonic()
    try {
      const address = await addSiltAccount({
        name: t("My account"),
        mnemonic,
        curve: "silt-mldsa65",
        confirmed: false,
        first: true,
      })
      setCreated({ address, mnemonic })
      navigate("/recovery-phrase", { replace: true })
    } catch (err) {
      // the wallet is locked, or another tab was first: the wallet's own pages say which
      log.error("Failed to create the first account", err)
      await appStore.setOnboarded()
      leave("/portfolio")
    }
  }, [created, data.method, leave, navigate, t])

  /** From the recovery words to the wallet. `confirmed`: the user verified them. */
  const completeOnboarding = useCallback(
    async (confirmed: boolean) => {
      if (created && confirmed) await confirmBackup(created.address, true)
      leave("/portfolio?onboarded")
    },
    [created, leave]
  )

  // handle case where user has navigated back, and a password already exists in the store
  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    passwordStore.get("secret").then((pw) => {
      setPasswordExists(!!pw)
    })
  }, [stage])

  useEffect(() => {
    return () => {
      setData(DEFAULT_DATA)
    }
  }, [])

  return {
    afterPassword,
    completeOnboarding,
    created,
    leave,
    createPassword,
    passwordExists,
    reset,
    isResettingWallet,
    data,
    updateData,
    stage,
    setStage,
  }
}

const [AppOnboardProvider, useAppOnboardContext] = provideContext(useAppOnboardProvider)

const Provider = ({
  children,
  resetWallet = false,
}: {
  children?: ReactNode
  resetWallet?: boolean
}) => {
  return <AppOnboardProvider isResettingWallet={resetWallet}>{children}</AppOnboardProvider>
}

export const useOnboard = useAppOnboardContext

export default Provider
