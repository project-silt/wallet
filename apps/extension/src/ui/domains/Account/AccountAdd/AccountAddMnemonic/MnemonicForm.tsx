import { yupResolver } from "@hookform/resolvers/yup"
import { isAddressEqual } from "@talismn/crypto"
import { AlertCircleIcon } from "@talismn/icons"
import { isTruthy } from "@talismn/util"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { FormFieldContainer } from "@ui/components/FormFieldContainer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { FormFieldTextarea } from "@ui/components/FormFieldTextarea"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { notify, notifyUpdate } from "@ui/components/Notifications"
import { Spacer } from "@ui/components/Spacer"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { FullAddress } from "@ui/domains/Account/FullAddress"
import { PhraseAccountPreview } from "@ui/domains/Account/PhraseAccountPreview"
import { addSiltAccount } from "@ui/silt/addAccount"
import { defaultImportName } from "@ui/silt/importChoice"
import { markImported } from "@ui/silt/importedEmpty"
import { COUNT, NOT_A_SET, NOT_A_WORD, wordsState } from "@ui/silt/importWords"
import { usePhraseAccount } from "@ui/silt/usePhraseAccount"
import { useAccounts } from "@ui/state/accounts"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as yup from "yup"
import { BackToAddAccountButton } from "../BackToAddAccountButton"
import { ImportChoice } from "../ImportChoice"
import { KeyFileLink, SmallLink } from "../MiningAccountLink"
import type { AccountAddPageProps } from "../types"

const cleanupMnemonic = (input = "") =>
  input
    .trim()
    .toLowerCase()
    .split(/[\s\r\n]+/g) //split on whitespace or carriage return
    .filter(isTruthy) //remove empty strings
    .join(" ")

type FormData = {
  name: string
  mnemonic: string
}

/** `isMined`: the mining account (first Silt chain), which the same words hold too. */
export const AccountAddMnemonicForm = ({
  onSuccess,
  isMined = false,
}: AccountAddPageProps & { isMined?: boolean }) => {
  const { t } = useTranslation()

  const allAccounts = useAccounts()
  const accountAddresses = useMemo(() => allAccounts.map((a) => a.address), [allAccounts])
  // 4.4.3: the name starts filled in ("My account", "Mining account"), one field fewer to fill
  const [startName] = useState(() =>
    defaultImportName(
      isMined ? "mined" : "words",
      allAccounts.map((a) => a.name ?? "")
    )
  )

  const schema = useMemo(
    () =>
      yup
        .object({
          name: yup.string().trim().required(" "),
          mnemonic: yup
            .string()
            .trim()
            .required(" ")
            // checked below, word by word and then as a set, without an error while typing
            .transform(cleanupMnemonic),
        })
        .required(),
    []
  )

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isValid, isSubmitting },
  } = useForm<FormData>({
    mode: "onChange",
    resolver: yupResolver(schema),
    defaultValues: { name: startName, mnemonic: "" },
  })

  const { mnemonic } = watch()

  // the typing has settled: a pause of 1.5 s, or the field left (4.4.3)
  const [settled, setSettled] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: starts again on every change of the words
  useEffect(() => {
    setSettled(false)
    const timer = setTimeout(() => setSettled(true), 1500)
    return () => clearTimeout(timer)
  }, [mnemonic])
  const state = useMemo(() => wordsState(mnemonic ?? "", settled), [mnemonic, settled])
  const countText = t(COUNT, { count: state.count, of: state.of })
  // the whole set, checked as soon as 12 or 24 known words are there; said only once settled
  const cleaned = cleanupMnemonic(mnemonic)
  const [checked, setChecked] = useState<{ words: string; valid: boolean }>()
  const full = (state.count === 12 || state.count === 24) && !state.unknown
  useEffect(() => {
    if (!full) return
    let live = true
    api.validateMnemonic(cleaned).then(
      (valid) => live && setChecked({ words: cleaned, valid }),
      () => live && setChecked({ words: cleaned, valid: false })
    )
    return () => {
      live = false
    }
  }, [full, cleaned])
  const setValid = full && checked?.words === cleaned ? checked.valid : undefined
  const wordNote = state.unknown ? t(NOT_A_WORD, { word: state.unknown }) : undefined
  const setError = state.checkSet && setValid === false ? t(NOT_A_SET) : undefined

  const curve = isMined ? "silt-legacy-mldsa65" : "silt-mldsa65"
  const account = usePhraseAccount(cleanupMnemonic(mnemonic), curve)
  const targetAddress = account?.address
  const alreadyExists =
    !!targetAddress && accountAddresses.some((a) => isAddressEqual(a, targetAddress))

  const submit = useCallback(
    async ({ name, mnemonic }: FormData) => {
      if (!targetAddress) return
      const notificationId = notify(
        {
          type: "processing",
          title: t("Importing account"),
          subtitle: t("Please wait"),
        },
        { autoClose: false }
      )
      try {
        const address = await addSiltAccount({
          name,
          mnemonic,
          curve,
          confirmed: true,
        })
        // only for a hint on the portfolio: the account is in the wallet whether this works or not
        if (!isMined) await markImported(address).catch(() => {})

        onSuccess(address)
        notifyUpdate(notificationId, {
          type: "success",
          title: t("Account imported"),
          subtitle: name,
        })
      } catch (err) {
        notifyUpdate(notificationId, {
          type: "error",
          title: t("Error importing account"),
          subtitle: (err as Error)?.message ?? "",
        })
      }
    },
    [t, onSuccess, curve, isMined, targetAddress]
  )

  useEffect(() => {
    return () => {
      setValue("mnemonic", "")
    }
  }, [setValue])

  return (
    <div className="flex w-full flex-col gap-8">
      <HeaderBlock
        title={isMined ? t("Add your mining account") : t("Import recovery words")}
        text={
          isMined
            ? t(
                "Use the 24 recovery words of the account you mined or held SILT with on the first Silt chain."
              )
            : undefined
        }
      />

      <ImportChoice selected={isMined ? "mined" : "words"} />

      {isMined && <KeyFileLink />}

      {/* off, also on the words: a browser may save what a form holds to restore a tab (WA-5) */}
      <form onSubmit={handleSubmit(submit)} autoComplete="off">
        <div>
          <FormFieldContainer label={t("Account name")} error={errors.name?.message}>
            <FormFieldInputText
              {...register("name")}
              placeholder={t("Choose a name")}
              spellCheck={false}
              autoComplete="off"
              data-lpignore
              after={
                targetAddress ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="size-16">
                        <AccountIcon address={targetAddress} className="text-xl" />
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      <FullAddress address={targetAddress} />
                    </TooltipContent>
                  </Tooltip>
                ) : null
              }
            />
          </FormFieldContainer>
          <div className="mb-4 text-body-secondary">{t("Recovery words")}</div>
          <FormFieldTextarea
            {...register("mnemonic", { onBlur: () => setSettled(true) })}
            placeholder={t("Enter your 24 recovery words")}
            rows={5}
            data-lpignore
            autoComplete="off"
            spellCheck={false}
          />
          <div className="mt-2 flex w-full items-center justify-between gap-4 overflow-hidden text-xs">
            <div
              className="shrink-0 text-body-secondary"
              id="mnemonic-count"
              data-testid="mnemonic-count"
            >
              {countText}
            </div>
            <div
              className="grow text-right text-alert-warn [overflow-wrap:anywhere]"
              data-testid="mnemonic-error-message"
            >
              {setError ?? (alreadyExists && t("Account already exists"))}
            </div>
          </div>
          {wordNote && (
            <div className="mt-2 text-body-secondary text-xs" data-testid="mnemonic-word-note">
              {wordNote}
            </div>
          )}
          <Spacer small />
          {account && <PhraseAccountPreview account={account} kind={isMined ? "mined" : "words"} />}
          <div className="mt-4 flex w-full items-center gap-6 rounded bg-grey-850 p-8 text-body-secondary text-sm">
            <AlertCircleIcon className="shrink-0 text-lg" />
            <div className="grow">
              {t(
                "If you've used these words on any other chain (Bittensor, Polkadot, an exchange), create new ones for Silt instead."
              )}
            </div>
          </div>
          <Spacer small />
        </div>
        <div className="mt-1 flex w-full justify-between">
          <BackToAddAccountButton methodType="import" />
          <Button
            className="w-[15rem]"
            type="submit"
            primary
            disabled={!isValid || !targetAddress || alreadyExists || setValid !== true}
            title={setValid !== true ? countText : undefined}
            aria-describedby="mnemonic-count"
            processing={isSubmitting}
            data-testid="account-add-mnemonic-import-button"
          >
            {t("Import")}
          </Button>
        </div>
        {/* the words' way to the miners is the choice above (4.4.3) */}
        {isMined && (
          <div className="mt-8 text-center text-xs">
            <SmallLink to="/accounts/add/json">
              {t("Have a backup file instead? Open it")}
            </SmallLink>
          </div>
        )}
      </form>
    </div>
  )
}
