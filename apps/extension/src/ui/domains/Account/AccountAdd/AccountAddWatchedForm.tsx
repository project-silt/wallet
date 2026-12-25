import { yupResolver } from "@hookform/resolvers/yup"
import { ArrowRightIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { FormFieldContainer } from "@ui/components/FormFieldContainer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { notify, notifyUpdate } from "@ui/components/Notifications"
import { Toggle } from "@ui/components/Toggle"
import type { AccountAddPageProps } from "@ui/domains/Account/AccountAdd/types"
import { convertedText } from "@ui/silt/chain/recipients"
import { parseAddress } from "@ui/silt/parseAddress"
import { useAccounts } from "@ui/state/accounts"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as yup from "yup"

import { BackToAddAccountButton } from "./BackToAddAccountButton"

export const AccountAddWatchedForm = ({ onSuccess }: AccountAddPageProps) => {
  const { t } = useTranslation()
  const allAccounts = useAccounts()
  const accountNames = useMemo(() => allAccounts.map((a) => a.name), [allAccounts])

  const schema = useMemo(
    () =>
      yup
        .object({
          name: yup.string().required(" ").notOneOf(accountNames, t("Name already in use")),
          searchAddress: yup.string().trim().required(" "),
          address: yup.string().trim().required(" "),
          isPortfolio: yup.boolean().defined(),
        })
        .required(),

    [accountNames, t]
  )

  type FormData = yup.InferType<typeof schema>

  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    watch,
    setError,
    formState: { errors, isValid, isSubmitting },
  } = useForm<FormData>({
    mode: "onChange",
    resolver: yupResolver(schema),
  })

  const { searchAddress } = watch()

  // the wallet's own address check reads 5… and pasted silt_ addresses and says what is wrong
  const [converted, setConverted] = useState<string>()
  useEffect(() => {
    let cancelled = false
    setConverted(undefined)
    if (!searchAddress) {
      setValue("address", "")
      return
    }
    parseAddress(searchAddress).then(
      (r) => {
        if (cancelled) return
        setValue("address", r.account, { shouldValidate: true })
        setConverted(r.converted ? r.account : undefined)
      },
      (err) => {
        if (cancelled) return
        setValue("address", "")
        setError("address", { message: (err as Error).message })
      }
    )
    return () => {
      cancelled = true
    }
  }, [searchAddress, setValue, setError])

  const submit = useCallback(
    async ({ name, address, isPortfolio }: FormData) => {
      const notificationId = notify(
        {
          type: "processing",
          title: t("Adding account"),
          subtitle: t("Please wait"),
        },
        { autoClose: false }
      )

      try {
        const addr = await api.accountAddExternal({ type: "watch-only", name, address })
        await api.accountExternalSetIsPortfolio(addr, isPortfolio)
        onSuccess(addr)

        notifyUpdate(notificationId, {
          type: "success",
          title: t("Account added"),
          subtitle: name,
        })
      } catch (err) {
        notifyUpdate(notificationId, {
          type: "error",
          title: t("Error creating account"),
          subtitle: (err as Error)?.message,
        })
      }
    },
    [onSuccess, t]
  )

  const hasSetFocus = useRef(false)
  useEffect(() => {
    if (!hasSetFocus.current) {
      setFocus("name")
      hasSetFocus.current = true
    }
  }, [setFocus])

  return (
    <form onSubmit={handleSubmit(submit)}>
      <div className="flex flex-col gap-16">
        <div className="transition-opacity">
          <div>
            <FormFieldContainer label={t("Account name")} error={errors.name?.message}>
              <FormFieldInputText
                {...register("name")}
                placeholder={t("Choose a name")}
                spellCheck={false}
                autoComplete="off"
                data-lpignore
              />
            </FormFieldContainer>
            <FormFieldContainer label={t("Address")} error={errors.address?.message}>
              <FormFieldInputText
                {...register("searchAddress")}
                placeholder={t("Enter a Silt address")}
                spellCheck={false}
                autoComplete="off"
                data-lpignore
              />
            </FormFieldContainer>
            {converted && (
              <div
                data-testid="address-converted"
                className="break-all pb-8 text-body-secondary text-sm"
              >
                {convertedText(converted)}
              </div>
            )}
            <div className="mt-4 flex h-[58px] w-full items-center rounded bg-grey-850 px-12">
              <div className="grow space-y-4">
                <div className="text-body leading-none">{t("Include in my portfolio")}</div>
                <div className="text-body-secondary text-sm leading-none">
                  {t("Count its balances in your total")}
                </div>
              </div>
              <Toggle {...register("isPortfolio")} />
            </div>
          </div>
        </div>

        <div className="flex w-full items-center justify-between">
          <BackToAddAccountButton methodType="watched" />
          <Button
            icon={ArrowRightIcon}
            type="submit"
            primary
            disabled={!isValid}
            processing={isSubmitting}
            data-testid="account-add-watched-button"
          >
            {t("Add")}
          </Button>
        </div>
      </div>
    </form>
  )
}
