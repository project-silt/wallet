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
    getAccounts: () => keyring.getAccounts(),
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

it("restores and signs after password rotation and Silt JSON import", async () => {
  const scheme = "ml-dsa-65" as const
  const schemeParams = { mnemonic: pqWords }
  const address = await addSiltAccount({
    scheme,
    name: "Fixture",
    source: "mnemonic",
    ...schemeParams,
  })
  const account = keyring.getAccount(address)
  expect(account?.type).toBe("keypair")
  if (account?.type !== "keypair" || !account.mnemonicId) throw new Error("Missing test account")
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
      keepWatchedName: true,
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
  const watched = keyring.addAccountExternal({
    type: "watch-only", silt: true, address, name: "Observer", isPortfolio: false,
  })
  await expect(restore(json, "incorrect-backup-password")).rejects.toThrow()
  expect(keyring.getAccounts()).toEqual([watched])
  expect(await restore(json, backupPassword)).toBe(address)
  expect(keyring.getAccounts()).toMatchObject([{ type: "keypair", address, name: watched.name, createdAt: watched.createdAt }])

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


it("rejects classical account import and preserves an encrypted historical account", async () => {
  const vault = JSON.parse(await readFile(resolve(__dirname, "../../../../../../../playwright/historical-dev-alice.json"), "utf8"))
  const { exportWalletKey } = await import("../silt-wallet")
  const key = await exportWalletKey(vault, "disposable test password")
  await keyring.addAccountKeypair({ name:"Archive fixture", curve:"sr25519", secretKey:key }, state.session)
  const stored = keyring.toJson().accounts[0]
  if (stored.type !== "keypair") throw new Error("Expected an encrypted keyring fixture")
  const secretKey = stored.secretKey
  key.fill(0)
  const record = { type: "keypair" as const, name: "Historical fixture", curve: "silt-sr25519" as const,
    address: vault.address, siltLinkedAddress: vault.bittensorAddress, secretKey,
    derivationPath: "//Alice", createdAt: 0 }
  keyring = Keyring.load({ ...keyring.toJson(), accounts: [record] })
  const classicalRequest = { name: "Legacy", source: "mnemonic" as const, mnemonic: bitWords, scheme: "sr25519" }
  // Old extension messages can still reach the new service worker during an update.
  await expect(addSiltAccount(classicalRequest as Parameters<typeof addSiltAccount>[0])).rejects.toThrow("ML-DSA-65")
  await expect(addSiltAccount({source:"backup", name:"Legacy", scheme:"ml-dsa-65", vault,
    backupPassword:"disposable test password"})).rejects.toThrow("Historical")
  const request = { genesis, nonce: "0", operation: "transfer", ticker:"SILT", to: "cd".repeat(32), amount: "1" }
  await expect(signSilt({ address:vault.address,password:state.session, kind:"transfer",request })).rejects.toThrow("read only")
  const pq = await addSiltAccount({name:"New",source:"mnemonic",scheme:"ml-dsa-65",mnemonic:pqWords})
  await expect(signSilt({address:pq,password:state.session,kind:"transfer",request:{...request,to:vault.account}})).rejects.toThrow("historical")
  const copy = await exportSiltBackup(vault.address, state.session, backupPassword)
  expect(copy.address).toBe(vault.address)
  expect(copy.version).toBe(2)
  const original = await exportWalletKey(vault, "disposable test password"), restored = await exportWalletKey(copy, backupPassword)
  expect(restored).toEqual(original)
  original.fill(0)
  restored.fill(0)
})
