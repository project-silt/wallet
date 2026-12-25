// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, BH-2 (bug hunt, Dec 22; W7's rule). Typing "0,5" in Send or a subnet Buy gave 5 SILT: the
// fields dropped the comma (a keystroke filter undid it, and parseAmount deleted commas). A pasted
// "0,5" was silently ignored, and the stake form greyed out Review with no message. Now every
// amount field takes the text as typed or pasted, accepts digits with at most one point, and
// refuses anything else with a message on screen. No character is dropped, and a comma is never
// read as a point.
import { readFileSync } from "node:fs"
import path from "node:path"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { type FC, useState } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (s: string, o?: Record<string, unknown>) =>
      s.replace(/\{\{(\w+)\}\}/g, (_, k) => String(o?.[k])),
  }),
}))

// The swap's shared state, as SwapProvider keeps it.
const swap = vi.hoisted(() => ({ amounts: [] as (bigint | null)[] }))
vi.mock("@ui/domains/Swap/SwapProvider", async () => {
  const { createContext, createElement, useContext, useState } = await import("react")
  const Ctx = createContext<Record<string, unknown>>({})
  const SwapProvider: FC<{ children: React.ReactNode }> = ({ children }) => {
    const [fromAmount, setAmount] = useState<bigint | null>(null)
    const [fromText, setFromText] = useState("")
    const setFromAmount = (a: bigint | null) => {
      swap.amounts.push(a)
      setAmount(a)
    }
    return createElement(
      Ctx.Provider,
      {
        value: {
          fromTokenId: "silt",
          fromAmount,
          setFromAmount,
          fromText,
          setFromText,
          check: {},
          rules: undefined,
          side: "Buy",
          symbol: "ORCA",
        },
      },
      children
    )
  }
  return { SwapProvider, useSwap: () => useContext(Ctx) }
})
vi.mock("@ui/state/chaindata", () => ({ useToken: () => ({ decimals: 9 }) }))
vi.mock("@ui/state/tokenRates", () => ({ useTokenRates: () => undefined }))
vi.mock("@ui/domains/Asset/Fiat", () => ({ Fiat: () => null }))
vi.mock("@ui/silt/faucet", () => ({ FaucetLink: () => null }))

import { useAmountInput } from "@ui/domains/Swap/components/InputFromAmount"
import { SwapProvider as RealProvider } from "@ui/domains/Swap/SwapProvider"
import { AmountTextMessage } from "./AmountTextMessage"
import { AMOUNT_HELP, amountTextProblem, isAmountText } from "./amountText"
import { parseAmount, priceToFraction } from "./chain/units"

// the stand-in above takes only children
const SwapProvider = RealProvider as unknown as FC<{ children: React.ReactNode }>

afterEach(() => {
  cleanup()
  swap.amounts.length = 0
})

describe("the rule", () => {
  // Marked with Lee's approval, Dec 22 2026 (BH-2: "0,5" was read as 5).
  // Invariant: a comma or other non-digit is never read into an amount;
  // "0,5" must never become 5.
  // PROTECTED_REGRESSION: changes require explicit human approval.
  test.each([
    "0,5",
    "1,5",
    "1,000",
    "1,000.5",
    "1e3",
    "1_000",
    " 1",
    "1 ",
    "1 000",
    "-1",
    "+1",
    "1.2.3",
    "abc",
    "0.5,",
  ])("%j is refused with the message", (text) => {
    expect(amountTextProblem(text)?.message).toBe(AMOUNT_HELP)
    expect(isAmountText(text)).toBe(false)
  })

  test.each(["0.5", "1000", ".5", "5.", "0", "123456.123456789"])("%j is an amount", (text) => {
    expect(amountTextProblem(text)).toBeUndefined()
    expect(isAmountText(text)).toBe(true)
  })

  test("empty and a lone point aren't refused, and aren't an amount yet", () => {
    for (const text of ["", "."]) {
      expect(amountTextProblem(text)).toBeUndefined()
      expect(isAmountText(text)).toBe(false)
    }
  })

  test("past the token's decimals, it says how many", () => {
    expect(amountTextProblem("0.1234567891", 9)).toEqual({
      message: "At most {{decimals}} digits after the point.",
      values: { decimals: 9 },
    })
    expect(amountTextProblem("1.234", 2)?.values).toEqual({ decimals: 2 })
  })
})

describe("parseAmount and the limit price no longer remove characters", () => {
  // Marked with Lee's approval, Dec 22 2026 (BH-2: "0,5" was read as 5).
  // Invariant: a comma or other non-digit is never read into an amount;
  // "0,5" must never become 5.
  // PROTECTED_REGRESSION: changes require explicit human approval.
  test('"0,5", "1,5" and "1,000" are refused, never read as 5, 15 or 1000', () => {
    for (const text of ["0,5", "1,5", "1,000", " 1", "1e3"])
      expect(() => parseAmount(text), text).toThrow(AMOUNT_HELP)
  })

  test("digits and one point still read exactly", () => {
    expect(parseAmount("0.5")).toBe(500_000_000n)
    expect(parseAmount("1000")).toBe(1_000_000_000_000n)
    expect(() => parseAmount("0.1234567891")).toThrow("At most 9 digits after the point.")
    expect(() => parseAmount(".")).toThrow()
  })

  test("a limit price with a comma or a space is refused", () => {
    expect(() => priceToFraction("0,25")).toThrow()
    expect(() => priceToFraction(" 0.25")).toThrow()
    expect(priceToFraction("0.25")).toEqual({ n: 1, d: 4 })
  })
})

/** The Swap and subnet Buy/Sell field, and its message shown elsewhere, as SwapTabShared does. */
const SwapField = () => {
  const { value, onChange } = useAmountInput()
  return <input aria-label="amount" value={value} onChange={onChange} />
}
const SwapMessage = () => {
  const { errorMessage } = useAmountInput()
  return <div data-testid="swap-message">{errorMessage}</div>
}

describe("Swap and subnet Buy/Sell", () => {
  const mount = () =>
    render(
      <SwapProvider>
        <SwapField />
        <SwapMessage />
      </SwapProvider>
    )

  // Marked with Lee's approval, Dec 22 2026 (BH-2: "0,5" was read as 5).
  // Invariant: a comma or other non-digit is never read into an amount;
  // "0,5" must never become 5.
  // PROTECTED_REGRESSION: changes require explicit human approval.
  test.each([
    "0,5",
    "1,5",
    "1,000",
  ])("typing or pasting %j keeps it as typed, makes no amount, and says why", async (text) => {
    mount()
    const input = screen.getByLabelText("amount") as HTMLInputElement
    // a paste reaches React as the same change
    await act(async () => {
      fireEvent.change(input, { target: { value: text } })
    })
    expect(input.value).toBe(text)
    expect(swap.amounts.at(-1)).toBeNull()
    expect(swap.amounts).not.toContain(5_000_000_000n)
    expect(swap.amounts).not.toContain(15_000_000_000n)
    // the message, wherever the screen shows it
    expect(screen.getByTestId("swap-message").textContent).toBe(AMOUNT_HELP)
  })

  test('"0.5" is half a SILT, with no message', async () => {
    mount()
    await act(async () => {
      fireEvent.change(screen.getByLabelText("amount"), { target: { value: "0.5" } })
    })
    expect(swap.amounts.at(-1)).toBe(500_000_000n)
    expect(screen.getByTestId("swap-message").textContent).toBe("")
  })
})

describe("Send and the stake forms", () => {
  /** A field as Send, SILT stake and ORCA stake keep it: the text as typed, the message under it. */
  const Field: FC<{ decimals?: number }> = ({ decimals }) => {
    const [value, setValue] = useState("")
    return (
      <>
        <input aria-label="amount" value={value} onChange={(e) => setValue(e.target.value)} />
        <AmountTextMessage text={value} decimals={decimals} />
      </>
    )
  }

  // Marked with Lee's approval, Dec 22 2026 (BH-2: "0,5" was read as 5).
  // Invariant: a comma or other non-digit is never read into an amount;
  // "0,5" must never become 5.
  // PROTECTED_REGRESSION: changes require explicit human approval.
  test.each(["0,5", "1,5", "1,000"])("%j shows the message under the field", (text) => {
    render(<Field decimals={9} />)
    fireEvent.change(screen.getByLabelText("amount"), { target: { value: text } })
    expect((screen.getByLabelText("amount") as HTMLInputElement).value).toBe(text)
    expect(screen.getByRole("alert").textContent).toBe(AMOUNT_HELP)
  })

  test('"0.5" shows nothing', () => {
    render(<Field decimals={9} />)
    fireEvent.change(screen.getByLabelText("amount"), { target: { value: "0.5" } })
    expect(screen.queryByRole("alert")).toBeNull()
  })

  // Marked with Lee's approval, Dec 22 2026 (BH-2: "0,5" was read as 5).
  // Invariant: a comma or other non-digit is never read into an amount;
  // "0,5" must never become 5.
  // PROTECTED_REGRESSION: changes require explicit human approval.
  test("every amount field uses the rule, shows the message and drops no character", () => {
    const src = path.resolve(__dirname, "..")
    const read = (f: string) => readFileSync(path.join(src, f), "utf8")
    const fields = {
      send: "domains/SendFunds/SendFundsAmountForm/AmountEdit.tsx",
      siltStake: "domains/Staking/Bond/BondForm.tsx",
      orcaStake: "domains/Staking/Bittensor/BittensorBondModal/BittensorBondFormBase.tsx",
    }
    for (const [name, f] of Object.entries(fields)) {
      const text = read(f)
      expect(text, name).toMatch(/<AmountTextMessage\b/)
      // the old filter put back the text from before the keystroke
      expect(text, name).not.toMatch(/useSendFundsInputNumber/)
    }
    expect(read(fields.send)).toMatch(/isAmountText\(nextValue/)
    expect(read(fields.siltStake)).toMatch(/isAmountText\(e\.target\.value/)
    expect(read(fields.orcaStake)).toMatch(/parseAmount\(nextValue\)/)
    // Swap and subnet Buy/Sell: no early return that leaves the old text in the field
    const swapField = read("domains/Swap/components/InputFromAmount.tsx")
    expect(swapField).not.toMatch(/if \(!regex\.test\(nextValue\)\) return/)
    expect(swapField).toMatch(/amountTextProblem\(value/)
    // the limit price says the same
    expect(read("domains/Swap/components/SwapOrderDetails.tsx")).toMatch(/t\(AMOUNT_HELP\)/)
  })
})
