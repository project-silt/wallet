import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { Checkbox } from "@ui/components/Checkbox"
import { notify } from "@ui/components/Notifications"
import { Mnemonic } from "@ui/domains/Mnemonic/Mnemonic"
import { useMnemonicUnlock } from "@ui/domains/Mnemonic/MnemonicUnlock"
import { useMnemonic } from "@ui/state/mnemonics"
import { type ChangeEventHandler, type FC, useCallback, useState } from "react"
import { useTranslation } from "react-i18next"

import { useMnemonicBackupModal } from "../context"
import type { ShowMnemonicProps } from "./types"

export const ViewMnemonic: FC<ShowMnemonicProps> = ({ handleComplete }) => {
  const { t } = useTranslation()
  const { mnemonic, mnemonicId } = useMnemonicUnlock()
  const mnemonicInfo = useMnemonic(mnemonicId)
  const { close } = useMnemonicBackupModal()
  // the words have been on screen (or were backed up before): the checkbox and Verify work
  const [canConfirm, setCanConfirm] = useState(() => !!mnemonicInfo?.confirmed)
  // what the user just chose, shown at once; the store's value takes over once it has caught up
  const [chosen, setChosen] = useState<boolean>()
  const confirmed = chosen ?? !!mnemonicInfo?.confirmed
  if (chosen !== undefined && mnemonicInfo && mnemonicInfo.confirmed === chosen)
    setChosen(undefined)

  const handleConfirmToggle: ChangeEventHandler<HTMLInputElement> = useCallback(
    async (e) => {
      const checked = e.target.checked
      // the id comes from the unlocked words, so it is there even before the list has loaded
      const id = mnemonicInfo?.id ?? mnemonicId
      setChosen(checked)
      try {
        if (!id) throw new Error(t("These recovery words weren't found"))
        await api.mnemonicConfirm(id, checked)
      } catch (err) {
        setChosen(undefined)
        notify({
          type: "error",
          title: t("Failed to change status"),
          subtitle: (err as Error)?.message ?? "",
        })
      }
    },
    [mnemonicInfo?.id, mnemonicId, t]
  )

  const handleMnemonicReveal = useCallback(() => {
    setCanConfirm(true)
  }, [])

  return (
    <div className="flex w-full flex-col gap-6">
      <span className="text-body-secondary text-sm">
        {t("Only show your recovery words where nobody else can see them")}
      </span>
      <div className="flex flex-col gap-16">
        <Mnemonic onReveal={handleMnemonicReveal} mnemonic={mnemonic ?? ""} />
        <div className="flex flex-col gap-8">
          <Checkbox
            disabled={!canConfirm}
            onChange={handleConfirmToggle}
            checked={confirmed}
            data-testid="backup-confirm-checkbox"
            className="gap-8! text-body-secondary hover:text-body"
          >
            {t("I have backed up my recovery words, don't remind me again")}
          </Checkbox>
          {/* once the words have been shown; passing it marks them backed up */}
          <Button primary onClick={handleComplete} disabled={!canConfirm}>
            {t("Verify recovery words")}
          </Button>
        </div>
      </div>
      <button
        className="flex cursor-pointer gap-5 self-center font-bold text-grey-300 hover:text-body"
        onClick={close}
        type="button"
      >
        {t("Back up later")}
      </button>
    </div>
  )
}
