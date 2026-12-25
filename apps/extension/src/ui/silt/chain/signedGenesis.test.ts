// SPDX-License-Identifier: GPL-3.0-or-later
// The signed genesis file. fixtures/signed holds two real OpenSSL signatures: Lee's on the v47
// release manifest (public release files), and a throwaway test key's on a genesis file.
// The .bytes ending keeps formatters away: a signature covers every byte.
import { createHash, createPublicKey, generateKeyPairSync, sign } from "node:crypto"
import { readFileSync } from "node:fs"
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js"
import { afterEach, describe, expect, test, vi } from "vitest"
import { RELEASE_KEY } from "./releaseKey"
import { fetchSignedGenesis, readSignedGenesis } from "./signedGenesis"

const file = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/signed/${name}`, import.meta.url)))
const spki = (pem: Uint8Array) =>
  createPublicKey(Buffer.from(pem)).export({ type: "spki", format: "der" })
const rawKey = (pem: Uint8Array) => spki(pem).subarray(-1952).toString("base64")
const TEST_KEY = rawKey(file("test-public.pem"))
const json = file("test-genesis.json.bytes")
const signature = file("test-genesis.sig")

describe("the release key", () => {
  test("is the one in the signed releases, with the published fingerprint", () => {
    const pem = file("release-public.pem")
    expect(rawKey(pem)).toBe(RELEASE_KEY)
    expect(createHash("sha256").update(spki(pem)).digest("hex")).toBe(
      "f0dc3f1501c613848a95a58f9f47e10e823f700362b638d9bd172ce37bac690f"
    )
  })

  test("verifies Lee's signature on the v47 release, and not with one bit changed", () => {
    const key = Uint8Array.from(Buffer.from(RELEASE_KEY, "base64"))
    const message = file("v47-release.json.bytes")
    expect(ml_dsa65.verify(file("v47-release.sig"), message, key)).toBe(true)
    message[100] ^= 1
    expect(ml_dsa65.verify(file("v47-release.sig"), message, key)).toBe(false)
  })
})

/** Files signed by OpenSSL (through Node) with a key made here. */
const pair = generateKeyPairSync("ml-dsa-65" as never) as unknown as {
  publicKey: ReturnType<typeof createPublicKey>
  privateKey: Parameters<typeof sign>[2]
}
const OWN_KEY = pair.publicKey
  .export({ type: "spki", format: "der" })
  .subarray(-1952)
  .toString("base64")
const text = new TextDecoder().decode(json)
const signText = (t: string) => {
  const bytes = new TextEncoder().encode(t)
  return { bytes, sig: new Uint8Array(sign(null, bytes, pair.privateKey as never)) }
}
const read = (t: string) => {
  const { bytes, sig } = signText(t)
  return readSignedGenesis(bytes, sig, OWN_KEY)
}

describe("readSignedGenesis", () => {
  test("a file signed by OpenSSL", () => {
    expect(readSignedGenesis(json, signature, TEST_KEY)).toEqual({
      sequence: 1,
      genesis: `0x${"11".repeat(32)}`,
      v1Genesis: `0x${"44".repeat(32)}`,
      v1Height: 400_000,
      v1Block: `0x${"22".repeat(32)}`,
      exportSha256: "33".repeat(32),
    })
  })

  test("refused: tampered, another key, a short signature", () => {
    expect(readSignedGenesis(file("test-tampered.json.bytes"), signature, TEST_KEY)).toBeUndefined()
    expect(readSignedGenesis(json, signature)).toBeUndefined()
    expect(readSignedGenesis(json, signature.slice(1), TEST_KEY)).toBeUndefined()
  })

  test("refused: a release manifest, though the release key signed it", () => {
    expect(
      readSignedGenesis(file("v47-release.json.bytes"), file("v47-release.sig"), RELEASE_KEY)
    ).toBeUndefined()
  })

  test.each<[string, string]>([
    ["a rehearsal", text.replace("silt-mainnet-genesis-v1", "silt-rehearsal-genesis-v1")],
    ["another chain", text.replace("silt-mainnet-v2", "silt-testnet-v2")],
    ["a missing field", text.replace(/,"raw_spec_sha256":"[0-9a-f]+"/, "")],
    ["an extra field", text.replace("}", ',"more":1}')],
    ["a repeated field", text.replace('"sequence":1', '"sequence":1,"sequence":2')],
    ["sequence 0", text.replace('"sequence":1', '"sequence":0')],
    ["a sequence in quotes", text.replace('"sequence":1', '"sequence":"1"')],
    ["upper-case hex", text.replace("0x1111", "0xAAAA")],
    ["no newline", text.trimEnd()],
    ["two newlines", `${text}\n`],
    ["a space", text.replace(",", ", ")],
    ["a byte-order mark", `\uFEFF${text}`],
  ])("refused, though well signed: %s", (_name, t) => {
    expect(read(text)?.sequence).toBe(1)
    expect(t).not.toBe(text)
    expect(read(t)).toBeUndefined()
  })
})

describe("fetchSignedGenesis (audit SG-4)", () => {
  afterEach(() => vi.unstubAllGlobals())
  type Served = { json?: Uint8Array | string; sig?: Uint8Array | string; status?: number }
  const serve = (hosts: Record<string, Served>) =>
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      expect(init.cache).toBe("no-store")
      const [, host, kind] = /^(.*)\.(json|sig)$/.exec(url) as RegExpExecArray
      const body = hosts[host]?.[kind as "json" | "sig"]
      if (body === undefined) throw new TypeError("Failed to fetch")
      return new Response(body as BodyInit, { status: hosts[host].status ?? 200 })
    })
  const version = (sequence: number, genesis = "1") => {
    const t = text
      .replace('"sequence":1', `"sequence":${sequence}`)
      .replace("1".repeat(64), genesis.repeat(64))
    const { bytes, sig } = signText(t)
    return { json: bytes, sig }
  }
  const get = () => fetchSignedGenesis(["a", "b"], OWN_KEY)

  test("one host down, or answering with a web page, doesn't matter", async () => {
    serve({ b: version(1) })
    expect((await get())?.sequence).toBe(1)
    serve({ a: { json: "<!doctype html>", sig: "<!doctype html>" }, b: version(1) })
    expect((await get())?.sequence).toBe(1)
    serve({ a: { ...version(5), status: 404 }, b: version(1) })
    expect((await get())?.sequence).toBe(1)
  })

  test("the highest valid sequence wins, from either host", async () => {
    serve({ a: version(1), b: version(2, "a") })
    expect(await get()).toMatchObject({ sequence: 2, genesis: `0x${"a".repeat(64)}` })
    serve({ a: version(2, "a"), b: version(1) })
    expect((await get())?.sequence).toBe(2)
    serve({ a: { json: version(9).json, sig: version(1).sig }, b: version(1) })
    expect((await get())?.sequence).toBe(1)
  })

  test("nothing valid counts as no file", async () => {
    serve({})
    expect(await get()).toBeUndefined()
    serve({ a: { json: "<html>", sig: "<html>" } })
    expect(await get()).toBeUndefined()
    serve({ a: version(1), b: version(1, "a") })
    expect(await get()).toBeUndefined()
    serve({ a: { json: new Uint8Array(100_000), sig: version(1).sig } })
    expect(await get()).toBeUndefined()
  })
})
