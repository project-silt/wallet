// SPDX-License-Identifier: GPL-3.0-or-later
// Changing the password (audit CP-5), on the real password store and keyring.
import { genSaltSync } from "bcryptjs"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { fakeChrome } from "./fakeChrome"

vi.mock("../libs/WindowManager", () => ({ windowManager: {} }))

const OLD = "the old password"
const NEW = "the new password"
const PHRASE = "test test test test test test test test test test test junk"

async function wallet() {
  const browser = fakeChrome()
  vi.stubGlobal("chrome", browser)
  vi.stubGlobal("browser", browser)
  vi.resetModules()
  const { PasswordStore } = await import("../domains/app/store.password")
  const { passwordStore } = await import("../domains/app/store.password")
  const { keyringStore } = await import("../domains/keyring/store")
  const { default: AppHandler } = await import("../domains/app/handler")

  // a cheap salt: the wallet's own takes about a second for each hash
  await passwordStore.set({ isTrimmed: false, isHashed: true, salt: genSaltSync(4) })
  const hashed = await passwordStore.getHashedPassword(OLD)
  await passwordStore.setupAuthSecret(hashed)
  passwordStore.setPassword(hashed)
  const { id } = await keyringStore.addMnemonic({
    name: "words",
    mnemonic: PHRASE,
    confirmed: true,
  })

  const posted: { subscription?: { status: string } }[] = []
  const port = {
    postMessage: (m: { subscription?: { status: string } }) => posted.push(m),
    onDisconnect: { addListener() {} },
  }
  const settings = { get: async () => ({ autoLockMinutes: 15 }) }
  // biome-ignore lint/suspicious/noExplicitAny: only the stores this handler uses
  const handler = new AppHandler({ password: passwordStore, settings } as any)
  const ask = (type: string, request: unknown) =>
    handler.handle(crypto.randomUUID(), type as never, request as never, port as never)

  return {
    posted,
    change: (currentPw: string, message = "pri(app.changePassword)") =>
      ask(message, { currentPw, newPw: NEW, newPwConfirm: NEW }),
    lock: () => ask("pri(app.lock)", null),
    /** What the auto-lock timer does. */
    autoLock: () => {
      for (const l of browser.onAlarm) l({ name: "talisman-autolock-alarm" })
    },
    loggedIn: () => passwordStore.isLoggedIn.value,
    unlock: async (pass: string) => {
      await ask("pri(app.lock)", null)
      return ask("pri(app.authenticate)", { pass })
    },
    /** The phrase as the password now in use opens it. */
    words: async () => {
      const pw = await passwordStore.getPassword()
      return pw && keyringStore.getMnemonicText(id, pw)
    },
    /** Runs `what` when the new keys are saved but the new password isn't yet. */
    midway: (what: () => unknown) => {
      const real = keyringStore.changePassword.bind(keyringStore)
      vi.spyOn(keyringStore, "changePassword").mockImplementation(async (a, b) => {
        await real(a, b)
        await what()
      })
    },
    /** Runs `what` while the new password is being saved, the last step. */
    atTheEnd: (what: () => unknown) => {
      const real = PasswordStore.prototype.set.bind(passwordStore)
      vi.spyOn(passwordStore, "set").mockImplementation(async (d) => {
        const r = await real(d)
        await what()
        return r
      })
    },
  }
}

let w: Awaited<ReturnType<typeof wallet>>
beforeEach(async () => {
  w = await wallet()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("changing the password", { timeout: 30_000 }, () => {
  test("a wrong password fails with its own error and changes nothing", async () => {
    await expect(w.change("not the password")).rejects.toThrow("Incorrect password")
    expect(w.posted).toEqual([])
    expect(await w.unlock(NEW)).toBe(false)
    expect(await w.unlock(OLD)).toBe(true)
    expect(await w.words()).toBe(PHRASE)
  })

  test("the right one resolves once everything is saved, with no progress report", async () => {
    expect(await w.change(OLD)).toBe(true)
    expect(w.posted).toEqual([])
    expect(w.loggedIn()).toBe("TRUE")
    expect(await w.words()).toBe(PHRASE)
    expect(await w.unlock(OLD)).toBe(false)
    expect(await w.unlock(NEW)).toBe(true)
    expect(await w.words()).toBe(PHRASE)
  })

  test("the message that asks for progress gets it, and the error as well", async () => {
    await w.change(OLD, "pri(app.changePassword.subscribe)")
    expect(w.posted.map((m) => m.subscription?.status).at(-1)).toBe("DONE")
    await expect(w.change(OLD, "pri(app.changePassword.subscribe)")).rejects.toThrow(
      "Incorrect password"
    )
    expect(w.posted.map((m) => m.subscription?.status).at(-1)).toBe("ERROR")
  })

  const staysLocked = async () => {
    expect(w.loggedIn()).toBe("FALSE")
    expect(await w.words()).toBeUndefined()
    expect(await w.unlock("any password")).toBe(false)
    expect(await w.unlock(OLD)).toBe(false)
    expect(await w.unlock(NEW)).toBe(true)
    expect(await w.words()).toBe(PHRASE)
  }

  test("locked halfway: the new password is saved and the wallet stays locked", async () => {
    w.midway(() => w.lock())
    expect(await w.change(OLD)).toBe(true)
    await staysLocked()
  })

  test("the auto-lock timer, halfway and at the last step, does the same", async () => {
    w.midway(() => {})
    w.atTheEnd(() => w.autoLock())
    expect(await w.change(OLD)).toBe(true)
    await staysLocked()
  })

  test("a double click leaves one working password", async () => {
    const results = await Promise.allSettled([w.change(OLD), w.change(OLD)])
    expect(results.some((r) => r.status === "fulfilled")).toBe(true)
    expect(await w.words()).toBe(PHRASE)
    expect(await w.unlock(OLD)).toBe(false)
    expect(await w.unlock(NEW)).toBe(true)
    expect(await w.words()).toBe(PHRASE)
  })
})
