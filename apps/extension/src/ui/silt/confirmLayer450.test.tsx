// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, BH-8 (bug hunt, Dec 22). The second Confirm step opened behind the dialog it was asked
// from (subnet Buy and Sell, ORCA staking, limit orders): its drawer and dimming layer were z-10
// on the page, the dialogs z-20, so it couldn't be pressed with the default setting. Now both are
// above every dialog. The real Drawer, Modal and Confirm step; the setting is a stand-in.
import { readFileSync } from "node:fs"
import path from "node:path"
import { act, cleanup, render, screen } from "@testing-library/react"
import { useEffect } from "react"
import { afterEach, expect, test, vi } from "vitest"

vi.mock("@ui/state/settings", () => ({ useSettingValue: () => undefined }))
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (s: string) => s }) }))
vi.mock("@talismn/icons", async (real) => ({
  ...(await real<object>()),
  CheckCircleIcon: () => null,
}))

import { Modal } from "@ui/components/Modal"
import { CONFIRM_STEP_LAYER, useConfirmStep } from "@ui/domains/Transactions/ConfirmStep"

afterEach(cleanup)

const zOf = (el: Element | null) => {
  for (let e = el; e; e = e.parentElement) {
    const z = [...e.classList].find((c) => /^z-\d+$/.test(c))
    if (z) return Number(z.slice(2))
  }
  return 0
}

/** A dialog that asks the Confirm step, as subnet Buy, ORCA staking and limit orders do. */
const Dialog = ({ containerId }: { containerId?: string }) => {
  const { ask, drawer } = useConfirmStep(containerId)
  useEffect(() => {
    void ask("Buy 1 ORCA")
  }, [ask])
  return (
    <Modal isOpen>
      <div data-testid="dialog">the dialog</div>
      {drawer}
    </Modal>
  )
}

const layers = async (containerId?: string) => {
  render(
    <main id="main">
      <Dialog containerId={containerId} />
    </main>
  )
  await act(() => new Promise((r) => setTimeout(r, 50)))
  const step = screen.getByTestId("confirm-step")
  const dialog = zOf(screen.getByTestId("dialog"))
  // the drawer's own layer, and the dimming layer beside it
  const drawerLayer = zOf(step)
  const dimming = [...document.querySelectorAll("div.cursor-pointer")].find(
    (d) => !d.contains(step) && d.className.includes("bg-grey-900/80")
  )
  return { dialog, drawerLayer, dimming: zOf(dimming ?? null) }
}

test("on the page: the Confirm step and its dimming are above the dialog", async () => {
  const { dialog, drawerLayer, dimming } = await layers()
  expect(dialog).toBe(20)
  expect(drawerLayer).toBeGreaterThan(dialog)
  expect(dimming).toBeGreaterThan(dialog)
  expect(CONFIRM_STEP_LAYER).toBe(`z-${drawerLayer}`)
})

test("in the popup's main area: above the dialog too", async () => {
  const { dialog, drawerLayer, dimming } = await layers("main")
  expect(drawerLayer).toBeGreaterThan(dialog)
  expect(dimming).toBeGreaterThan(dialog)
})

test("every screen that signs gets its Confirm step from the one hook, so from this layer", () => {
  const src = path.resolve(__dirname, "..")
  const users = [
    "domains/Swap/components/SwapConfirmActions.tsx",
    "domains/Transactions/SapiSendButton.tsx",
    "domains/Staking/Bittensor/components/SiltReviewButton.tsx",
    "apps/popup/pages/Sign/substrate/FooterContent.tsx",
  ]
  for (const f of users) {
    const text = readFileSync(path.join(src, f), "utf8")
    expect(text, f).toMatch(/useConfirmStep\(/)
    // the hook's drawer, not one of its own
    expect(text, f).not.toMatch(/<Drawer\b[^>]*>\s*<Content\b/)
  }
  const hook = readFileSync(path.join(src, "domains/Transactions/ConfirmStep.tsx"), "utf8")
  expect(hook).toMatch(/className=\{CONFIRM_STEP_LAYER\}/)
  expect(hook).toMatch(/overlayClassName=\{CONFIRM_STEP_LAYER\}/)
})
