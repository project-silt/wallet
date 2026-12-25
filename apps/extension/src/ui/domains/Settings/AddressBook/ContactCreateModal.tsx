import { yupResolver } from "@hookform/resolvers/yup"
import { isAddressEqual } from "@talismn/crypto"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { FormFieldContainer } from "@ui/components/FormFieldContainer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { Modal } from "@ui/components/Modal"
import { ModalDialog } from "@ui/components/ModalDialog"
import { notify } from "@ui/components/Notifications"
import { convertedText } from "@ui/silt/chain/recipients"
import { parseAddress } from "@ui/silt/parseAddress"
import { useAccounts } from "@ui/state/accounts"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as yup from "yup"

import type { ContactModalProps } from "./types"

type FormValues = {
  name: string
  searchAddress: string
  address: string
}

export const ContactCreateModal = ({ isOpen, close }: ContactModalProps) => {
  const { t } = useTranslation()
  const accounts = useAccounts("all")

  const schema = useMemo(
    () =>
      yup.object({
        name: yup.string().required(" "),
        searchAddress: yup.string().required(" "),
        address: yup
          .string()
          .required(" ")
          .transform((value) => value.trim())
          .test("is-valid", t("Address is not valid"), (value, ctx) => {
            if (!value) return false
            const existing = accounts.find((c) => isAddressEqual(c.address, value))
            if (existing)
              return existing.type === "contact"
                ? ctx.createError({ message: t("Contact already exists") })
                : ctx.createError({ message: t("That address is already part of your wallet") })

            return true
          }),
      }),
    [accounts, t]
  )

  const {
    register,
    handleSubmit,
    formState: { isValid, errors, isSubmitting },
    setError,
    setValue,
    reset,
    watch,
  } = useForm<FormValues>({
    resolver: yupResolver(schema),
    mode: "all",
    reValidateMode: "onChange",
  })

  useEffect(() => {
    if (isOpen) reset()
  }, [isOpen, reset])

  const { searchAddress } = watch()

  // the wallet's own address check reads 5… and pasted silt_ addresses and says what is wrong
  const [converted, setConverted] = useState<string>()
  useEffect(() => {
    let cancelled = false
    setConverted(undefined)
    const set = (address: string) =>
      setValue("address", address, { shouldValidate: true, shouldTouch: true, shouldDirty: true })
    if (!searchAddress) {
      setValue("address", "")
      return
    }
    parseAddress(searchAddress).then(
      ({ account, converted }) => {
        if (cancelled) return
        set(account)
        setConverted(converted ? account : undefined)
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
    async (formData: FormValues) => {
      try {
        const { name, address } = formData
        await api.accountAddExternal({ type: "contact", name, address })
        notify({
          type: "success",
          title: t("New contact added"),
          subtitle: t("'{{name}}' is now in your address book", { name: formData.name }),
        })
        close()
      } catch (error) {
        setError("address", { message: (error as Error).message }, { shouldFocus: true })
      }
    },
    [close, setError, t]
  )

  return (
    <Modal isOpen={isOpen} onDismiss={close}>
      <div id="create-contact-modal" className="h-150 w-100 overflow-hidden">
        <ModalDialog title={t("Add new contact")} className="size-full overflow-hidden">
          <form onSubmit={handleSubmit(submit)} className="flex size-full flex-col overflow-hidden">
            <div className="grow">
              <FormFieldContainer error={errors.name?.message} label={t("Name")}>
                <FormFieldInputText
                  type="text"
                  {...register("name")}
                  placeholder={t("Contact name")}
                  autoComplete="off"
                  spellCheck="false"
                />
              </FormFieldContainer>
              <FormFieldContainer error={errors.address?.message} label={t("Address")}>
                <FormFieldInputText
                  type="text"
                  {...register("searchAddress")}
                  placeholder={t("Address")}
                  autoComplete="off"
                  spellCheck="false"
                  /* Fixes implicit min-width of approx. 180px */
                  size={1}
                />
              </FormFieldContainer>
              {converted && (
                <div
                  data-testid="address-converted"
                  className="break-all text-body-secondary text-sm"
                >
                  {convertedText(converted)}
                </div>
              )}
            </div>
            <div className="flex items-stretch gap-4 pt-4">
              <Button fullWidth onClick={close}>
                {t("Cancel")}
              </Button>
              <Button type="submit" fullWidth primary processing={isSubmitting} disabled={!isValid}>
                {t("Save")}
              </Button>
            </div>
          </form>
        </ModalDialog>
      </div>
    </Modal>
  )
}
