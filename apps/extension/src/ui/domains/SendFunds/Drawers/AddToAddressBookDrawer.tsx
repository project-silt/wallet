import { yupResolver } from "@hookform/resolvers/yup"
import type { HexString } from "@talismn/util"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { Drawer } from "@ui/components/Drawer"
import { FormFieldContainer } from "@ui/components/FormFieldContainer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { Address } from "@ui/domains/Account/Address"
import { type FC, type FormEventHandler, useCallback, useEffect } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as yup from "yup"

import { AccountIcon } from "../../Account/AccountIcon"

type FormValues = {
  name: string
}

const schema = yup.object({
  name: yup.string().trim().required(" "),
})

const AddToAddressBookDrawerForm: FC<{
  address: string
  tokenGenesisHash?: HexString
  onClose?: () => void
}> = ({ address, tokenGenesisHash, onClose }) => {
  const { t } = useTranslation()
  const {
    register,
    handleSubmit,
    formState: { isValid, errors, isSubmitting },
    setError,
    reset,
    setFocus,
  } = useForm<FormValues>({
    resolver: yupResolver(schema),
    mode: "all",
    reValidateMode: "onChange",
  })

  const submit = useCallback(
    async ({ name }: FormValues) => {
      try {
        await api.accountAddExternal({ type: "contact", name, address })
        onClose?.()
      } catch (err) {
        setError("name", err as Error)
      }
    },
    [address, onClose, setError]
  )

  // don't bubble up submit event, in case we're in another form (send funds)
  const submitWithoutBubbleUp: FormEventHandler<HTMLFormElement> = useCallback(
    (e) => {
      e.preventDefault()
      handleSubmit(submit)(e)
      e.stopPropagation()
    },
    [handleSubmit, submit]
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    const timeout = setTimeout(() => {
      setFocus("name")
    }, 250)
    return () => clearTimeout(timeout)
  }, [setFocus, reset])

  return (
    <form
      className="flex h-67 flex-col justify-end rounded-t-xl bg-grey-800 p-12"
      onSubmit={submitWithoutBubbleUp}
    >
      <header className="flex flex-col items-center justify-center gap-6">
        <AccountIcon className="text-xl" address={address} genesisHash={tokenGenesisHash} />
        <span className="font-bold">
          <Address className="address" address={address} endCharCount={6} startCharCount={6} />
        </span>
      </header>
      <section className="my-4 mt-10">
        <FormFieldContainer error={errors.name?.message}>
          <FormFieldInputText
            {...register("name")}
            placeholder={t("Contact name")}
            autoComplete="off"
          />
        </FormFieldContainer>
      </section>
      <footer className="grid grid-cols-2 gap-8">
        <Button fullWidth onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button
          className="disabled:bg-grey-750"
          type="submit"
          fullWidth
          primary
          processing={isSubmitting}
          disabled={!isValid}
        >
          {t("Save")}
        </Button>
      </footer>
    </form>
  )
}

export const AddToAddressBookDrawer: FC<{
  isOpen: boolean
  close: () => void
  address: string
  tokenGenesisHash?: HexString
  containerId?: string
  asChild?: boolean
}> = ({ address, tokenGenesisHash, containerId, isOpen, close }) => {
  return (
    <Drawer isOpen={isOpen} anchor="bottom" onDismiss={close} containerId={containerId}>
      <AddToAddressBookDrawerForm
        address={address}
        tokenGenesisHash={tokenGenesisHash}
        onClose={close}
      />
    </Drawer>
  )
}
