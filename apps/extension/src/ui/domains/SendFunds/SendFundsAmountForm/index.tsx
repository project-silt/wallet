import {
  type SendFundsWizardPage,
  useSendFundsWizard,
} from "@ui/apps/popup/pages/SendFunds/context"
import { Button } from "@ui/components/Button"
import { type FormEvent, useCallback } from "react"
import { useTranslation } from "react-i18next"

import { useGenesisHashFromTokenId } from "../useGenesisHashFromTokenId"
import { useSendFunds } from "../useSendFunds"
import { AddContact } from "./AddContact"
import { AddressPillButton } from "./AddressPillButton"
import { AmountEdit } from "./AmountEdit"
import { AvailableBalanceRow } from "./AvailableBalanceRow"
import { Container } from "./Container"
import { FeesSummary } from "./FeesSummary"
import { SendFrom } from "./SendFrom"

const ReviewButton = () => {
  const { t } = useTranslation()
  const { gotoReview } = useSendFundsWizard()
  const { isValid } = useSendFunds()

  return (
    <Button
      type="submit"
      primary
      className="mt-8 w-full"
      disabled={!isValid}
      data-testid="component-review-button"
      onClick={() => gotoReview(false)}
    >
      {t("Review")}
    </Button>
  )
}

export const SendFundsAmountForm = () => {
  const { t } = useTranslation()
  const { from, to, goto, tokenId } = useSendFundsWizard()
  const genesisHash = useGenesisHashFromTokenId(tokenId)

  const handleGotoClick = useCallback(
    (page: SendFundsWizardPage) => () => {
      goto(page)
    },
    [goto]
  )

  // we use a form for enter keypress to trigger submit button, but we don't want form to be actually submitted
  const handleSubmit = useCallback((e: FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  return (
    <form
      onSubmit={handleSubmit}
      className="flex h-full w-full flex-col overflow-hidden px-12 pb-8"
    >
      <Container className="flex h-22.5 w-full flex-col justify-center gap-5 px-8">
        <div className="flex w-full items-center justify-between gap-4">
          <div>{t("From")}</div>
          <div>
            <AddressPillButton
              className="max-w-65!"
              address={from}
              genesisHash={genesisHash}
              onClick={handleGotoClick("from")}
            />
          </div>
        </div>
        <div className="flex w-full items-center justify-between gap-2">
          <div>{t("To")}</div>
          <div className="flex items-center gap-4">
            <AddressPillButton
              className="max-w-65!"
              address={to}
              genesisHash={genesisHash}
              onClick={handleGotoClick("to")}
            />
            <AddContact tokenGenesisHash={genesisHash ?? undefined} />
          </div>
        </div>
      </Container>
      <AmountEdit onTokenClick={handleGotoClick("token")} />
      <div className="w-full space-y-4 text-xs leading-[140%]">
        <SendFrom />
        <AvailableBalanceRow />
        <FeesSummary />
      </div>
      <ReviewButton />
    </form>
  )
}
