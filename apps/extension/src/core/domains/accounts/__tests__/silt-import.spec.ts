import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { Keyring } from "@talismn/keyring"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { addSiltAccount, exportSiltBackup, signSilt } from "../silt"

const state = vi.hoisted(() => ({ session: "disposable-test-password" }))
let keyring: Keyring
vi.mock("../../app/store.password", () => ({
  passwordStore: {
    getPassword: async () => state.session,
    checkPassword: async (password: string) => {
      if (password !== state.session) throw new Error("Incorrect password")
    },
  },
}))
vi.mock("../../keyring/store", () => ({
  keyringStore: {
    addSiltAccount: (options: Parameters<Keyring["addSiltAccount"]>[0]) =>
      keyring.addSiltAccount(options, state.session),
    getAccount: (address: string) => keyring.getAccount(address),
    getAccountSecretKey: (address: string, password: string) =>
      keyring.getAccountSecretKey(address, password),
  },
}))

const genesis = "0x" + "ab".repeat(32)
const backupPassword = "fixture-backup-password"
const bitWords = "bottom drive obey lake curtain smoke basket hold race lonely fit walk"
const pqWords =
  "abandon amount liar amount expire adjust cage candy arch gather drum bullet absurd math era live bid rhythm alien crouch range attend journey unaware"

beforeEach(async () => {
  keyring = Keyring.create()
  state.session = "disposable-test-password"
  const wasm = await readFile(
    resolve(__dirname, "../../../../../public/silt-crypto/wallet-crypto.wasm")
  )
  vi.stubGlobal("fetch", async () => ({
    ok: true,
    arrayBuffer: async () => Uint8Array.from(wasm).buffer,
  }))
  vi.stubGlobal("chrome", {
    runtime: { getURL: (p: string) => p },
    storage: {
      local: { get: async () => ({ "silt:network": { genesis } }) },
    },
  })
})
afterEach(() => vi.unstubAllGlobals())

it.each([
  "ml-dsa-65",
  "sr25519",
] as const)("restores and signs after password rotation and Silt JSON import for %s", async (scheme) => {
  const schemeParams =
    scheme === "sr25519" ? { mnemonic: bitWords, path: "//Alice" } : { mnemonic: pqWords }
  const address = await addSiltAccount({
    scheme,
    name: "Fixture",
    source: "mnemonic",
    ...schemeParams,
  })
  const account = keyring.getAccount(address)
  expect(account?.type).toBe("keypair")
  if (account?.type !== "keypair" || !account.mnemonicId) throw new Error("Missing test account")
  if (scheme === "sr25519")
    expect(account.siltLinkedAddress).toBe("5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY")
  const originalPassword = state.session
  const rotatedPassword = "rotated-fixture-password"
  keyring = Keyring.load(await keyring.export(originalPassword, rotatedPassword))
  state.session = rotatedPassword
  expect(await keyring.getMnemonicText(account.mnemonicId, state.session)).toBe(
    schemeParams.mnemonic
  )
  await expect(keyring.getAccountSecretKey(address, originalPassword)).rejects.toThrow()
  const json = JSON.stringify(await exportSiltBackup(address, state.session, backupPassword))
  expect(json).not.toContain(schemeParams.mnemonic)

  keyring = Keyring.create()
  state.session = "another-install-password"
  const restore = (file: string, password: string) =>
    addSiltAccount({
      source: "backup",
      name: "Restored",
      scheme,
      vault: JSON.parse(file),
      backupPassword: password,
    })
  await expect(restore(json, "incorrect-backup-password")).rejects.toThrow()
  const tampered = JSON.parse(json)
  tampered.cipher.data =
    (tampered.cipher.data[0] === "A" ? "B" : "A") + tampered.cipher.data.slice(1)
  await expect(restore(JSON.stringify(tampered), backupPassword)).rejects.toThrow()
  expect(keyring.getAccounts()).toHaveLength(0)
  expect(await restore(json, backupPassword)).toBe(address)

  const signed = await signSilt({
    address,
    password: state.session,
    kind: "transfer",
    request: {
      genesis,
      nonce: "0",
      ticker: "SILT",
      to: "cd".repeat(32),
      operation: "transfer",
      amount: "1",
    },
  })
  expect(signed.address).toBe(address)
  expect(signed.extrinsic).toMatch(/^0x[0-9a-f]+$/)
})
