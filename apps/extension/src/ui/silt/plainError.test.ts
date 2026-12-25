import { getBlockExplorerUrls, type Network } from "@talismn/chaindata-provider"
import { describe, expect, it } from "vitest"
import { plainError } from "./plainError"

describe("plainError", () => {
  it("says what to do when the fee can't be paid", () => {
    expect(
      plainError("Invalid Transaction: Inability to pay some fees (e.g. account balance too low)")
    ).toBe("Not enough free SILT to pay the fee. Lower the amount or add SILT, then try again.")
  })
  it("leaves an error it doesn't know as it is", () => {
    expect(plainError("Something else")).toBe("Something else")
  })
})

describe("explorer links", () => {
  const network = { blockExplorerUrls: ["https://testnet.siltapp.io"] } as Network
  it("open siltapp's own pages", () => {
    expect(getBlockExplorerUrls(network, { type: "address", address: "5abc" })).toEqual([
      "https://testnet.siltapp.io/#account/5abc",
    ])
    expect(getBlockExplorerUrls(network, { type: "transaction", id: "0x12" })).toEqual([
      "https://testnet.siltapp.io/#tx/0x12",
    ])
    expect(getBlockExplorerUrls(network, { type: "block", id: 7 })).toEqual([
      "https://testnet.siltapp.io/#block/7",
    ])
  })
})
