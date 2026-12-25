// BH-38 (4.5.1): a wrong password on the unlock screen says "Incorrect password",
// the same words the rest of the wallet uses, not "Silt Wallet access denied".
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const login = readFileSync(path.resolve(__dirname, "../apps/popup/pages/Login.tsx"), "utf8")

describe("unlock screen wording (BH-38)", () => {
  it("a refused password reads Incorrect password", () => {
    expect(login).toMatch(/else throw new Error\(t\("Incorrect password"\)\)/)
  })
  it("the old wording is gone", () => {
    expect(login).not.toMatch(/access denied/i)
  })
})
