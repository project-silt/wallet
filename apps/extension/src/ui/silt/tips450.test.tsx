// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, tips on the SILT page (Lee). Three display bugs:
// 1. A tip given a className (say only a width) lost its whole box: no background, border,
//    padding, z-index or text size, so the text floated over the page. The box now always applies
//    and a caller's classes merge on top.
// 2. The daily return line ("≈ 9.21% a day · ≈ 1,381.07 SILT a day") never wrapped and ran left
//    over the name column. Now the rate and the amount are each whole, and wrap onto two lines
//    where the column is narrow.
// 3. "Total locked balance" wrapped the whole cell, the return line too, so hovering the return
//    opened two tips. It is now the amount's own tip, with the exact amount, and nothing else
//    sits inside it.
// The real Tooltip, HoldingReturn, AssetBalanceCellValue and Tokens; balances settings are stand-ins.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import BigNumber from "bignumber.js"
import { afterEach, expect, test, vi } from "vitest"

vi.mock("@ui/hooks/useRevealableBalance", () => ({
  useRevealableBalance: () => ({
    refReveal: () => {},
    isRevealable: false,
    isRevealed: false,
    isHidden: false,
    effectiveNoCountUp: true,
  }),
}))
vi.mock("@ui/state/balances", () => ({ useBalancesReadStatus: () => "live" }))
vi.mock("@ui/state/settings", () => ({ useSelectedCurrency: () => "usd" }))
vi.mock("@ui/domains/Portfolio/StaleBalancesIcon", () => ({ StaleBalancesIcon: () => null }))
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (s: string) => s }) }))
// the icons are SVG files, which these tests do not load
vi.mock("@talismn/icons", async (real) => ({
  ...(await real<object>()),
  LockIcon: () => null,
}))

import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { AssetBalanceCellValue } from "@ui/domains/Portfolio/AssetBalanceCellValue"
import { HoldingReturn } from "@ui/domains/Staking/shared/HoldingReturn"

afterEach(cleanup)

const BOX = [
  "z-20",
  "rounded-xs",
  "border-[0.5px]",
  "border-grey-700",
  "bg-black",
  "p-3",
  "text-xs",
]

const tipWith = (className?: string) => {
  render(
    <Tooltip open>
      <TooltipTrigger>trigger</TooltipTrigger>
      <TooltipContent className={className}>the tip</TooltipContent>
    </Tooltip>
  )
  return screen.getByRole("tooltip").classList
}

test("a tip given only a width keeps its box", () => {
  const classes = tipWith("max-w-[min(92vw,30rem)]")
  for (const c of BOX) expect(classes).toContain(c)
  expect(classes).toContain("max-w-[min(92vw,30rem)]")
  expect(classes).not.toContain("max-w-[min(92vw,26rem)]")
})

test("a tip with no className has the box", () => {
  const classes = tipWith()
  for (const c of BOX) expect(classes).toContain(c)
})

test("a caller's background and colour replace the box's, the rest stays", () => {
  const grey = tipWith("bg-grey-700 text-body")
  expect(grey).toContain("bg-grey-700")
  expect(grey).not.toContain("bg-black")
  expect(grey).toContain("text-body")
  expect(grey).not.toContain("text-body-secondary")
  expect(grey).toContain("p-3")
})

test("the return line wraps between the rate and the amount, each kept whole", () => {
  render(<HoldingReturn value={{ pct: 0.0921, perDay: 1_381_070_000_000n }} symbol="SILT" />)
  const line = screen.getByTestId("holding-return")
  expect(line.classList).toContain("flex-wrap")
  expect(line.classList).toContain("max-w-full")
  expect(line.classList).not.toContain("whitespace-nowrap")
  const parts = [...line.children]
  expect(parts).toHaveLength(2)
  for (const p of parts) expect(p.classList).toContain("whitespace-nowrap")
  expect(parts[0]!.textContent).toMatch(/% a day ·$/)
  expect(parts[1]!.textContent).toMatch(/^≈ .* SILT a day/)
  // read aloud or copied, still one sentence
  expect(line.textContent).toMatch(/% a day · ≈ .* SILT a day/)
})

test("the locked total's tip is the amount's own; the line under it is outside it", async () => {
  render(
    <AssetBalanceCellValue
      locked
      tokens={new BigNumber("2.850586229")}
      fiat={null}
      symbol="SILT"
      tooltip="Total locked balance"
      extra={<span data-testid="extra">≈ 1% a day</span>}
    />
  )
  // no tip trigger holds the line under the amount
  expect(screen.getByTestId("extra").closest("[data-state]")).toBeNull()
  // one trigger only: the amount
  const triggers = document.querySelectorAll("[data-state]")
  expect(triggers).toHaveLength(1)
  expect(triggers[0]!.querySelector("[data-state]")).toBeNull()

  fireEvent.mouseEnter(triggers[0]!)
  await act(() => new Promise((r) => setTimeout(r, 350)))
  const tips = screen.getAllByRole("tooltip")
  expect(tips).toHaveLength(1)
  expect(tips[0]!.textContent).toContain("Total locked balance")
  expect(tips[0]!.textContent).toContain("2.850586229")
})
