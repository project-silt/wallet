// SPDX-License-Identifier: GPL-3.0-or-later
// The auto-lock alarm can start the background worker (audit WA-4). It must lock the wallet even
// when it arrives before the worker has read whether it is unlocked.
import { afterEach, expect, test, vi } from "vitest"
import { fakeChrome } from "./fakeChrome"

const ALARM = { name: "talisman-autolock-alarm" }
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

/** A worker that starts with this session, and whose reads of it answer only when released. */
async function worker(session: Record<string, unknown>) {
  const browser = fakeChrome()
  await browser.storage.session.set(session)
  const read = browser.storage.session.get
  const waiting: (() => void)[] = []
  browser.storage.session.get = async (keys) => {
    await new Promise<void>((resolve) => waiting.push(resolve))
    return read(keys)
  }
  vi.stubGlobal("chrome", browser)
  vi.stubGlobal("browser", browser)
  vi.resetModules()
  const { passwordStore } = await import("../domains/app/store.password")
  return {
    state: () => passwordStore.isLoggedIn.value,
    alarm: (name = ALARM.name) => {
      for (const l of browser.onAlarm) l({ name })
    },
    /** let the reads answer; "last first" is the worst order */
    answer: async (order: "in order" | "last first" = "in order") => {
      while (waiting.length) {
        const next = order === "in order" ? waiting.shift() : waiting.pop()
        next?.()
        await settle()
      }
    },
    stored: async () => (await read("password")).password,
  }
}

afterEach(() => vi.unstubAllGlobals())

test.each([
  "in order",
  "last first",
] as const)("an alarm that comes before the session is read still locks (%s)", async (order) => {
  const w = await worker({ password: "hash" })
  expect(w.state()).toBe("UNKNOWN")
  w.alarm()
  await w.answer(order)
  expect(w.state()).toBe("FALSE")
  expect(await w.stored()).toBeUndefined()
})

test("an alarm on an unlocked wallet locks at once", async () => {
  const w = await worker({ password: "hash" })
  await w.answer()
  expect(w.state()).toBe("TRUE")
  w.alarm()
  expect(w.state()).toBe("FALSE")
})

test("another alarm, and an alarm on a locked wallet, change nothing", async () => {
  const w = await worker({ password: "hash" })
  w.alarm("something else")
  await w.answer()
  expect(w.state()).toBe("TRUE")
  const locked = await worker({})
  locked.alarm()
  await locked.answer()
  expect(locked.state()).toBe("FALSE")
})
