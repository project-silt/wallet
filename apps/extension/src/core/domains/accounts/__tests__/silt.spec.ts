import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { requireSiltExtensionDocument, signSilt } from "../silt"
import type { SiltSignatureRequest } from "../types"

const { password, loadSecret, sign } = vi.hoisted(() => ({
  password: vi.fn(),
  loadSecret: vi.fn(),
  sign: vi.fn(),
}))

vi.mock("../../app/store.password", () => ({
  passwordStore: {
    getPassword: password,
    checkPassword: async (input: string) => {
      if (input !== "fixture-password") throw new Error("Incorrect password")
    },
  },
}))
vi.mock("../../keyring/store", () => ({
  keyringStore: {
    getAccount: async (address: string) => ({ type: "keypair", address, curve: "silt-ml-dsa-65" }),
    getAccountSecretKey: loadSecret,
  },
}))
vi.mock("../silt-wallet", () => ({ signFromKeyring: sign }))

describe("Silt background signing", () => {
  const genesis = "0x" + "ab".repeat(32)
  const request: SiltSignatureRequest = {
    address: "fixture",
    password: "fixture-password",
    kind: "transfer",
    request: { genesis },
  }
  let pin: string
  let secret: Uint8Array

  beforeEach(() => {
    vi.resetAllMocks()
    pin = genesis
    secret = new Uint8Array([1, 2, 3])
    password.mockResolvedValue("unlocked-session")
    loadSecret.mockResolvedValue(secret)
    vi.stubGlobal("chrome", {
      runtime: { id: "test", getURL: () => "chrome-extension://test/" },
      storage: { local: { get: async () => ({ "silt:network": { genesis: pin } }) } },
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it("allows wallet pages and rejects ordinary website senders", () => {
    const port = (url: string) => ({ sender: { id: "test", url } }) as chrome.runtime.Port
    expect(() =>
      requireSiltExtensionDocument(port("chrome-extension://test/dashboard.html"))
    ).not.toThrow()
    expect(() => requireSiltExtensionDocument(port("https://example.org/"))).toThrow()
  })

  it("rejects an incorrect password or mismatched genesis before reading the key", async () => {
    await expect(signSilt({ ...request, password: "wrong" })).rejects.toThrow(/password/i)
    pin = "0x" + "01".repeat(32)
    await expect(signSilt(request)).rejects.toThrow(/network changed/)
    expect(loadSecret).not.toHaveBeenCalled()
  })

  it("discards the result if the wallet locks while signing", async () => {
    sign.mockImplementation(async () => {
      password.mockResolvedValue(undefined)
      return {}
    })
    await expect(signSilt(request)).rejects.toThrow(/locked/)
    expect([...secret]).toEqual([0, 0, 0])
  })

  it("discards the result if the network changes while signing", async () => {
    sign.mockImplementation(async () => {
      pin = "0x" + "cd".repeat(32)
      return {}
    })
    await expect(signSilt(request)).rejects.toThrow(/network changed/)
    expect([...secret]).toEqual([0, 0, 0])
  })
})
