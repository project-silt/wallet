import { yupResolver } from "@hookform/resolvers/yup"
import { CopyIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { FormFieldContainer } from "@ui/components/FormFieldContainer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { IconButton } from "@ui/components/IconButton"
import { Modal } from "@ui/components/Modal"
import { ModalDialog } from "@ui/components/ModalDialog"
import { notify } from "@ui/components/Notifications"
import { useShownAddress } from "@ui/state/siltAddresses"
import { shortenAddress } from "@ui/util/shortenAddress"
import { type FC, useCallback } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as yup from "yup"
import type { ExistingContactModalProps } from "./types"

type FormValues = {
  name: string
}

const schema = yup.object({
  name: yup.string().required(" "),
})

export const ContactEditModal = ({ contact, isOpen, close }: ExistingContactModalProps) => {
  const { t } = useTranslation()

  const {
    register,
    handleSubmit,
    formState: { isValid, errors },
    setError,
  } = useForm<FormValues>({
    resolver: yupResolver(schema),
    mode: "all",
    reValidateMode: "onChange",
    defaultValues: {
      name: contact.name,
    },
  })

  const submit = useCallback(
    async (formData: FormValues) => {
      if (!contact) return
      try {
        const { name } = formData
        await api.accountRename(contact.address, name)
        close()
      } catch (error) {
        setError("name", error as Error)
      }
    },
    [close, contact, setError]
  )

  const address = contact.address
  const shown = useShownAddress(address)

  return (
    <Modal isOpen={isOpen} onDismiss={close}>
      <div id="edit-contact-modal" className="h-150 w-100 overflow-hidden">
        <ModalDialog title={t("Edit contact")} className="size-full overflow-hidden">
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
              <FormFieldContainer label={t("Address")}>
                <FormFieldInputText
                  type="text"
                  value={shown ?? ""}
                  readOnly
                  after={<CopyAddressIconButton address={shown ?? ""} className="text-[1.25rem]" />}
                />
              </FormFieldContainer>
            </div>
            <div className="flex items-stretch gap-4 pt-4">
              <Button fullWidth onClick={close}>
                {t("Cancel")}
              </Button>
              <Button type="submit" fullWidth primary disabled={!isValid}>
                {t("Save")}
              </Button>
            </div>
          </form>
        </ModalDialog>
      </div>
    </Modal>
  )
}

const CopyAddressIconButton: FC<{ address: string; className?: string }> = ({
  address,
  className,
}) => {
  const { t } = useTranslation()
  const handleClick = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(address)
      notify({
        type: "success",
        title: t(`Address copied`),
        subtitle: shortenAddress(address, 6, 6),
      })
    } catch (err) {
      notify({
        type: "error",
        title: t("Error"),
        subtitle: (err as Error).message ?? "Failed to copy address",
      })
    }
  }, [address, t])

  return (
    <IconButton className={className} onClick={handleClick} disabled={!address}>
      <CopyIcon />
    </IconButton>
  )
}
