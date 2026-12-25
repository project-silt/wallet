// SPDX-License-Identifier: GPL-3.0-or-later
// W7 F2-1: registering a hotkey on a subnet makes this account its owner and pays a burn for it,
// so a site's hotkey gets the unseen-address stop, as linking one does (GUARDED_ARGS).
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { expect, test } from "vitest"
import type { SiltClient } from "./client"
import type { DecodedCall } from "./describe"
import { nodeCore } from "./fixtures/runtime"
import { assertRecipientsCleared, destinationsOf, GUARDED_ARGS } from "./recipients"

const here = dirname(fileURLToPath(import.meta.url))
const info = JSON.parse(readFileSync(join(here, "fixtures/mainnet-508-metadata.json"), "utf8"))
const raw = gunzipSync(readFileSync(join(here, "fixtures/mainnet-508-metadata.scale.gz")))
const core = nodeCore()
const rt = new core.Runtime(
  new Uint8Array(raw.subarray(1 + [1, 2, 4][raw[1] & 3])),
  info.specVersion,
  info.transactionVersion,
  42
)
type Vector = {
  call: string
  siltcli: { op: string; fields: Record<string, unknown> }
  params: Record<string, unknown>
  bytes: string
}
const vectors = JSON.parse(readFileSync(join(here, "fixtures/tier1-vectors-508.json"), "utf8"))
const unhex = (h: string) => new Uint8Array(Buffer.from(h.slice(2), "hex"))

const HOTKEY = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const call = () =>
  rt.decodeCall(
    unhex(vectors.cases.find((c: Vector) => c.call === "SubtensorModule.burned_register").bytes)
  ) as DecodedCall
const emptyChain = {
  storageOrDefault: async () => true,
  storage: async () => ({ nonce: 0, data: { free: 0n, reserved: 0n, frozen: 0n } }),
  runtime: async () => ({ storageKey: () => new Uint8Array([1]) }),
  nonce: async () => 0,
  call: async () => null,
} as unknown as SiltClient

test("fail-first: burned_register's hotkey is guarded", () => {
  expect(GUARDED_ARGS["SubtensorModule.burned_register"]).toBe("hotkey")
  expect(destinationsOf(call())).toEqual([HOTKEY])
})

test("an unseen hotkey stops it until the person ticks it, or it is their own", async () => {
  const cleared = { own: [], isMainnet: true }
  await expect(assertRecipientsCleared(emptyChain, call(), cleared)).rejects.toThrow()
  await expect(
    assertRecipientsCleared(emptyChain, call(), { ...cleared, confirmed: [HOTKEY] })
  ).resolves.toBeUndefined()
  await expect(
    assertRecipientsCleared(emptyChain, call(), { ...cleared, own: [HOTKEY] })
  ).resolves.toBeUndefined()
})
