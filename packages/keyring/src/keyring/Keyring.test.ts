import {
  base58,
  deriveKeypair,
  entropyToSeed,
  type KeypairCurve,
  mnemonicToEntropy,
} from "@talismn/crypto"
import { beforeAll, describe, expect, it } from "vitest"
import { Keyring } from "./Keyring"

const MNEMONIC = {
  name: "test",
  mnemonic: "test test test test test test test test test test test junk",
  confirmed: true,
}
const DERIVATION_PATH_SUBSTRATE = "//Alice"
const DERIVATION_PATH_ETHEREUM = "m/44'/60'/0'/0/0"
const DERIVATION_PATH_SOLANA = "m/44'/501'/0'/0'"

const VALID_PASSWORD = " VALID_PASSWORD 😎 "
const WRONG_PASSWORD = " WRONG_PASSWORD 😡 "
const WRONG_PASSWORD_2 = VALID_PASSWORD.trim()

let keyring: Keyring
let mnemonicId: string

describe("keyring", () => {
  beforeAll(async () => {
    keyring = Keyring.create()

    const created = await keyring.addMnemonic(MNEMONIC, VALID_PASSWORD)
    mnemonicId = created.id

    expect("entropy" in created).toBeFalsy()
  })

  it("retrieve mnemonic text", async () => {
    const mnemonic = await keyring.getMnemonicText(mnemonicId, VALID_PASSWORD)
    expect(mnemonic).toEqual(MNEMONIC.mnemonic)
  })

  it("cannot retrieve mnemonic text with wrong password", async () => {
    await expect(() => keyring.getMnemonicText(mnemonicId, WRONG_PASSWORD)).rejects.toThrow(
      "Failed to decrypt data"
    )
    await expect(() => keyring.getMnemonicText(mnemonicId, WRONG_PASSWORD_2)).rejects.toThrow(
      "Failed to decrypt data"
    )
  })

  it("cannot add an account with a wrong password", async () => {
    await expect(() =>
      keyring.addAccountDerive(
        {
          type: "existing-mnemonic",
          mnemonicId,
          curve: "ed25519",
          derivationPath: DERIVATION_PATH_SUBSTRATE,
          name: "My account",
        },
        WRONG_PASSWORD
      )
    ).rejects.toThrow("Invalid password")
  })

  it("rejects duplicate mnemonic", () => {
    return expect(() =>
      keyring.addMnemonic(
        {
          ...MNEMONIC,
          name: "duplicate",
          confirmed: false,
        },
        VALID_PASSWORD
      )
    ).rejects.toThrow("Mnemonic already exists")
  })

  it("rejects invalid mnemonic", async () => {
    await expect(() =>
      keyring.addMnemonic(
        {
          ...MNEMONIC,
          name: "duplicate",
          mnemonic: MNEMONIC.mnemonic.replace("junk", "test"),
          confirmed: false,
        },
        VALID_PASSWORD
      )
    ).rejects.toThrow("Invalid mnemonic")
  })

  it("add account watch-only", () => {
    keyring.addAccountExternal({
      type: "watch-only",
      address: "D85kXmhRyMQGC7jg59n523H7sb6ZBj3Mn3puusP2TshQLGx",
      name: "My contact",
      isPortfolio: true,
    })

    expect(keyring.getAccount("D85kXmhRyMQGC7jg59n523H7sb6ZBj3Mn3puusP2TshQLGx")).toBeTruthy()
  })

  it("keeps a Silt watch-only account without a signing key", async () => {
    const address = "5CDvHBym6RLoxTdX9MS1acpaDbNxaFagqM5LpBiFGjWT6o1n"
    const watched = keyring.addAccountExternal({
      type: "watch-only",
      address,
      name: "Silt observer",
      isPortfolio: false,
      silt: true,
    })
    expect(keyring.getAccount(address)).toEqual(watched)
    expect(watched).toMatchObject({ address, type: "watch-only", silt: true })
    expect(() => keyring.getAccountSecretKey(address, VALID_PASSWORD)).toThrow("Secret key unavailable")
  })

  it("add account contact", () => {
    keyring.addAccountExternal({
      type: "contact",
      address: "0x70045A9F59A354550EC0272f73AAe03B01Fb8a7a",
      name: "My contact",
      genesisHash: "0xdeadbeef",
    })

    expect(keyring.getAccount("0x70045A9F59A354550EC0272f73AAe03B01Fb8a7a")).toBeTruthy()
  })

  it("add account ecdsa from secret", () => testAddFromSecret("ecdsa", DERIVATION_PATH_SUBSTRATE))
  it("add account ecdsa from mnemonic", () =>
    testAddFromMnemonic("ecdsa", DERIVATION_PATH_SUBSTRATE))

  it("add account sr25519 from secret", () =>
    testAddFromSecret("sr25519", DERIVATION_PATH_SUBSTRATE))
  it("add account sr25519 from mnemonic", () =>
    testAddFromMnemonic("sr25519", DERIVATION_PATH_SUBSTRATE))

  it("add account ed25519 from secret", () =>
    testAddFromSecret("ed25519", DERIVATION_PATH_SUBSTRATE))
  it("add account ed25519 from mnemonic", () =>
    testAddFromMnemonic("ed25519", DERIVATION_PATH_SUBSTRATE))

  it("add account ethereum from secret", () =>
    testAddFromSecret("ethereum", DERIVATION_PATH_ETHEREUM))
  it("add account ethereum from mnemonic", () =>
    testAddFromMnemonic("ethereum", DERIVATION_PATH_ETHEREUM))

  it("add account solana from secret", () => testAddFromSecret("solana", DERIVATION_PATH_SOLANA))
  it("add account solana from mnemonic", () =>
    testAddFromMnemonic("solana", DERIVATION_PATH_SOLANA))

  it("can export", async () => {
    const derived = await keyring.addAccountDerive(
      {
        type: "existing-mnemonic",
        mnemonicId,
        curve: "ed25519",
        derivationPath: DERIVATION_PATH_SUBSTRATE,
        name: "My account",
      },
      VALID_PASSWORD
    )

    const restored = Keyring.load(keyring.toJson())

    expect(JSON.stringify(restored.getAccounts())).toEqual(JSON.stringify(keyring.getAccounts()))

    const restoredMnemonic = await restored.getMnemonicText(mnemonicId, VALID_PASSWORD)
    expect(restoredMnemonic).toEqual(MNEMONIC.mnemonic)

    const originalSecret = await keyring.getAccountSecretKey(derived.address, VALID_PASSWORD)
    const restoredSecret = await restored.getAccountSecretKey(derived.address, VALID_PASSWORD)

    expect(base58.encode(originalSecret)).toEqual(base58.encode(restoredSecret))
  })
})

const testAddFromSecret = async (curve: KeypairCurve, derivationPath: string) => {
  const entropy = mnemonicToEntropy(MNEMONIC.mnemonic)
  const seed = await entropyToSeed(entropy, curve)
  const pair = deriveKeypair(seed, derivationPath, curve)

  await keyring.addAccountKeypair(
    {
      curve,
      secretKey: pair.secretKey,
      name: "My account",
    },
    VALID_PASSWORD
  )

  expect(keyring.getAccount(pair.address)).toBeTruthy()
  expect(() => keyring.removeAccount(pair.address)).not.toThrow()
  expect(keyring.getAccount(pair.address)).toBeNull()
}

const testAddFromMnemonic = async (curve: KeypairCurve, derivationPath: string) => {
  const { address } = await keyring.addAccountDerive(
    {
      type: "existing-mnemonic",
      mnemonicId,
      curve,
      derivationPath,
      name: "My account",
    },
    VALID_PASSWORD
  )

  expect(keyring.getAccount(address)).toBeTruthy()
  expect(() => keyring.removeAccount(address)).not.toThrow()
  expect(keyring.getAccount(address)).toBeNull()
}

it("round-trips Silt signing keys and recovery phrases through an encrypted backup and password change", async () => {
  const ring = Keyring.create()
  const options = {
    name: "Silt",
    address: "5DVnymdWAz6kCRxKZj7VvrQQLGMgy9xivQ9LTYad2xbeQCy3",
    curve: "silt-ml-dsa-65" as const,
    secretKey: Uint8Array.from({ length: 32 }, (_, i) => i),
    mnemonic:
      "abandon amount liar amount expire adjust cage candy arch gather drum bullet absurd math era live bid rhythm alien crouch range attend journey unaware",
    derivationPath: "",
  }
  const account = await ring.addSiltAccount(options, VALID_PASSWORD)
  expect(account.type).toBe("keypair")
  if (account.type !== "keypair" || !account.mnemonicId) throw new Error("Missing recovery phrase")
  expect(account).not.toHaveProperty("secretKey")
  expect(JSON.stringify(ring.toJson())).not.toContain(options.mnemonic)
  await expect(ring.addSiltAccount(options, VALID_PASSWORD)).rejects.toThrow("already exists")
  const changed = Keyring.load(await ring.export(VALID_PASSWORD, WRONG_PASSWORD))
  expect(await changed.getAccountSecretKey(account.address, WRONG_PASSWORD)).toEqual(
    options.secretKey
  )
  expect(await changed.getMnemonicText(account.mnemonicId, WRONG_PASSWORD)).toBe(options.mnemonic)
  await expect(changed.getAccountSecretKey(account.address, VALID_PASSWORD)).rejects.toThrow()
})

it("upgrades only a matching Silt watch record and keeps it intact if recovery fails", async () => {
  const ring = Keyring.create()
  const address = "5DVnymdWAz6kCRxKZj7VvrQQLGMgy9xivQ9LTYad2xbeQCy3"
  const watch = { address, type: "watch-only" as const, name: "Observer", isPortfolio: false }
  const options = {
    address, name: "Restored", curve: "silt-ml-dsa-65" as const, derivationPath: "",
    secretKey: Uint8Array.from({ length: 32 }, (_, i) => i),
  }
  const unrelated = ring.addAccountExternal(watch)
  await expect(ring.addSiltAccount(options, VALID_PASSWORD)).rejects.toThrow("already exists")
  expect(ring.getAccounts()).toEqual([unrelated])
  ring.removeAccount(address)
  const watched = ring.addAccountExternal({ ...watch, silt: true })
  await expect(ring.addSiltAccount({ ...options, mnemonic: "invalid" }, VALID_PASSWORD)).rejects.toThrow()
  expect(ring.getAccounts()).toEqual([watched])
  const restored = await ring.addSiltAccount(options, VALID_PASSWORD)
  expect(restored).toMatchObject({ name: "Restored", type: "keypair", address, createdAt: watched.createdAt })
  expect(ring.getAccounts()).toEqual([restored])
  expect(() => ring.addAccountExternal({ ...watch, silt: true })).toThrow("already exists")
  expect(await Keyring.load(ring.toJson()).getAccountSecretKey(address, VALID_PASSWORD)).toEqual(options.secretKey)
})
