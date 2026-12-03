import { AccountsStore } from "@polkadot/extension-base/stores"
import keyring from "@polkadot/ui-keyring"
import { cryptoWaitReady } from "@polkadot/util-crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest"
import { getMessageSenderFn } from "../../../../../tests/core/util"
import Extension from "../../../handlers/Extension"
import { extensionStores } from "../../../handlers/stores"
import { keyringStore } from "../../keyring/store"
import type { AuthorizedSites } from "../types"

keyring.loadAll({ store: new AccountsStore() })

describe("Sites Authorised Handler", () => {
  const testSite = "fixture.example.invalid"
  let handler: Extension
  let messageSender: ReturnType<typeof getMessageSenderFn>
  const mnemonic = "seed sock milk update focus rotate barely fade car face mechanic mercy"
  const password = "passw0rd"
  let sitesStore: AuthorizedSites
  let mnemonicId: string

  async function createExtension(): Promise<Extension> {
    // wait for `@polkadot/util-crypto` to be ready (it needs to load some wasm)
    await cryptoWaitReady()

    return new Extension(extensionStores)
  }

  afterAll(async () => {
    await chrome.storage.local.clear()
  })

  beforeAll(async () => {
    await chrome.storage.local.clear()

    handler = await createExtension()
    messageSender = getMessageSenderFn(handler)

    await messageSender("pri(app.onboardCreatePassword)", {
      pass: password,
      passConfirm: password,
    })

    const [address] = await messageSender("pri(accounts.add.derive)", [
      {
        type: "new-mnemonic",
        mnemonic: mnemonic,
        mnemonicName: "Test Mnemonic",
        derivationPath: "",
        name: "Test Polkadot Account",
        curve: "sr25519",
        confirmed: false,
      },
    ])

    mnemonicId = (await keyringStore.getExistingMnemonicId(mnemonic)) as string

    // Exercise explicit stored grants. The Silt wallet starts with an empty list.
    sitesStore = {
      [testSite]: {
        id: testSite, origin: testSite, url: "https://" + testSite,
        addresses: [address], connectAllSubstrate: true,
      },
    }
  })

  beforeEach(async () => {
    await messageSender("pri(app.authenticate)", {
      pass: password,
    })
    // reset store for each test
    await extensionStores.sites.replace(structuredClone(sitesStore))
  })

  test("updating a site's addresses turns off connectAllSubstrate", async () => {
    // create another address
    const [newAddress] = await messageSender("pri(accounts.add.derive)", [
      {
        type: "existing-mnemonic",
        mnemonicId,
        name: "TestAdd",
        curve: "sr25519",
        derivationPath: "//Other",
      },
    ])

    const webApp = await extensionStores.sites.get(testSite)
    expect(webApp).toBeTruthy()
    // expect that it has connectAllSubstrate
    expect(webApp.connectAllSubstrate).toBeTruthy()

    // expect that the new account address is in the webApp accounts
    const webAppAddresses = webApp.addresses
    expect(webAppAddresses).toBeTruthy()
    expect(webAppAddresses!.includes(newAddress)).toBeTruthy()
    // update the addresses for that site
    await messageSender("pri(sites.update)", {
      id: testSite,
      authorisedSite: {
        addresses: webAppAddresses!.filter((add) => add !== newAddress),
      },
    })

    const webAppAgain = await extensionStores.sites.get(testSite)
    // expect that connectAllSubstrate is undefined now for the web app
    expect(webAppAgain.connectAllSubstrate).toBeUndefined()
    // expect that the new adress is not one of the addresses
    expect(webAppAgain.addresses?.includes(newAddress)).toBeFalsy()
  })

  test("Forgetting a site with ethAddresses turns off connectAllSubstrate", async () => {
    // expect that the talisman web app is in the sites store
    const webApp = await extensionStores.sites.get(testSite)
    expect(webApp)
    // expect that it has connectAllSubstrate
    expect(webApp.connectAllSubstrate).toBeTruthy()

    const [ethAddress] = await messageSender("pri(accounts.add.derive)", [
      {
        type: "existing-mnemonic",
        name: "TestAddAEth",
        curve: "ethereum",
        mnemonicId,
        derivationPath: "m/44'/60'/0'/0/0",
      },
    ])

    await extensionStores.sites.updateSite(testSite, {
      ethAddresses: [ethAddress],
    })

    // update the addresses for that site
    await messageSender("pri(sites.forget)", {
      id: testSite,
      type: "polkadot",
    })

    // expect that connectAllSubstrate is undefined now for the web app
    const webAppAgain = await extensionStores.sites.get(testSite)
    expect(webAppAgain)
    expect(webAppAgain.connectAllSubstrate).toBeUndefined()
  })

  test("Forgetting a site with only substrate addresses deletes it", async () => {
    // expect that the talisman web app is in the sites store
    const webApp = await extensionStores.sites.get(testSite)

    expect(webApp)
    expect(webApp.ethAddresses).toBeUndefined()

    // update the addresses for that site
    await messageSender("pri(sites.forget)", {
      id: testSite,
      type: "polkadot",
    })

    // expect that the site is gone
    const webAppAgain = await extensionStores.sites.get(testSite)
    expect(webAppAgain).toBeUndefined()
  })
})
