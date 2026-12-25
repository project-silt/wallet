import { AlertCircleIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { Checkbox } from "@ui/components/Checkbox"
import { Drawer } from "@ui/components/Drawer"
import { ADDRESS_TEXT, isPublicTestKey } from "@ui/silt/chain/recipients"
import { type FC, useState } from "react"

import { AddressGroups } from "./SiltReviewDetails"

type UnknownRecipientDrawerProps = {
  addresses: string[]
  isOpen: boolean
  containerId?: string
  onBack: () => void
  onContinue: () => void
}

/**
 * The stop before paying an address Silt has never seen (ADDRESS-RULE-DEC17.md). Go back is
 * the default, for Enter too; Continue needs the tick box, which starts unticked for every new
 * address (the drawer's content is keyed by its addresses).
 */
const Content: FC<Pick<UnknownRecipientDrawerProps, "addresses" | "onBack" | "onContinue">> = ({
  addresses,
  onBack,
  onContinue,
}) => {
  const [isChecked, setIsChecked] = useState(false)
  return (
    <form
      className="flex w-full flex-col gap-8 rounded-t-xl bg-grey-800 p-12 text-left"
      data-testid="unknown-recipient"
      onSubmit={(e) => {
        e.preventDefault()
        onBack()
      }}
    >
      <AlertCircleIcon className="self-center text-3xl text-alert-warn" />
      <div className="text-center font-bold text-body">{ADDRESS_TEXT.stopTitle}</div>
      {addresses.map((address) => (
        <div key={address} className="text-body text-xs leading-paragraph">
          <AddressGroups address={address} />
          {/* a well-known test key: the strongest words (BH-27) */}
          {isPublicTestKey(address) && (
            <div className="pt-2 text-alert-error text-sm" data-testid="test-key-warning">
              <div className="font-bold">{ADDRESS_TEXT.testKeyMark}</div>
              <div>{ADDRESS_TEXT.testKeyBody}</div>
            </div>
          )}
        </div>
      ))}
      <p className="text-body-secondary text-sm leading-paragraph">{ADDRESS_TEXT.stopBody}</p>
      <Checkbox
        checked={isChecked}
        onChange={(e) => setIsChecked(e.target.checked)}
        className="text-body text-sm"
      >
        {ADDRESS_TEXT.stopTick}
      </Checkbox>
      <div className="grid grid-cols-2 gap-8">
        {/* Go back is the form's submit button, so Enter goes back. */}
        <Button type="submit" primary autoFocus>
          {ADDRESS_TEXT.goBack}
        </Button>
        <Button disabled={!isChecked} onClick={onContinue}>
          {ADDRESS_TEXT.continue}
        </Button>
      </div>
    </form>
  )
}

export const UnknownRecipientDrawer: FC<UnknownRecipientDrawerProps> = ({
  addresses,
  isOpen,
  containerId,
  onBack,
  onContinue,
}) => (
  <Drawer anchor="bottom" isOpen={isOpen} containerId={containerId} onDismiss={onBack}>
    <Content key={addresses.join()} addresses={addresses} onBack={onBack} onContinue={onContinue} />
  </Drawer>
)
