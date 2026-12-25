import { yupResolver } from "@hookform/resolvers/yup"
import { Button } from "@ui/components/Button"
import { CapsLockWarningMessage } from "@ui/components/CapsLockWarningMessage"
import { FormFieldContainer } from "@ui/components/FormFieldContainer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { PasswordStrength } from "@ui/components/PasswordStrength"
import { useCallback, useEffect } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { Navigate } from "react-router-dom"
import * as yup from "yup"

import { OnboardDialog } from "../components/OnboardDialog"
import { useOnboard } from "../context"
import { OnboardLayout } from "../OnboardLayout"

type FormData = {
  password: string
  passwordConfirm: string
}

const schema = yup
  .object({
    password: yup.string().required(" ").min(8, "Password must be at least 8 characters long"), // matches the medium strengh requirement
    passwordConfirm: yup.string().required(" "),
  })
  .test((value, ctx) => {
    const { password, passwordConfirm } = value
    if (password && passwordConfirm && password !== passwordConfirm) {
      return ctx.createError({
        path: "passwordConfirm",
        message: "Passwords must match",
      })
    }
    return true
  })

  .required()

export const PasswordPage = () => {
  const { t } = useTranslation()

  const { data, createPassword, passwordExists, afterPassword } = useOnboard()

  const {
    register,
    handleSubmit,
    watch,
    trigger,
    setValue,
    setError,
    formState: { errors, isValid, isSubmitting },
  } = useForm<FormData>({
    mode: "all",
    reValidateMode: "onChange",
    defaultValues: data,
    resolver: yupResolver(schema),
  })
  const password = watch("password")

  // revalidate to get rid of "must match" error message after editing first field
  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    trigger()
  }, [trigger, password])

  useEffect(() => {
    return () => {
      setValue("password", "")
      setValue("passwordConfirm", "")
    }
  }, [setValue])

  const submit = useCallback(
    async (fields: FormData) => {
      const { password, passwordConfirm } = fields
      if (!password || !passwordConfirm) return

      try {
        await createPassword(password, passwordConfirm)
      } catch (e) {
        setError("password", { message: (e as Error).message })
        return
      }
      await afterPassword()
    },
    [setError, createPassword, afterPassword]
  )

  // opened or reloaded here: the choice is made on the Welcome page
  if (!data.method) return <Navigate to="/" replace />

  return (
    <OnboardLayout withBack>
      {passwordExists && (
        <OnboardDialog title={t("You've already set your password")}>
          <div className="flex flex-col gap-8 text-body-secondary">
            <p>
              {t(
                "You can change your password in the settings at any time after you've onboarded."
              )}
            </p>
            <p>
              {t(
                "If you can't remember the password you set, you should re-install Silt Wallet now, and restart this onboarding process."
              )}
            </p>
            <Button fullWidth primary className="mt-16" type="button" onClick={afterPassword}>
              {t("Continue")}
            </Button>
          </div>
        </OnboardDialog>
      )}
      {!passwordExists && (
        <OnboardDialog title={t("First, let's set a password")}>
          <p>
            {t(
              "Your password is used to unlock your wallet and is stored securely on your device. We recommend 12 characters, with uppercase and lowercase letters, symbols and numbers."
            )}
          </p>
          <form onSubmit={handleSubmit(submit)} autoComplete="off">
            <div className="flex flex-col pb-8">
              <FormFieldContainer
                className="mt-12"
                label={<label htmlFor="new-password">{t("Password")}</label>}
                noErrorRow
              >
                <FormFieldInputText
                  {...register("password")}
                  type="password"
                  id="new-password"
                  autoComplete="new-password"
                  spellCheck={false}
                  data-lpignore
                  autoFocus
                />
              </FormFieldContainer>
              <div className="mt-4 mb-10 flex min-h-[1.4em] items-center justify-between gap-8 text-sm">
                <div className="text-body-secondary">
                  {errors.password?.message?.trim() ? (
                    <span className="text-alert-warn">{errors.password.message}</span>
                  ) : password ? (
                    <>
                      {t("Password strength")}: <PasswordStrength password={password} />
                    </>
                  ) : (
                    t("At least 8 characters")
                  )}
                </div>
                <CapsLockWarningMessage />
              </div>
              <FormFieldContainer
                label={<label htmlFor="repeat-password">{t("Repeat password")}</label>}
                noErrorRow
              >
                <FormFieldInputText
                  {...register("passwordConfirm")}
                  type="password"
                  autoComplete="off"
                  id="repeat-password"
                  spellCheck={false}
                  data-lpignore
                />
              </FormFieldContainer>
              <div className="mt-4 min-h-[1.4em] text-alert-warn text-sm">
                {errors.passwordConfirm?.message?.trim()}
              </div>
            </div>
            <Button
              fullWidth
              primary
              type="submit"
              disabled={!isValid}
              processing={isSubmitting}
              data-testid="onboarding-password-confirm-button"
            >
              {t("Continue")}
            </Button>
          </form>
        </OnboardDialog>
      )}
    </OnboardLayout>
  )
}
