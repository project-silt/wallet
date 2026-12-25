// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, vi } from "vitest"
import { NO_GENESIS, presetOf, writeNetwork } from "./settings"

const set = vi.fn(async () => {})
vi.stubGlobal("chrome", { storage: { local: { set } } })

test("SD-6: a custom node is only saved with the chain the user confirmed", async () => {
  const node = { ...presetOf("testnet"), id: "custom" as const, genesis: null }
  await expect(writeNetwork(node)).rejects.toThrow(NO_GENESIS)
  expect(set).not.toHaveBeenCalled()
  await writeNetwork({ ...node, genesis: `0x${"a".repeat(64)}` })
  expect(set).toHaveBeenCalledOnce()
})

test("W7 F-5: a custom node's explorer is https only, as links are built from it", async () => {
  const { EXPLORER_HTTPS, resolveNetwork } = await import("./settings")
  const node = { ...presetOf("testnet"), id: "custom" as const, genesis: `0x${"a".repeat(64)}` }
  set.mockClear()
  for (const explorer of ["http://example.org", "javascript:alert(1)", "ftp://x", "example.org"])
    await expect(writeNetwork({ ...node, explorer })).rejects.toThrow(EXPLORER_HTTPS)
  expect(set).not.toHaveBeenCalled()
  await writeNetwork({ ...node, explorer: "" })
  await writeNetwork({ ...node, explorer: " https://explorer.example " })
  expect(set).toHaveBeenCalledTimes(2)
  // one saved before 4.4 with another kind of address: no links from it
  expect(resolveNetwork({ ...node, explorer: "javascript:alert(1)" }).explorer).toBe("")
  expect(resolveNetwork({ ...node, explorer: "https://explorer.example" }).explorer).toBe(
    "https://explorer.example"
  )
})
