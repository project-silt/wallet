import type { ChangePasswordStatusUpdateType } from "@core/domains/app/types"
import { ChangePasswordStatusUpdateStatus } from "@core/domains/app/types"
import { yupResolver } from "@hookform/resolvers/yup"
import { InfoIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { Button } from "@ui/components/Button"
import { CapsLockWarningMessage } from "@ui/components/CapsLockWarningMessage"
import { FormFieldContainer } from "@ui/components/FormFieldContainer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { notify } from "@ui/components/Notifications"
import { useMnemonicsAllBackedUp } from "@ui/hooks/useMnemonicsAllBackedUp"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"
import * as yup from "yup"

import { ChangePasswordModal } from "./ChangePasswordModal"

type FormData = {
  currentPw: string
  newPw: string
  newPwConfirm: string
}

const Content = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const allBackedUp = useMnemonicsAllBackedUp()
  const [progress, setProgress] = useState<ChangePasswordStatusUpdateType>()

  const schema = useMemo(
    () =>
      yup
        .object({
          currentPw: yup.string().required(" "),
          newPw: yup
            .string()
            .required(" ")
            .min(8, t("Password must be at least 8 characters long")),
          newPwConfirm: yup.string().required(" "),
        })
        .test((value, ctx) => {
          const { newPw, newPwConfirm } = value
          if (newPw && newPwConfirm && newPw !== newPwConfirm) {
            return ctx.createError({
              path: "newPwConfirm",
              message: t("Passwords must match"),
            })
          }
          return true
        })
        .required(),
    [t]
  )

  const {
    register,
    handleSubmit,
    formState: { errors, isValid, isSubmitting },
    setError,
    setValue,
    clearErrors,
    watch,
  } = useForm<FormData>({
    mode: "onChange",
    resolver: yupResolver(schema),
  })

  useEffect(() => {
    const subscription = watch(({ newPw, newPwConfirm }) => {
      if (newPw && newPwConfirm && newPw !== newPwConfirm) {
        setError("newPwConfirm", { message: t("Passwords must match!") })
      } else {
        clearErrors("newPwConfirm")
      }
    })

    return () => subscription.unsubscribe()
  }, [watch, setError, clearErrors, t])

  useEffect(() => {
    if (progress === ChangePasswordStatusUpdateStatus.DONE) {
      notify({
        type: "success",
        title: t("Password changed"),
      })
      navigate("/portfolio")
    }
  }, [progress, navigate, t])

  const isRunning = useRef(false)
  const subscribeChangePassword = useCallback(
    async ({ currentPw, newPw, newPwConfirm }: FormData) => {
      // a second click can come before the button is drawn as disabled
      if (isRunning.current) return
      isRunning.current = true
      // sets up a custom promise, resolving when the password change is done or there is an error
      await new Promise<void>((resolve, reject) => {
        const unsub = api.changePasswordSubscribe(
          currentPw,
          newPw,
          newPwConfirm,
          ({ status, message }) => {
            setProgress(status)
            if (status === ChangePasswordStatusUpdateStatus.ERROR) {
              unsub()
              reject(new Error(message))
            }
            if (status === ChangePasswordStatusUpdateStatus.DONE) {
              unsub()
              resolve()
            }
          }
        )
      }).catch((err) => {
        switch (err.message) {
          case "Incorrect password":
            setError("currentPw", { message: err.message })
            break
          case "New password and new password confirmation must match":
            setError("newPwConfirm", { message: err.message })
            break
          default:
            notify({
              type: "error",
              title: t("Error changing password"),
              subtitle: err.message,
            })
        }
      })
      isRunning.current = false
    },
    [setError, t]
  )

  const handleBackupClick = useCallback(() => {
    navigate("/settings/mnemonics")
  }, [navigate])

  useEffect(() => {
    return () => {
      setValue("currentPw", "")
      setValue("newPw", "")
      setValue("newPwConfirm", "")
    }
  }, [setValue])

  return (
    <>
      <HeaderBlock title={t("Change your password")} />
      <p className="my-10 text-body-secondary">
        {t(
          "Your password is used to unlock your wallet and is stored securely on your device. We recommend 12 characters, with uppercase and lowercase letters, symbols, and numbers."
        )}
      </p>
      {!allBackedUp && (
        <div className="mnemonic-warning flex items-center gap-8 rounded-sm border border-grey-700 p-8">
          <InfoIcon className="shrink-0 text-lg text-primary" />
          <div className="grow">
            {t("Confirm that your recovery words are backed up before you change your password.")}
          </div>
          <Button small className="shrink-0" onClick={handleBackupClick}>
            {t("Back up")}
          </Button>
        </div>
      )}

      <form className="mt-8" onSubmit={handleSubmit(subscribeChangePassword)}>
        <FormFieldContainer error={errors.currentPw?.message} label={t("Old password")}>
          <FormFieldInputText
            {...register("currentPw")}
            spellCheck={false}
            autoComplete="off"
            autoFocus
            data-lpignore
            type="password"
            tabIndex={0}
            disabled={!allBackedUp}
          />
        </FormFieldContainer>
        <FormFieldContainer error={errors.newPw?.message} label={t("New password")}>
          <FormFieldInputText
            {...register("newPw")}
            spellCheck={false}
            autoComplete="new-password"
            data-lpignore
            type="password"
            tabIndex={0}
            disabled={!allBackedUp}
          />
        </FormFieldContainer>
        <FormFieldContainer error={errors.newPwConfirm?.message} label={t("Repeat new password")}>
          <FormFieldInputText
            {...register("newPwConfirm")}
            spellCheck={false}
            autoComplete="off"
            data-lpignore
            type="password"
            tabIndex={0}
            disabled={!allBackedUp}
          />
        </FormFieldContainer>
        <div className="mt-8 flex items-center justify-between">
          <div>
            <CapsLockWarningMessage />
          </div>
          <Button
            className="w-[15rem]"
            type="submit"
            primary
            disabled={!isValid || !allBackedUp}
            processing={isSubmitting}
          >
            {t("Change password")}
          </Button>
        </div>
      </form>
      <ChangePasswordModal isOpen={isSubmitting} progressStage={progress} />
    </>
  )
}

export const ChangePasswordPage = () => (
  <DashboardLayout sidebar="settings">
    <Content />
  </DashboardLayout>
)
