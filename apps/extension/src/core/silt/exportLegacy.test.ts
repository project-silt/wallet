// SPDX-License-Identifier: GPL-3.0-or-later
// "Export as JSON" of an earlier account and back, through the wallet's own handler, password
// store and keyring (audit WA-2).
import { readFileSync } from "node:fs"
import { genSaltSync } from "bcryptjs"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { fakeChrome } from "./fakeChrome"
// What the published 3.7.9 stored in Chrome for the same throwaway words (rehearsal/update37.ts).
import FROM_379 from "./fixtures/silt-wallet-3.7.9.json"

vi.mock("../libs/WindowManager", () => ({ windowManager: {} }))
vi.mock("../domains/app/store.app", () => ({ appStore: { setOnboarded: async () => {} } }))

const PASSWORD = "the wallet password"
const FILE_PASSWORD = "the password of the file"
const CURVE = "silt-legacy-mldsa65"
// throwaway words of this test
const WORDS = `${"abandon ".repeat(23)}art`

/** `stored`: start on the storage of another wallet version instead of an empty one. */
async function wallet(stored?: object) {
  const browser = fakeChrome()
  if (stored) await browser.storage.local.set(structuredClone(stored) as Record<string, unknown>)
  browser.runtime.getURL = (path: string) => `chrome-extension://test/${path}`
  vi.stubGlobal("chrome", browser)
  vi.stubGlobal("browser", browser)
  // the signer module, from the package's own file
  vi.stubGlobal("fetch", async () => {
    const wasm = readFileSync("public/bittensor_core_wasm_bg.wasm")
    return new Response(wasm, { headers: { "content-type": "application/wasm" } })
  })
  vi.resetModules()
  const { passwordStore } = await import("../domains/app/store.password")
  const { keyringStore } = await import("../domains/keyring/store")
  const { default: AccountsHandler } = await import("../domains/accounts/handler")
  if (!stored) {
    // as onboarding leaves it: hashed, with a cheap salt here
    await passwordStore.set({ isTrimmed: false, isHashed: true, salt: genSaltSync(4) })
    const hashed = await passwordStore.getHashedPassword(PASSWORD)
    await passwordStore.setupAuthSecret(hashed)
    passwordStore.setPassword(hashed)
  }
  // biome-ignore lint/suspicious/noExplicitAny: only the store this handler uses
  const handler = new AccountsHandler({ password: passwordStore } as any)
  const port = {
    sender: { id: "test", url: "chrome-extension://test/dashboard.html" },
    postMessage() {},
    onDisconnect: { addListener() {} },
  }
  const ask = (type: string, request: unknown) =>
    handler.handle(crypto.randomUUID(), type as never, request as never, port as never)
  return {
    add: (request: object) =>
      ask("pri(accounts.silt.add)", { name: "Old", curve: CURVE, ...request }),
    export: (address: unknown, password: string) =>
      ask("pri(accounts.silt.exportLegacy)", {
        address,
        password,
        backupPassword: FILE_PASSWORD,
      }) as Promise<unknown>,
    sign: (address: unknown) =>
      ask("pri(accounts.silt.sign)", { address, payload: "0x00", summary: "" }),
    account: async (address: unknown) => keyringStore.getAccount(String(address)),
    lock: () => passwordStore.clearPassword(),
    unlock: (password: string) => passwordStore.authenticate(password),
    rename: (address: unknown, name: string) => ask("pri(accounts.rename)", { address, name }),
    record: async () =>
      ((await browser.storage.local.get("keyring")).keyring as typeof FROM_379.keyring).accounts[0],
  }
}

let w: Awaited<ReturnType<typeof wallet>>
beforeEach(async () => {
  w = await wallet()
})
afterEach(() => vi.unstubAllGlobals())

describe("the backup file of an earlier account", { timeout: 30_000 }, () => {
  test("opens again in another wallet, with the same address and a key that signs", async () => {
    const address = await w.add({ source: "mnemonic", mnemonic: WORDS })
    const vault = JSON.parse(JSON.stringify(await w.export(address, PASSWORD)))
    expect(vault).toMatchObject({ type: "silt-wallet", version: 1, address })

    w = await wallet()
    const backup = { source: "legacy-backup", vault, backupPassword: FILE_PASSWORD }
    expect(await w.add(backup)).toBe(address)
    // it has no recovery words: the file is all there is
    expect(await w.account(address)).toMatchObject({ curve: CURVE, mnemonicId: undefined })
    await expect(w.sign(address)).resolves.toMatchObject({ curve: CURVE })
    // and it can be saved again from there
    expect(await w.export(address, PASSWORD)).toMatchObject({ address })
  })

  test("needs the right password and an unlocked wallet", async () => {
    const address = await w.add({ source: "mnemonic", mnemonic: WORDS })
    await expect(w.export(address, "another password")).rejects.toThrow("Incorrect password")
    w.lock()
    await expect(w.export(address, PASSWORD)).rejects.toThrow("Unauthorised")
  })
})

describe("the two accounts of the same words", { timeout: 30_000 }, () => {
  const CURVES = ["silt-mldsa65", CURVE]
  test.each([
    CURVES,
    [...CURVES].reverse(),
  ])("%s, then %s: both stay and sign", async (...order) => {
    const [first, second] = [
      await w.add({ source: "mnemonic", mnemonic: WORDS, curve: order[0] }),
      await w.add({ source: "mnemonic", mnemonic: WORDS, curve: order[1] }),
    ]
    expect(first).not.toBe(second)
    for (const [i, address] of [first, second].entries()) {
      expect(await w.account(address)).toMatchObject({ curve: order[i] })
      await expect(w.sign(address)).resolves.toMatchObject({ curve: order[i] })
    }
    // the same one twice is still refused
    await expect(w.add({ source: "mnemonic", mnemonic: WORDS, curve: order[0] })).rejects.toThrow(
      "already exists"
    )
  })
})

describe("Silt Wallet 3.7.9 updated in place (audit WA-3)", { timeout: 30_000 }, () => {
  const [old] = FROM_379.keyring.accounts
  const OLD_PASSWORD = "test-wallet-password"

  test("its account signs and exports here", async () => {
    w = await wallet(FROM_379)
    expect(old.curve).toBe("silt-ml-dsa-65")
    expect(await w.account(old.address)).toMatchObject({ curve: CURVE, name: "From 3.7.9" })
    await w.unlock(OLD_PASSWORD)
    await expect(w.sign(old.address)).resolves.toMatchObject({ curve: CURVE })
    expect(await w.export(old.address, OLD_PASSWORD)).toMatchObject({ address: old.address })
  })

  test("its stored record is never rewritten with another key name", async () => {
    w = await wallet(FROM_379)
    await w.rename(old.address, "Renamed")
    expect(await w.record()).toEqual({ ...old, name: "Renamed" })
  })
})
