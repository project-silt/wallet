import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import defaults from "../remoteConfig.default.json"
import { remoteConfigStore } from "../store.remoteConfig"

describe("Silt bundled configuration", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear()
    vi.stubGlobal("fetch", vi.fn(() => { throw Error("Unexpected configuration request") }))
  })
  afterEach(() => vi.unstubAllGlobals())

  test("uses packaged defaults on first startup", async () => {
    await remoteConfigStore.init()
    expect(await remoteConfigStore.get()).toEqual(defaults)
    expect(fetch).not.toHaveBeenCalled()
  })

  test("an install or upgrade replaces stale settings without contacting a server", async () => {
    await chrome.storage.local.set({
      remoteConfig: { ...defaults, postHogUrl: "https://previous.example.invalid" },
    })
    await remoteConfigStore.reset()
    await remoteConfigStore.init()
    expect(await remoteConfigStore.get()).toEqual(defaults)
    expect(fetch).not.toHaveBeenCalled()
  })
})
