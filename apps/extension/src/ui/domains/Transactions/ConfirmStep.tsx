// SPDX-License-Identifier: GPL-3.0-or-later
// The second "Confirm" step (4.5.0, Lee Dec 20): after the review, every transaction (sends,
// stakes, swaps, a site's requests) asks once more before it is signed. Settings can turn this
// step off; the review and every check before it always stay. The setting is the wallet's own:
// no site can read or change it.
import { CheckCircleIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { Drawer } from "@ui/components/Drawer"
import { useSettingValue } from "@ui/state/settings"
import { type FC, type ReactNode, useCallback, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

/**
 * Above every dialog (z-20) and the popup's own drawers (up to z-40): the step is asked from
 * inside a dialog, such as a subnet Buy or ORCA staking, and was hidden behind it (BH-8).
 */
export const CONFIRM_STEP_LAYER = "z-50"

/** On unless the person turned it off: a missing setting means on. */
export const confirmStepOn = (setting: unknown): boolean => setting !== false

export const CONFIRM_TEXT = {
  title: "Confirm",
  body: "You reviewed this. Once it is signed it can't be undone.",
  confirm: "Confirm",
  back: "Back",
}

const Content: FC<{ what: string; onBack: () => void; onConfirm: () => void }> = ({
  what,
  onBack,
  onConfirm,
}) => {
  const { t } = useTranslation()
  return (
    <form
      className="flex w-full flex-col gap-8 rounded-t-xl bg-grey-800 p-12 text-left"
      data-testid="confirm-step"
      onSubmit={(e) => {
        e.preventDefault()
        onBack()
      }}
    >
      <CheckCircleIcon className="self-center text-3xl text-primary" />
      <div className="text-center font-bold text-body">{t(CONFIRM_TEXT.title)}</div>
      <div className="wrap-anywhere text-center text-body text-sm" data-testid="confirm-step-what">
        {what}
      </div>
      <p className="text-center text-body-secondary text-sm leading-paragraph">
        {t(CONFIRM_TEXT.body)}
      </p>
      <div className="grid grid-cols-2 gap-8">
        {/* Back is the form's submit button, so Enter goes back. */}
        <Button type="submit" autoFocus>
          {t(CONFIRM_TEXT.back)}
        </Button>
        <Button type="button" primary onClick={onConfirm} data-testid="confirm-step-confirm">
          {t(CONFIRM_TEXT.confirm)}
        </Button>
      </div>
    </form>
  )
}

/**
 * `ask(what)` resolves true once the person confirms, false if they go back; at once true when the
 * step is off. Render `drawer` once in the screen that signs.
 */
export const useConfirmStep = (
  containerId?: string
): {
  ask: (what: string) => Promise<boolean>
  drawer: ReactNode
} => {
  const on = confirmStepOn(useSettingValue("confirmEveryTransaction"))
  const [what, setWhat] = useState<string>()
  const answer = useRef<(ok: boolean) => void>(undefined)
  const ask = useCallback(
    (text: string) => {
      if (!on) return Promise.resolve(true)
      answer.current?.(false)
      setWhat(text)
      return new Promise<boolean>((resolve) => {
        answer.current = resolve
      })
    },
    [on]
  )
  const done = useCallback((ok: boolean) => {
    answer.current?.(ok)
    answer.current = undefined
    setWhat(undefined)
  }, [])
  const drawer = (
    <Drawer
      anchor="bottom"
      isOpen={what !== undefined}
      containerId={containerId}
      className={CONFIRM_STEP_LAYER}
      overlayClassName={CONFIRM_STEP_LAYER}
      onDismiss={() => done(false)}
    >
      <Content what={what ?? ""} onBack={() => done(false)} onConfirm={() => done(true)} />
    </Drawer>
  )
  return { ask, drawer }
}
