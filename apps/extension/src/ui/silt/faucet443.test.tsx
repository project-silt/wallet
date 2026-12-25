// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (m): "Get free test SILT" on the testnet only. It copies the account's address and opens
// the faucet, as the Get started card always did.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const copied: string[] = []
vi.mock("@ui/util/copyAddress", () => ({
  copyAddress: async (a: string) => {
    copied.push(a)
  },
}))
let networkId: string | undefined
vi.mock("./hooks", () => ({ useNetwork: () => (networkId ? { id: networkId } : undefined) }))
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (s: string) => s }) }))

const { FAUCET_TEXT, FaucetLink, isFaucetNetwork, openFaucet } = await import("./faucet")
const opened: string[] = []

beforeEach(() => {
  copied.length = 0
  opened.length = 0
  vi.stubGlobal("open", (url: string) => {
    opened.push(url)
    return null
  })
})
afterEach(cleanup)

describe("4.4.3: Get free test SILT", () => {
  test("Lee's wording", () => {
    expect(FAUCET_TEXT).toBe("Get free test SILT")
  })

  test("the testnet only, never mainnet or a custom node", () => {
    expect(isFaucetNetwork("testnet")).toBe(true)
    for (const id of ["mainnet", "custom", undefined]) expect(isFaucetNetwork(id)).toBe(false)
  })

  test("copies the address, then opens the faucet", async () => {
    await openFaucet("5Abc")
    expect(copied).toEqual(["5Abc"])
    expect(opened).toEqual(["https://testnet.siltapp.io/portal-next/#/faucet"])
  })

  test("the link: shown on the testnet, and does both", async () => {
    networkId = "testnet"
    render(<FaucetLink address="5Abc" />)
    fireEvent.click(screen.getByTestId("faucet-link"))
    expect(screen.getByTestId("faucet-link").textContent).toContain("Get free test SILT")
    await waitFor(() => expect(opened).toHaveLength(1))
    expect(copied).toEqual(["5Abc"])
  })

  test("the link: nothing on mainnet", () => {
    networkId = "mainnet"
    const { container } = render(<FaucetLink address="5Abc" />)
    expect(container.innerHTML).toBe("")
  })
})
